# Run from repository root. Read the actual artifacts before regenerating clean copies.
base <- "GQuest_EDA_UK_GHG"
.libPaths(c(file.path(base, ".r-library"), .libPaths()))
stopifnot(requireNamespace("jsonlite"), requireNamespace("readxl"),
          capabilities("png"), all(nzchar(Sys.which(c("git","sha256sum","Rscript")))))
file <- function(...) file.path(base, ...)
output <- function(name) file("outputs", name)
save_csv <- function(data, name)
  write.csv(data, output(name), row.names = FALSE, na = "", fileEncoding = "UTF-8")
hash <- function(paths) substr(system2("sha256sum", shQuote(paths), stdout = TRUE), 1, 64)
checks <- data.frame()
audit <- function(name, result, evidence) {
  checks <<- rbind(checks, data.frame(check = name, status = if (isTRUE(result)) "PASS" else "FAIL",
                                      evidence = evidence))
}
reports <- c("final_quality_audit_results.csv","independent_calculation_tests.csv","reproducibility_audit.csv",
             "publication_readiness_checks.csv")
files <- setdiff(list.files(output(""), pattern = "[.](csv|json)$"), reports)
csvs <- grep("[.]csv$", files, value = TRUE)
tables <- setNames(lapply(csvs, function(n) read.csv(output(n), na.strings = "",
  check.names = FALSE, stringsAsFactors = FALSE, fileEncoding = "UTF-8")), sub("[.]csv$", "", csvs))
audit("All earlier tables parsed", length(tables) == 34 && all(vapply(tables,
  function(x) ncol(x) > 0 && !anyDuplicated(names(x)), logical(1))), "34 CSVs including header-only findings")
reg <- tables$greenquest_emission_factors
text <- paste(readLines(output("greenquest_emission_factors.json"), encoding = "UTF-8"), collapse = "\n")
stopifnot(jsonlite::validate(text))
obj <- jsonlite::fromJSON(text, simplifyVector = FALSE)
entries <- obj$records
audit("Release metadata", identical(obj$schema_version,"1.0.0") &&
  identical(obj$dataset_version,"1.0.0-rc.1") && identical(obj$geographical_coverage,"DE") &&
  identical(obj$release_status,"technical_review") && length(obj$sources)==2 &&
  length(obj$calculation_methodology)>0, "Review registry, DE, two sources")
required <- strsplit(paste("factor_id activity_category activity_type display_name country_code",
  "factor_value factor_unit input_unit original_value original_unit reference_year publisher",
  "source_title source_url source_page source_table emission_boundary occupancy_assumption",
  "includes_upstream_emissions provisional_status verification_status applicability_status usage_notes")," ")[[1]]
audit("Fields and null presence", all(required %in% names(reg)) &&
  all(vapply(entries, function(e) identical(names(e), names(reg)), logical(1))),
  paste(ncol(reg), "fields per record including explicit missing fields"))
matches_csv <- function(i) {
  e <- entries[[i]]
  all(vapply(names(reg), function(k) {
    v <- reg[[k]][i]
    # JSON has one number type. Unsimplified jsonlite returns integer 0 for
    # walking/cycling whereas CSV infers a double for the full rate column.
    if (is.na(v)) return(is.null(e[[k]]))
    if (is.numeric(v)) return(is.numeric(e[[k]]) && identical(as.double(v),as.double(e[[k]])))
    identical(v, e[[k]]) && !identical(v,"NA")
  }, logical(1)))
}
audit("Type-sensitive CSV/JSON equality", length(entries)==15 && nrow(reg)==15 &&
      all(vapply(seq_len(nrow(reg)), matches_csv, logical(1))), "Unsimplified JSON compared cell by cell")
# Independent transcription from UBA passenger comparison p.1 and electricity Table 3.
grams <- c(car_average=164, bus_local=90, rail_regional=44, electricity_household=406,
  car_petrol=165, car_diesel=175, car_hybrid=111, car_electric=70, bus_long_distance=30,
  rail_long_distance=26, rail_urban_combined=42, pedelec=3, walking=NA, cycling_conventional=NA,
  motorcycle=NA)
