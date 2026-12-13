# Run from repository root. Read the Phase 02 export without rewriting it.
root <- "GQuest_EDA_UK_GHG"
out <- file.path(root, "outputs")
book <- file.path(root, "datasets/raw/ghg-conversion-factors-2026-flat-format-revised.xlsx")
digest <- "a9a455ab396dae226d510c7be6233748416d490c41a5d20f3dc7a0c45feecd5e"
hash <- function() substr(system2("sha256sum", book, stdout = TRUE), 1, 64)
checks <- data.frame()
check <- function(test, ok, evidence) {
  if (!isTRUE(ok)) stop(test)
  checks <<- rbind(checks, data.frame(test, result = "PASS", evidence))
}
emit <- function(key, data) {
  path <- file.path(out, paste0(key, ".csv"))
  write.csv(data, path, row.names = FALSE, na = "", fileEncoding = "UTF-8")
  back <- read.csv(path, check.names = FALSE, colClasses = "character", na.strings = "")
  stopifnot(identical(names(back), names(data)), nrow(back) == nrow(data))
  for (j in seq_along(data)) stopifnot(identical(back[[j]], as.character(data[[j]])))
}
check("Pinned publisher SHA-256", hash() == digest, digest)
accessed <- "2026-12-13"
uk_url <- "https://assets.publishing.service.gov.uk/media/6a6c9748862aaf18d9c62ac9/ghg-conversion-factors-2026-flat-format-revised.xlsx"
method_url <- "https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf"
transport_url <- "https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf"
power_url <- "https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf"
a <- read.csv(file.path(out, "uk_ghg_greenquest_candidates.csv"),
              check.names = FALSE, colClasses = "character", na.strings = "")
x <- readxl::read_excel(book, sheet = "Factors by Category", range = "A6:J8746",
                        col_types = c(rep("text", 9), "numeric"), trim_ws = FALSE)
pos <- as.integer(a$excel_row) - 6L
pool <- read.csv(file.path(out, "uk_ghg_candidate_summary.csv"))
check("Phase 02 coverage", sum(pool$total) == nrow(a) &&
      all(vapply(seq_len(nrow(pool)), function(i) {
        rows <- a$activity == pool$activity[i]
        sum(rows) == pool$total[i] && sum(is.na(a[[10]][rows])) == pool$missing[i]
      }, logical(1))), "All candidate groups reconciled")
check("Candidate identity", !anyDuplicated(pos) && identical(names(x), names(a)[1:10]) &&
      all(vapply(1:9, function(k) identical(x[[k]][pos], a[[k]]), logical(1))),
      paste(nrow(a), "unique rows, all nine text columns including IDs and UOM"))
check("Workbook precision and missingness", identical(as.numeric(a[[10]]), x[[10]][pos]),
      paste(sum(is.na(a[[10]])), "blanks retained"))
# A closed, audited mapping for this specific revision. Reselect after any change.
boundaries <- c("Passenger vehicles" = "Vehicle operation only",
  "Business travel- land" = "Passenger service operation excluding separate WTT",
  "Business travel- sea" = "Ferry operation excluding separate WTT",
  "Managed assets- vehicles" = "Managed vehicle operation",
  "Fuels" = "Fuel combustion", "UK electricity" = "Grid generation",
  "Transmission and distribution" = "Generation for grid losses",
  "UK electricity for EVs" = "EV charging generation",
  "UK electricity T&D for EVs" = "EV grid loss component")
major <- a[[3]]
a$boundary <- unname(boundaries[major])
a$boundary[startsWith(major, "WTT-")] <- "Upstream energy supply only"
a$boundary[major == "WTT- UK electricity"] <- a[[4]][major == "WTT- UK electricity"]
a$indicator_class <- ifelse(a[[9]] == "kg CO2e", "total CO2e",
                            ifelse(startsWith(a[[9]], "kWh"), "energy", "gas component"))
a$available <- !is.na(a[[10]])
a$geography <- "UK reporting reference only; domestic Germany unsupported"
a$geography[a[[5]] %in% c("International rail", "London Underground", "Local London bus")] <-
  paste(a[[5]][a[[5]] %in% c("International rail", "London Underground", "Local London bus")],
        "service only; no German transfer")
a$mvp <- ifelse(a$activity %in% c("Passenger car", "Public transport - bus",
                                  "Public transport - rail", "Household grid proxy"),
                "Related input; requires local match", "Outside current quantitative inputs")