ids <- paste0("de.", names(grams))
audit("ID contract", !anyDuplicated(reg$factor_id) && setequal(ids, reg$factor_id) &&
  all(reg$factor_id == paste0("de.",reg$activity_type)), "15 explicit IDs")
reg <- reg[match(ids,reg$factor_id),]
v <- reg[1:12, ]
power <- seq_len(12) == 4
audit("Primary source values and years", identical(unname(grams[1:12]),as.numeric(v$original_value)) &&
  all(v$factor_value == grams[1:12]/1000) && all(v$reference_year == 2024+power) &&
  all(v$country_code=="DE") && all(v$publisher=="Umweltbundesamt"), "11 passenger factors and one 2025 grid estimate")
den <- ifelse(power,"kWh","passenger-km")
audit("GHG basis", all(v$input_unit==den) && all(v$original_unit==paste0("g CO2e/",den)) &&
  all(v$factor_unit==paste0("kg CO2e/",den)) && all(v$includes_upstream_emissions) &&
  all(v$source_page==ifelse(power,22,1)) && v$provisional_status[4]=="provisional_estimate" &&
  grepl("1.4 people",v$occupancy_assumption[1],fixed=TRUE), "No vehicle-km, direct CO2 or energy-output rates")
src <- tables$german_emission_factor_sources
s <- src[match(v$source_key,src$key),]
pairs <- c(original_value="original",original_unit="original_unit",source_row="source_row",
           source_title="title",source_url="url",source_locator="page",reference_year="year",
           occupancy_assumption="occupancy",emission_boundary="boundary",source_verification="verification",
           source_accessed="accessed",source_publication="published",geography="geography")
audit("Provenance", all(complete.cases(v)) && all(grepl("^https://www[.]umweltbundesamt[.]de/",v$source_url)) &&
      all(vapply(names(pairs),function(k) identical(v[[k]],s[[pairs[k]]]),logical(1))),
      "Source keys, originals, dates, locators, boundaries and occupancy reconciled")
audit("Eligibility and missingness", identical(reg$applicability_status,rep(c("core_candidate",
  "optional_extension","assumption_only","unsupported"),c(4,8,2,1))) &&
  identical(reg$verification_status,rep(c("verified_external","method_assumption","unavailable"),c(12,2,1))) &&
  all(is.na(reg$original_value[13:15])) && all(reg$factor_value[13:14]==0) &&
  all(reg$emission_boundary[13:14]=="Operational propulsion only") &&
  is.na(reg$factor_value[15]) && is.na(reg$includes_upstream_emissions[15]),
  "Only two explicit operational assumptions, motorcycle unavailable")
book <- "datasets/raw/ghg-conversion-factors-2026-flat-format-revised.xlsx"
audit("Workbook identity", hash(file(book))=="a9a455ab396dae226d510c7be6233748416d490c41a5d20f3dc7a0c45feecd5e",
      "Local SHA-256 versus Phase 03 publisher digest")
x <- readxl::read_excel(file(book),sheet=2,range="A6:J8746",trim_ws=FALSE,
                        col_types=c(rep("text",9),"numeric"))
z <- x[[10]]
audit("Workbook distributions", !anyDuplicated(x$ID) && !anyDuplicated(x) &&
  sum(is.na(z))==1705 && sum(z==0,na.rm=TRUE)==178 && sum(z>0,na.rm=TRUE)==6857 &&
  sum(startsWith(x[[9]],"kWh"))==514 && sum(x[[9]]=="kg CO2e" & !is.na(z))==2622,
  "8740 unique IDs, 7035 values, 1705 missing, 514 energy rows")
for (k in c("uk_ghg_greenquest_candidates","uk_ghg_candidate_assessment","uk_ghg_reference_factors")) {
  b <- tables[[k]]
  audit(k, !anyDuplicated(b$ID) && all(vapply(1:10,function(j)
    identical(b[[j]],x[[j]][b$excel_row-6]),logical(1))), paste(nrow(b),"rows compared to workbook"))
}
dimensions <- c(category=3,level2=4,scope=2,unit=8,indicator=9)
for (group in names(dimensions)) {
  k <- dimensions[[group]]
  tab <- tables[[paste0("uk_ghg_",group,"_missingness")]]
  counts <- tables[[paste0("uk_ghg_",group,"_counts")]]
  index <- match(x[[k]],tab[[1]])
  audit(group, !anyNA(index) && identical(tab[1:2],counts) &&
    all(tab$total==tabulate(index,nrow(tab))) &&
    all(tab$missing==tabulate(index[is.na(z)],nrow(tab))) &&
    all(tab$available==tab$total-tab$missing), "Independent group sizes and gaps")
}
a <- tables$uk_ghg_candidate_assessment
u <- tables$uk_ghg_reference_factors
fields <- tables$uk_ghg_missing_values
dictionary <- tables$uk_ghg_data_dictionary
audit("Dictionary and gaps", identical(names(x),fields$column) &&
      identical(names(x),dictionary$column) && all(fields$missing==colSums(is.na(x))) &&
      all(dictionary$distinct==vapply(x,function(col) length(unique(na.omit(col))),integer(1))) &&
      nrow(tables$uk_ghg_zero_factors)==178 &&
      all(vapply(tables[c("uk_ghg_negative_factors","uk_ghg_duplicate_records","uk_ghg_duplicate_ids")],
                 nrow,integer(1))==0), "Column completeness, zero and empty exception exports")
for (kind in c("hierarchy","category_units","factor_types","candidate_summary")) {
  grouped <- tables[[paste0("uk_ghg_",kind)]]
  values <- if (kind=="candidate_summary") a[[10]] else z
  audit(kind, sum(grouped$total)==length(values) && sum(grouped$missing)==sum(is.na(values)) &&
        all(grouped$available+grouped$missing==grouped$total) &&
        all(grouped$available==grouped$positive+grouped$negative+grouped$zero),
        "Group totals and availability balance")
}
map <- tables$greenquest_activity_mapping
audit("Mapping defaults", !anyDuplicated(map$activity_code) &&
      all(is.na(map$factor_id[match(c("bus","train"),map$activity_code)])) &&
      identical(map$status[match(ids,map$factor_id)], reg$applicability_status),
      "No generic service default or inactive eligibility promotion")
audit("UK separation", nrow(a)==3429 && sum(!a$available)==796 &&
      sum(a$status=="review")==301 && sum(a$status=="exclude")==3111 &&
      nrow(u)==17 && all(u[[9]]=="kg CO2e") && u[[10]][u$key=="tram"]==0.02121 &&
      !any(tables$uk_germany_factor_comparison$directly_comparable),
      "UK references only; tram hold, no direct pair comparisons")
audit("Phase 04 legacy results", nrow(tables$greenquest_calculation_test_cases)==29 &&
      all(tables$greenquest_calculation_test_cases$pass) && nrow(tables$preprocessing_validation)==10 &&
      all(tables$preprocessing_validation$result=="PASS"), "29 cases and 10 checks, rerun in clean copies")