# One official average per service where available. Keep components distinct.
pick <- c(1816, 1800, 1796, 1804, 1824, 3266, 3831, 5453, 5457, 5461, 5473,
          5469, 1884, 3066, 3627, 3939, 3940)
key <- c("car", "petrol", "diesel", "hybrid", rep("bev", 3), "bus", "coach",
         "rail", "metro", "tram", "motorcycle", rep("power", 4))
sel <- match(pick, pos + 6L)
eligible <- a$available & a$indicator_class == "total CO2e"
review <- eligible & a$UOM %in% c("km", "passenger.km", "kWh") &
          !startsWith(major, "Managed") & a$activity != "Road fuel proxy"
a$status <- ifelse(review, "review", "exclude")
a$reason <- ifelse(!a$available, "Unavailable numeric value",
  ifelse(!eligible, "Non-total indicator",
  ifelse(review, "Alternative mode, technology or boundary; no default match",
         "Other unit, managed asset or fuel input outside shortlist")))
a$status[sel] <- "include UK reference"
a$reason[sel] <- c("Published average car, fuel unknown", "Average petrol car",
  "Average diesel car", "Average hybrid; plug-in separate", "BEV tailpipe only",
  "BEV generation per vehicle-km", "BEV losses only", "Average local service",
  "Coach service", "National rail only; no regional or long-distance split",
  "London-specific metro", "Combined light rail and tram; disputed magnitude",
  "Published motorcycle average", "Grid generation only", "Grid losses only",
  "Upstream generation only", "Upstream losses only")
check("Complete disposition", !anyNA(a$boundary) && !anyNA(a$status) &&
      all(eligible[sel]) && !anyDuplicated(sel), paste(length(sel), "total CO2e UK references"))
emit("uk_ghg_candidate_assessment", a)
uk <- a[sel, ]
uk$key <- key
uk$publisher <- "Department for Energy Security and Net Zero"
uk$title <- "Greenhouse gas reporting: conversion factors 2026 - revised flat file v1.2"
uk$url <- uk_url
uk$published <- "2026-07-31"
uk$accessed <- accessed
uk$reporting_year <- 2026
uk$basis <- c(rep("2026 reporting; mixed fleet vintages", 5), rep("2025 grid", 2),
  "2026 reporting; DfT inputs", "2024 operator data", "2024-25 operations",
  "DfT 2025 and 2026 grid factor", "Mixed systems incl. 2024-25",
  "Mixed data incl. 2019 licensing", rep("2025 grid; 2026 reporting", 4))
uk$occupancy <- c(rep("No allocation per vehicle", 7), "13.62 passengers",
  "18 indicative only; operator pkm", rep("Embedded passenger-km", 3),
  "No allocation per vehicle", rep("Not applicable", 4))
uk$methodology <- method_url
uk$method_published <- "2026-06-11"
uk$method_title <- "2026 Government greenhouse gas conversion factors for company reporting: Methodology paper (Final)"
uk$worksheet <- "Factors by Category"
uk$method_pages <- c(rep("48, 62, 66-67", 7), "75-76", "75-76", "78", "79",
                     "78-79", "76-77", rep("35-37", 4))
uk$verification <- "Final revised workbook SHA-256 matched publisher"
uk$verification[key == "tram"] <- "Workbook verified; methodology table 25 conflicts; hold"
uk$unit <- ifelse(uk$UOM == "km", "kg CO2e/vehicle-km",
                  ifelse(uk$UOM == "passenger.km", "kg CO2e/passenger-km", "kg CO2e/kWh"))
emit("uk_ghg_reference_factors", uk)

# Manual transcription from the two UBA tables. Preserve original units and rows.
de <- data.frame(key = c("car","petrol","diesel","hybrid","bev","bus","coach",
                         "regional","long","urban","pedelec","power","directGHG","directCO2"),
  source_row = c("Pkw","Benzin-Pkw","Diesel-Pkw","Hybrid-Pkw","Elektro-Pkw",
    "Linienbus, Nahverkehr","Linienbus, Fernverkehr","Eisenbahn, Nahverkehr",
    "Eisenbahn, Fernverkehr","Straßen-, Stadt- und U-Bahn","Pedelec",
    "THG mit Vorketten","THG ohne Vorketten","Direkter CO2-Emissionsfaktor"),
  original = c(164,165,175,111,70,90,30,44,26,42,3,406,352,344),
  occupancy = c("1.4 people/car", rep("Pkw group 1.4; subtype not specified",4),
                "16%","53%","30%","47%","19%","1 rider",rep("Not applicable",3)))
travel <- seq_len(nrow(de)) <= 11
de$publisher <- "Umweltbundesamt"
de$title <- ifelse(travel,
  "Vergleich der durchschnittlichen Emissionen einzelner Verkehrsmittel im Personenverkehr in Deutschland 2024: Linien- und Individualverkehr",
  "Entwicklung der spezifischen Treibhausgas-Emissionen des deutschen Strommix in den Jahren 1990–2025, Climate Change 16/2026")
de$url <- ifelse(travel, transport_url, power_url)
de$published <- ifelse(travel, "TREMOD 6.71B 2025-10; release day unstated; index updated 2026-05-05",
                        "2026-03")
de$accessed <- accessed
de$page <- ifelse(travel, "p.1 GHG column", "Table 3 p.22, 2025 column; Table 2 p.16")
de$year <- ifelse(travel, 2024, 2025)
de$verification <- ifelse(travel, "Verified published model estimate; finality unstated",
                          "Verified estimate; provisional")
de$geography <- ifelse(travel, "Germany, national mode averages",
                       "German domestic generation adjusted for losses; excludes trade balance")
de$boundary <- c(rep("Operation plus energy supply and conversion, AR5",11),
                 "GHG including upstream", "Direct GHG only", "Direct CO2 only")
de$original_unit <- ifelse(travel, "g CO2e/passenger-km",
                           ifelse(de$key == "directCO2", "g CO2/kWh", "g CO2e/kWh"))
de$unit <- paste0("k", de$original_unit)
de$value <- de$original / 1000
check("Mass conversion only", all(de$value * 1000 == de$original) &&
      all(sub("^k", "", de$unit) == de$original_unit), "g to kg; indicator and denominator unchanged")
# Optional independent text extraction check on the publisher PDFs (see README).
if ("--verify-pdfs" %in% commandArgs(TRUE)) {
  traffic <- trimws(readLines(file.path(root, ".traffic.tmp"), warn = FALSE))
  power <- readLines(file.path(root, ".power.tmp"), warn = FALSE)
  for (i in which(travel)) {
    pattern <- paste0("^(davon +)?", de$source_row[i], " +", de$original[i], " +")
    stopifnot(sum(grepl(pattern, traffic)) == 1)
  }
  for (i in 12:14) {
    prefix <- c("862","771","765")[i-11]
    stopifnot(any(grepl(paste0(prefix, " +[0-9 ]+ +", de$original[i], " *$"), power)))
  }
  method <- readLines(file.path(root, ".method.tmp"), warn = FALSE)
  stopifnot(any(grepl("Average local bus +13.62 +0.10151", method)),
            any(grepl("Average.*0.147.*24.44", method)),
            any(grepl("2025.*0.13096.*0.01299", method)))
  message("Both UBA source tables reconciled")
}
emit("german_emission_factor_sources", de)

# Each service gets an explicit mapping. A shared source is never summed twice.
app <- data.frame(activity = c("Average car","Petrol car","Diesel car","Hybrid car",
  "Battery electric car","Local bus","Scheduled coach","Regional rail",
  "Long-distance rail","Metro","Tram","Motorcycle","Household electricity",
  "Walking","Conventional bicycle","Pedelec"),
  de_key = c("car","petrol","diesel","hybrid","bev","bus","coach","regional","long",
             "urban","urban",NA,"power",NA,NA,"pedelec"),
  uk_key = c("car","petrol","diesel","hybrid","bev","bus","coach","rail","rail",
             "metro","tram","motorcycle","power",NA,NA,NA),
  input = c(rep("Personal passenger-km/week",11), "Vehicle-km and occupancy if supported",
            "Household kWh/month and residents", rep("Personal km/week",3)),
  requirement = c("Personal travel only; do not divide again by Q4",
    rep("Requires fuel-specific input",2), "Confirm hybrid definition and plug-in share",
    "Identify BEV and exclude home charging overlap", "Confirm Q2 local service",
    "Scheduled long-distance bus only", "Confirm Q3 regional", "Confirm Q3 long-distance",
    rep("Combined urban class only; no separate mode rate",2), "No matching TREMOD table row",
    "Q5 and Q6; exclude transport charging; equal shares",
    rep("Zero propulsion only; no lifecycle factor",2), "Electric assist; energy included"),
  applicability = c("Clarify Q1",rep("Future",4),"Split Q2","Split Q2","Split Q3",
    "Split Q3",rep("Future",2),"Unsupported","National proxy",rep("Qualitative",2),"Future"))