# Load only production function definitions. Do not rely on Phase 04 test fixtures.
api <- new.env(parent = baseenv())
api$r <- reg
for (expr in parse(file("scripts/04_emission_factor_preprocessing.R"))) {
  if (is.call(expr) && identical(expr[[1]],as.name("<-")) &&
      as.character(expr[[2]])[1] %in% c("read_registry","component","weekly")) eval(expr,api)
}
part <- api$component
week <- api$weekly
km <- function(code,q,...) part(code,q,"passenger-km/week",...)
home <- function(q,n,charging="none") part("electricity_household",q,"household kWh/month",n,charging)
results <- data.frame()
show_num <- function(v) if (is.na(v)) "null" else sprintf("%.17g",v)
case <- function(name, call, expected, why, kg = NA_real_, gap = "") {
  got <- tryCatch(call,error=function(e) list(status="error",kg=NA_real_,error=conditionMessage(e)))
  missing <- if (!is.null(got$error)) got$error else if (nrow(got$unavailable))
    paste(got$unavailable$activity,got$unavailable$reason,sep=":",collapse="|") else ""
  equal <- if (is.na(kg)) identical(got$kg,NA_real_) else is.finite(got$kg) && abs(got$kg-kg)<=abs(kg)*1e-14
  passed <- identical(expected,got$status) && identical(gap,missing) && equal
  results <<- rbind(results,data.frame(test=name,expected_status=expected,actual_status=got$status,
    expected_kg=show_num(kg),actual_kg=show_num(got$kg),expected_gap=gap,actual_gap=missing,
    result=if(passed)"PASS" else "FAIL", explanation=why))
}
ok <- function(name,call,kg,why) case(name,call,"covered",why,kg)
reject <- function(name,call,gap,why) case(name,call,"unavailable",why,gap=gap)
car <- km("car_average",12.5)
bus <- km("bus_local",4.25)
rail <- km("rail_regional",9.75)
ok("Fractional car",week(car),2.05,"One passenger, no occupancy division")
ok("Bus",week(bus),0.3825,"Confirmed local service")
ok("Rail",week(rail),0.429,"Confirmed regional service")
ok("Mixed transport",week(car,bus,rail),2.8615,"Three disjoint trips")
ok("Direct personal kWh",week(part("electricity_household",3.5,"kWh/week",charging="none")),1.421,"No further allocation")
ok("Annualization",week(home(260,3)),8.12,"260 times 12 over 52 for three gives 20 kWh")
ok("Small positive",week(km("bus_local",1e-12)),9e-14,"Relative precision with no rounding floor")
ok("Confirmed zeros",week(home(0,3,"unknown"),km("rail_regional",0)),0,"No positive electricity to allocate to charging")
ok("Late rounding",week(km("bus_local",.05),km("rail_regional",.1)),.0089,"Displays 0.01 only after sum; both terms display 0.00")
for (q in list(NA_real_,NULL,-0.5,Inf,-Inf,NaN,"2",TRUE,c(2,3),numeric(),list(1),matrix(2))) {
  reason <- if (is.null(q) || identical(q,NA_real_)) "missing_quantity" else "invalid_quantity"
  reject(paste("Car input",deparse(q)[1]),week(km("car_average",q)),
         paste0("car_average:",reason),"Reject missing, nonfinite or malformed quantities without zero filling")
}
for (n in list(0,1.2,-2,Inf,NA_real_,"2",matrix(2)))
  reject(paste("Residents",deparse(n)[1]),week(home(130,n)),"electricity_household:invalid_residents","Require a positive integer scalar")
reject("Motorcycle",week(km("motorcycle",3,allow_extension=TRUE)),"motorcycle:unsupported","No verified source")
reject("Unknown ID",week(km("de.unknown",3)),"de.unknown:unsupported","No fallback")
reject("Malformed code",week(km(NULL,2)),"<invalid>:invalid_activity","Reject missing lookup key")
reject("Repeated subtotal",week(car,car),"car_average:duplicate_activity","Require a single subtotal per code")
case("Repeated plus distinct",week(bus,car,car),"partial","Only the independent bus entry survives",.3825,"car_average:duplicate_activity")
for (code in c("bus","train"))
  reject(code,week(km(code,6)),paste0(code,":ambiguous_service"),"Confirm service before mapping")
for (i in 5:12) {
  code <- names(grams)[i]
  reject(paste(code,"default"),week(km(code,3)),paste0(code,":inactive"),"Optional must be explicitly requested")
  ok(paste(code,"explicit"),week(km(code,3,allow_extension=TRUE)),grams[i]*3/1000,"Optional UBA rate")
}
for (code in names(grams)[13:14])
  reject(code,week(km(code,1,allow_extension=TRUE)),paste0(code,":assumption_only"),"Operation assumption outside verified set")
reject("Wrong distance basis",week(part("bus_local",1,"vehicle-km/week")),"bus_local:incompatible_unit","Reject vehicle-km")
reject("Occupants",week(km("car_average",15,occupants=3)),"car_average:occupancy_already_embedded","Population passenger basis")
bev <- km("car_electric",50,allow_extension=TRUE)
case("Unresolved charging",week(bev,home(260,3,"unknown")),"partial","Withhold electricity",3.5,"electricity_household:charging_overlap_risk")
ok("Prior separation",week(bev,home(260,3,"separated")),11.62,"260 kWh remaining after exclusion")
reject("No usable answers",week(home(NA_real_,3),km("bus",2)),
       "electricity_household:missing_quantity|bus:ambiguous_service","Do not sum an empty set")
case("Partial answer",week(rail,home(NA_real_,3)),"partial","Report missing electricity",.429,"electricity_household:missing_quantity")
reject("Empty list",do.call(week,list()),"<scope>:empty_scope","No fabricated covered total")
reject("Missing component",week(NULL),"<invalid>:invalid_component","NULL argument must not disappear")
case("Omitted required mode",week(bus,required=c("bus_local","rail_regional")),"partial",
     "Scope includes omitted rail",.3825,"rail_regional:missing_activity")
reject("Omitted entire scope",week(required="car_average"),"car_average:missing_activity","Preserve intended scope")
for (version in list("2.0.0",1,NULL)) {
  temp <- tempfile(tmpdir=base,fileext=".tmp")
  mutated <- obj
  mutated$schema_version <- version
  jsonlite::write_json(mutated,temp,auto_unbox=TRUE)
  case(paste("Schema",deparse(version)),api$read_registry(temp),"error","Reject unsupported, mistyped or absent schema",
       gap="Unsupported registry schema")
  unlink(temp)
}
# Phase 07A. Stress the arithmetic and the boundary between component and weekly.
limit <- .Machine$double.xmax
tiny <- .Machine$double.xmin * .Machine$double.eps
ok("Largest real distance",week(km("car_average",limit)),limit*0.164,
   "A rate below one cannot overflow the direct product")
ok("Finite monthly allocation",week(home(limit,2)),limit/52*6*0.406,
   "Annual intermediate may overflow while the personal amount is finite")
reject("Positive product underflows",week(km("car_average",tiny)),
       "car_average:numeric_range","Do not present a positive journey as exact zero")
reject("Allocation underflows",week(home(tiny,2)),
       "electricity_household:numeric_range","Keep confirmed zero distinct")
large <- lapply(names(grams)[c(1,5:8)],function(code) km(code,limit,allow_extension=TRUE))
large[[6]] <- part("electricity_household",limit,"kWh/week",charging="none")
stopifnot(all(vapply(large,function(x) is.finite(x$kg),logical(1))))
reject("Sum exceeds finite range",do.call(week,large),"<total>:aggregate_overflow",
       "Individually finite components may have a nonfinite sum")
reject("Complex distance",week(km("car_average",1+2i)),"car_average:invalid_quantity","Real scalar only")
reject("Complex residents",week(home(120,2+1i)),"electricity_household:invalid_residents","Real integer only")
reject("Complex zero imaginary part",week(km("bus_local",as.complex(5))),
       "bus_local:invalid_quantity","No implicit complex coercion")
for (value in list(Inf, -Inf, NaN, NA_real_, -1, 2+3i, "2", 0)) {
  changed <- car
  changed$kg <- value
  reject(paste("Altered subtotal",deparse(value)),week(changed),"<invalid>:invalid_component",
         "Reject nonfinite, malformed and substituted subtotals")
}
bad <- function(label,x) reject(label,week(x),"<invalid>:invalid_component",
                                "Require the complete matching component and input request")