app$recommended_source <- ifelse(is.na(app$de_key), NA,
                                ifelse(app$de_key == "power", power_url, transport_url))
emit("emission_factor_applicability", app)

# Keep all separate UK components as separate context rows.
links <- merge(app, data.frame(uk_key = uk$key, u = seq_len(nrow(uk))),
               by = "uk_key", all.x = TRUE, sort = FALSE)
u <- links$u
g <- match(links$de_key, de$key)
comparison <- data.frame(activity = links$activity, uk_id = uk$ID[u],
  uk_original = uk[[10]][u], uk_uom = uk$UOM[u], uk_indicator = uk[[9]][u],
  uk_unit = uk$unit[u], uk_year = uk$reporting_year[u], uk_basis = uk$basis[u],
  uk_boundary = uk$boundary[u], uk_geo = uk$geography[u], uk_occupancy = uk$occupancy[u],
  uk_verification = uk$verification[u], uk_url = uk$url[u],
  de_key = de$key[g], de_original = de$original[g], de_original_unit = de$original_unit[g],
  de_value = de$value[g], de_unit = de$unit[g], de_year = de$year[g],
  de_boundary = de$boundary[g], de_geo = de$geography[g], de_occupancy = de$occupancy[g],
  de_verification = de$verification[g], recommended_source = links$recommended_source,
  constraint = links$requirement)
comparison$assessment <- ifelse(is.na(u) | is.na(g), "Missing counterpart",
  ifelse(comparison$uk_unit != comparison$de_unit, "Vehicle vs passenger and boundary mismatch",
  ifelse(links$de_key == "power", "Separate UK components vs inclusive German grid proxy",
         "Operation vs energy-inclusive; service definitions also differ")))
comparison$directly_comparable <- FALSE
check("Comparison gate", !any(comparison$directly_comparable) &&
      !anyNA(comparison$assessment), "Context only; no ratios, differences or plots")
emit("uk_germany_factor_comparison", comparison)

# Only four illustrative inputs. Generic bus/rail answers cannot select a service.
proposal <- de[match(c("car","bus","regional","power"), de$key), ]
proposal$status <- "For review only; conditional on input definition"
proposal$condition <- app$requirement[match(proposal$key, app$de_key)]
check("Source and indicator", all(proposal$url %in% c(transport_url, power_url)) &&
      all(proposal$unit == c(rep("kg CO2e/passenger-km",3),"kg CO2e/kWh")) &&
      !anyNA(proposal) && !anyDuplicated(proposal$key), "UBA only; no CO2-only or vehicle-km inputs")
emit("proposed_mvp_factors", proposal)
# Illustrative disjoint trips and non-charging household use, not user data.
examples <- data.frame(activity = proposal$key, raw_quantity = c(100,30,60,216.5),
  raw_unit = c(rep("passenger-km/week",3),"household kWh/month"),
  allocation = c(rep("one traveller; occupancy embedded",3),"2 residents; 4.33 weeks/month"),
  weekly_quantity = c(100,30,60,216.5 / 2 / 4.33),
  unit = c(rep("passenger-km",3),"kWh"), factor = proposal$value,
  factor_unit = proposal$unit, source = proposal$url)
examples$kg_co2e_week <- examples$weekly_quantity * examples$factor
check("Non-overlapping example", identical(examples$activity, c("car","bus","regional","power")) &&
  all(examples$factor_unit == paste0("kg CO2e/", examples$unit)) &&
  isTRUE(all.equal(examples$kg_co2e_week, c(16.4,2.7,2.64,10.15))),
  "Distinct trips; home excludes charging; one inclusive factor per activity")
total <- examples[NA_integer_, ]
total$activity <- "Covered activities only"
total$kg_co2e_week <- sum(examples$kg_co2e_week)
emit("calculation_examples", rbind(examples, total))
check("Unsupported rows", all(is.na(comparison$de_value[is.na(g)])) &&
      all(is.na(comparison$uk_original[is.na(u)])) && !any(eligible & !a$available),
      "Missing sources and blank values stay missing")
check("Unchanged and ignored", hash() == digest &&
      system2("git", c("check-ignore", "-q", book)) == 0, "Original workbook ignored")
emit("emission_factor_validation_checks", checks)
print(table(a$status))
print(table(a$indicator_class, a$available))
print(total$kg_co2e_week)