bad("Forged code",data.frame(activity="alien",reason="ok",kg=9))
bad("Unverified subtotal",data.frame(activity="bus_local",reason="ok",kg=1))
bad("Missing field",car[1:2])
bad("Multiple rows",rbind(bus,rail))
changed <- car
changed$reason <- "invented"
changed$kg <- NA_real_
bad("Invented gap reason",changed)
changed <- car
attr(changed,"request")$unit <- "vehicle-km/week"
bad("Substituted denominator",changed)
case("Valid plus invalid component",week(bus,changed),"partial","Preserve the valid bus subtotal",
     .3825,"<invalid>:invalid_component")
ok("Distinct journeys with equal distances",
   week(km("car_average",10),km("car_petrol",10,allow_extension=TRUE)),3.29,
   "Two disjoint journeys are allowed. A shared trip identity is not observable from totals")
save_csv(results,reports[2])
audit("Adversarial suite",all(results$result=="PASS"),paste(nrow(results),"independent cases"))

# Compare the live outputs with two newly populated trees, not a second read of
# the same exports. Each Rscript has its own process and no workspace restore.
paths <- c(book,file.path("outputs",files),
           file.path("visualizations",list.files(file("visualizations"),pattern="[.]png$")))
snapshot <- hash(file(paths))
rebuild <- function() {
  old <- getwd()
  tmp <- tempfile("quality-",tmpdir=normalizePath(base))
  stopifnot(dir.create(tmp))
  on.exit({setwd(old); unlink(tmp, recursive=TRUE)}, add=TRUE)
  for (dir in c("scripts","datasets/raw","outputs","visualizations"))
    dir.create(file.path(tmp,base,dir),recursive=TRUE)
  phases <- list.files(file("scripts"),pattern="^0[1-4]_.*[.]R$",full.names=TRUE)
  inputs <- c(phases,file(c(".gitignore","datasets/README.md",book)))
  stopifnot(length(phases)==4,all(file.copy(inputs,file.path(tmp,inputs))))
  libs <- paste(.libPaths(),collapse=.Platform$path.sep)
  setwd(tmp)
  for (script in phases) {
    log <- system2("Rscript",c("--vanilla",script),stdout=TRUE,stderr=TRUE,
                   env=paste0("R_LIBS=",shQuote(libs)))
    if (!is.null(attr(log,"status")) || any(grepl("^Warning",log)))
      stop(script,": ",paste(tail(log,8),collapse="\n"))
  }
  made <- unlist(lapply(c("outputs","visualizations"),function(dir)
    file.path(dir,list.files(file(dir)))))
  stopifnot(setequal(made,setdiff(paths,book)))
  hash(file(paths))
}
first <- rebuild()
second <- rebuild()
repro <- data.frame(path=paths, bytes=file.size(file(paths)), original_sha256=snapshot,
                    clean_a=first,clean_b=second,
                    result=ifelse(snapshot==first & first==second,"PASS","FAIL"))
save_csv(repro,reports[3])
audit("Two independent builds", nrow(repro)==42 && all(repro$result=="PASS") &&
      identical(snapshot,hash(file(paths))),"35 exports, 6 figures, 1 input; SHA-256")
ignored <- file(c(book,".r-library/jsonlite/DESCRIPTION","probe.tmp","reports/codex_phase_05_output.txt"))
audit("Ignore rules", all(vapply(ignored,function(p)
  system2("git",c("check-ignore","-q",p))==0,logical(1))),"Workbook, dependency, temporary and local report")
docs <- list.files(base,pattern="[.]md$",full.names=TRUE,recursive=TRUE)
link_ok <- function(f) {
  lines <- readLines(f,encoding="UTF-8")
  links <- unlist(regmatches(lines,gregexpr("(?<=\\]\\()[^)]+",lines,perl=TRUE)))
  links <- grep("^(https?://|#)",links,invert=TRUE,value=TRUE)
  all(file.exists(file.path(dirname(f),sub("#.*","",links))))
}
audit("Documentation targets",all(vapply(docs,link_ok,logical(1))),"Relative file targets only, excluding fragment validation")
save_csv(checks,reports[1])
print(checks,row.names=FALSE)
stopifnot(all(checks$status=="PASS"))
