# Run from the repository root. No application or earlier phase outputs are written.
root <- "GQuest_EDA_UK_GHG"
.libPaths(c(file.path(root, ".r-library"), .libPaths()))
if (!requireNamespace("jsonlite", quietly = TRUE)) stop("Install jsonlite per PREPROCESSING.md")
out <- file.path(root, "outputs")
path <- function(name) file.path(out, name)
csv <- function(name) read.csv(path(name), na.strings = "", check.names = FALSE,
                               fileEncoding = "UTF-8", stringsAsFactors = FALSE)
write_table <- function(x, name) write.csv(x, path(name), row.names = FALSE, na = "",
                                           fileEncoding = "UTF-8")
validation <- data.frame()
check <- function(test, ok, detail) {
  if (!isTRUE(ok)) stop(test)
  validation <<- rbind(validation, data.frame(test, result = "PASS", detail))
}

# Pin reviewed Phase 03 inputs so a source change requires a release decision.
pins <- c(german_emission_factor_sources.csv =
            "663801eed10cbf2aa6014c8beb2c554c535204f27fb7b1f9f164eccf1ba3e750",
          proposed_mvp_factors.csv =
            "3159846b38331e1d55f12b9c2842a9145be22ff08b1a315db0d0eda8148656dd",
          emission_factor_applicability.csv =
            "d7d98a30e330694633702211d593ada410177d122cd56a0ec0d3dd1c551aadac")
hashes <- system2("sha256sum", path(names(pins)), stdout = TRUE)
check("Phase 03 SHA-256", identical(substr(hashes, 1, 64), unname(pins)), "Three pinned inputs")
sources <- csv("german_emission_factor_sources.csv")
core <- csv("proposed_mvp_factors.csv")
app <- csv("emission_factor_applicability.csv")
types <- c(car = "car_average", bus = "bus_local", regional = "rail_regional",
           power = "electricity_household", petrol = "car_petrol", diesel = "car_diesel",
           hybrid = "car_hybrid", bev = "car_electric", coach = "bus_long_distance",
           long = "rail_long_distance", urban = "rail_urban_combined", pedelec = "pedelec",
           walk = "walking", cycle = "cycling_conventional", motorcycle = "motorcycle")
keys <- names(types)
id <- function(type) paste0("de.", type)
verified <- keys %in% sources$key
assumed <- keys %in% c("walk","cycle")
power <- keys == "power"
d <- sources[match(keys, sources$key), ]
check("Release membership", identical(core$key, keys[1:4]) &&
      identical(which(!verified), 13:15) && !anyDuplicated(sources$key) &&
      all(core$value == d$value[1:4]), "4 core, 8 extensions, 2 assumptions, 1 unsupported")
unit <- ifelse(power, "kWh", "passenger-km")
rates <- paste0("kg CO2e/", unit)
check("UBA total GHG and denominator", all(d$publisher[verified] == "Umweltbundesamt") &&
      all(startsWith(d$verification[verified], "Verified")) &&
      all(d$unit[verified] == rates[verified]) &&
      all(d$original_unit[verified] == substring(rates[verified], 2)) &&
      all(d$value[verified] == d$original[verified] / 1000) &&
      all(d$value[verified] > 0), "12 exact g to kg conversions, no direct-only series")
status <- ifelse(keys %in% core$key, "core_candidate",
          ifelse(verified, "optional_extension", ifelse(assumed, "assumption_only", "unsupported")))
notes <- app$requirement[match(keys, app$de_key)]
notes[power] <- "National proxy. Allocate non-charging consumption equally. No additional loss uplift."
notes[assumed] <- "Method assumption only. Excludes equipment, food, infrastructure and lifecycle."
notes[keys == "motorcycle"] <- "No matching German factor. Never substitute UK data."
notes[keys == "urban"] <- "One combined urban class. Count each journey once."
values <- d$value
values[assumed] <- 0
boundary <- d$boundary
boundary[assumed] <- "Operational propulsion only"
registry <- data.frame(
  factor_id = id(types), activity_category = ifelse(power, "electricity", "transport"),
  activity_type = unname(types),
  display_name = c("Average passenger car","Local bus","Regional railway","Household electricity",
    "Petrol car","Diesel car","Hybrid car","Battery electric car","Scheduled long-distance bus",
    "Long-distance railway","Tram, urban rail and metro","Pedelec","Walking",
    "Conventional cycling","Motorcycle"),
  country_code = "DE", factor_value = values, factor_unit = rates, input_unit = unit,
  original_value = d$original, original_unit = d$original_unit, reference_year = d$year,
  publisher = d$publisher, source_title = d$title, source_url = d$url,
  source_page = ifelse(verified, ifelse(power, 22L, 1L), NA_integer_),
  source_table = ifelse(verified, ifelse(power, "Table 3, 2025 column",
    "TREMOD 6.71B passenger comparison, GHG column"), NA_character_),
  source_key = d$key, source_row = d$source_row, source_locator = d$page,
  source_publication = d$published, source_accessed = d$accessed, geography = d$geography,
  emission_boundary = boundary, occupancy_assumption = d$occupancy,
  includes_upstream_emissions = ifelse(verified, TRUE, ifelse(assumed, FALSE, NA)),
  provisional_status = ifelse(verified, ifelse(power, "provisional_estimate",
    "model_finality_unspecified"), NA_character_),
  verification_status = ifelse(verified, "verified_external",
    ifelse(assumed, "method_assumption", "unavailable")),
  source_verification = d$verification, applicability_status = status, usage_notes = notes)
check("Identifiers", !anyDuplicated(registry$factor_id) && !anyNA(notes) &&
      all(grepl("^de[.][a-z_]+$", registry$factor_id)), "15 stable German IDs")
check("Traceability", all(complete.cases(registry[verified, ])) &&
      all(is.na(registry$original_value[!verified])) &&
      identical(which(values == 0), which(assumed)) && identical(which(is.na(values)), 15L),
      "Only walking and conventional cycling have assumed zero propulsion")
write_table(registry, "greenquest_emission_factors.csv")
metadata <- list(schema_version = "1.0.0", dataset_version = "1.0.0-rc.1",
  geographical_coverage = "DE", release_status = "technical_review",
  calculation_methodology = list(
    purpose = "Weekly indicative estimate for covered activities only",
    transport = "Personal weekly passenger-km times rate. Never divide by occupancy.",
    electricity = "Monthly household kWh excluding overlapping charging times 12 / 52 / residents",
    coverage = "Withhold ambiguous, missing, unsupported or overlapping components and report gaps",
    rounding = "Display only", eligible_status = "core_candidate"),
  sources = unique(registry[verified, c("publisher","source_title","source_url",
    "source_publication","source_accessed","reference_year","source_page","source_table")]),
  records = registry)
json_path <- path("greenquest_emission_factors.json")
jsonlite::write_json(metadata, json_path, pretty = TRUE, auto_unbox = TRUE,
                     na = "null", digits = NA, dataframe = "rows")
read_registry <- function(file) {
  data <- jsonlite::read_json(file, simplifyVector = TRUE)
  if (!identical(data[["schema_version"]], "1.0.0"))
    stop("Unsupported registry schema")
  data
}
doc <- read_registry(json_path)
raw <- jsonlite::read_json(json_path, simplifyVector = FALSE)
same <- function(a,b) identical(names(a),names(b)) &&
  all(vapply(names(a), function(k) identical(a[[k]], b[[k]]), logical(1)))
check("CSV and JSON parity", same(registry, csv("greenquest_emission_factors.csv")) &&
      same(registry, doc$records), "All fields, types and missing positions round-trip")
check("Native JSON types", all(vapply(raw$records, function(row) {
  all(vapply(c("factor_value","original_value","reference_year","source_page"),
    function(k) k %in% names(row) && (is.numeric(row[[k]]) || is.null(row[[k]])), logical(1)))
}, logical(1))) && is.null(raw$records[[15]]$factor_value) &&
  !any(unlist(raw) == "NA"), "JSON numbers and nulls; no string NA")

# Explicit activity codes are different from raw questionnaire field names.
r <- doc$records
mapping <- data.frame(activity_code = r$activity_type,
  questionnaire_field = c("car_km_week","bus_km_week","train_km_week","electricity_kwh_month",
    rep("car_km_week",4),"bus_km_week","train_km_week",rep(NA_character_,5)),
  required_context = r$display_name, factor_id = r$factor_id,
  quantity_unit = ifelse(power, "household kWh/month", "personal km/week"),
  status = r$applicability_status, rule = notes)
mapping$required_context[power] <- "household_size and charging separation"
mapping <- rbind(mapping, data.frame(activity_code = c("bus","train"),
  questionnaire_field = c("bus_km_week","train_km_week"),
  required_context = c("Confirm local or scheduled long-distance",
                       "Confirm regional, long-distance or combined urban"),
  factor_id = NA_character_, quantity_unit = "personal km/week", status = "ambiguous",
  rule = "No default. Confirm service and split mixed journeys."))
write_table(mapping, "greenquest_activity_mapping.csv")

# Consumption example. Each component represents one distinct activity.
component <- function(code = NULL, quantity = NULL, unit = NULL, residents = NULL, charging = "unknown",
                      occupants = NULL, allow_extension = FALSE) {
  # Carry the request in memory so weekly() can recompute rather than trust a subtotal.
  request <- list(code = code, quantity = quantity, unit = unit, residents = residents,
                  charging = charging, occupants = occupants, allow_extension = allow_extension)
  result <- function(reason, kg = NA_real_) {
    row <- data.frame(activity = unname(code), reason, kg = unname(kg))
    attr(row, "request") <- request
    row
  }
  if (!is.character(code) || is.object(code) || !is.null(dim(code)) ||
      length(code) != 1L || is.na(code) || !nzchar(code)) {
    code <- "<invalid>"
    return(result("invalid_activity"))
  }
  i <- match(code, r$activity_type)
  if (code %in% c("bus","train")) return(result("ambiguous_service"))
  if (is.na(i) || is.na(r$factor_value[i])) return(result("unsupported"))
  if (r$verification_status[i] != "verified_external") return(result("assumption_only"))
  if (r$applicability_status[i] != "core_candidate" &&
      !(isTRUE(allow_extension) && r$applicability_status[i] == "optional_extension"))
    return(result("inactive"))
  if (!is.null(occupants)) return(result("occupancy_already_embedded"))
  if (is.null(quantity) || identical(quantity, NA) || identical(quantity, NA_real_) ||
      identical(quantity, NA_integer_))
    return(result("missing_quantity"))
  real_scalar <- function(x) typeof(x) %in% c("integer","double") && !is.object(x) &&
    is.null(dim(x)) && length(x) == 1L && is.finite(x)
  if (!real_scalar(quantity) || quantity < 0)
    return(result("invalid_quantity"))
  positive <- quantity > 0
  if (r$input_unit[i] == "kWh" && identical(unit, "household kWh/month")) {
    if (!real_scalar(residents) ||
        residents < 1 || residents != floor(residents)) return(result("invalid_residents"))
    # Preserve the normal calculation order and avoid intermediate overflow.
    annual <- quantity * 12
    quantity <- if (is.finite(annual)) annual / 52 / residents else quantity * (12 / 52) / residents
  } else if (!identical(unit, paste0(r$input_unit[i], "/week"))) {
    return(result("incompatible_unit"))
  }
  if (r$input_unit[i] == "kWh" && positive &&
      !identical(charging, "separated") && !identical(charging, "none"))
    return(result("charging_overlap_risk"))
  kg <- quantity * r$factor_value[i]
  if (!is.finite(kg) || (positive && kg == 0)) return(result("numeric_range"))
  result("ok", kg)
}
weekly <- function(..., required = character()) {
  # One weekly subtotal per activity code. Do not decide which duplicate is valid.
  items <- list(...)
  invalid <- function(activity, reason) data.frame(activity, reason, kg = NA_real_)
  valid <- function(x) {
    req <- attr(x, "request", exact = TRUE)
    if (!is.list(req) || is.object(req) || !identical(names(req), names(formals(component))))
      return(FALSE)
    tryCatch(identical(x, do.call(component, req, quote = TRUE)), error = function(e) FALSE)
  }
  parts <- data.frame(activity = character(), reason = character(), kg = numeric())
  for (item in items) {
    if (!valid(item)) item <- invalid("<invalid>", "invalid_component")
    attr(item, "request") <- NULL
    parts <- rbind(parts, item)
  }
  duplicates <- setdiff(parts$activity[duplicated(parts$activity)], "<invalid>")
  for (code in duplicates) {
    parts <- rbind(parts[parts$activity != code, ], invalid(code, "duplicate_activity"))
  }
  if (!is.character(required) || anyNA(required) || any(!nzchar(required)))
    stop("Required activities must be named with nonempty activity codes")
  for (code in setdiff(required, parts$activity))
    parts <- rbind(parts, invalid(code, "missing_activity"))
  if (!nrow(parts)) parts <- invalid("<scope>", "empty_scope")
  known <- !is.na(parts$kg)
  total <- if (any(known)) sum(parts$kg[known]) else NA_real_
  gaps <- parts[!known, c("activity","reason"), drop = FALSE]
  if (any(known) && !is.finite(total)) {
    gaps <- rbind(gaps, data.frame(activity = "<total>", reason = "aggregate_overflow"))
    return(list(status = "unavailable", kg = NA_real_, scope = parts$activity, unavailable = gaps))
  }
  list(status = if (all(known)) "covered" else if (any(known)) "partial" else "unavailable",
       kg = total,
       scope = parts$activity,
       unavailable = gaps)
}

# Test oracles are independent of registry values. CSV stores round-trip decimal strings.
pkm <- "passenger-km/week"
monthly <- "household kWh/month"
electric <- function(q, n, charging = "none")
  component("electricity_household", q, monthly, residents = n, charging = charging)
car <- component("car_average", 100, pkm)
bus <- component("bus_local", 30, pkm)
rail <- component("rail_regional", 60, pkm)
home <- component("electricity_household", 25, "kWh/week", charging = "none")
cases <- data.frame()
decimal <- function(v) if (is.na(v)) NA_character_ else sprintf("%.17g", v)
test <- function(label, result, expected = NA_real_, issue = NA_character_) {
  state <- if (is.na(issue)) "covered" else if (is.na(expected)) "unavailable" else "partial"
  gaps <- result$unavailable
  actual_issue <- if (nrow(gaps)) paste(gaps$activity, gaps$reason, sep = ":", collapse = "|") else NA_character_
  pass <- identical(result$status, state) && identical(actual_issue, issue) &&
    isTRUE(all.equal(result$kg, expected, tolerance = 1e-13))
  cases <<- rbind(cases, data.frame(test = label, expected_kg = decimal(expected),
    observed_kg = decimal(result$kg), display_kg = if (is.na(result$kg)) NA else sprintf("%.2f", result$kg),
    status = result$status, unavailable = actual_issue, pass))
}
test("100 personal car km", weekly(car), 16.4)
test("30 local bus km", weekly(bus), 2.7)
test("60 regional rail km", weekly(rail), 2.64)
test("25 personal kWh", weekly(home), 10.15)
test("Four covered activities", weekly(car,bus,rail,home), 31.89)
test("240 monthly kWh shared by two", weekly(electric(240,2)), 11.243076923076923)
test("Confirmed zero distance", weekly(component("car_average",0,pkm)), 0)
test("Confirmed zero electricity", weekly(electric(0,2,"unknown")), 0)
test("Missing electricity", weekly(electric(NA_real_,2)), issue = "electricity_household:missing_quantity")
test("Missing distance", weekly(component("car_average",NULL,pkm)), issue = "car_average:missing_quantity")
test("Negative distance", weekly(component("car_average",-1,pkm)), issue = "car_average:invalid_quantity")
test("Negative electricity", weekly(electric(-1,2)), issue = "electricity_household:invalid_quantity")
for (n in list(0, -1, 1.5, NA_real_, NULL))
  test(paste("Invalid residents", deparse(n)), weekly(electric(240,n)),
       issue = "electricity_household:invalid_residents")
moto <- component("motorcycle",10,pkm)
test("Unsupported motorcycle", weekly(moto), issue = "motorcycle:unsupported")
test("Vehicle distance rejected", weekly(component("car_average",100,"vehicle-km/week")),
     issue = "car_average:incompatible_unit")
test("No second occupancy division", weekly(component("car_average",100,pkm,occupants = 2)),
     issue = "car_average:occupancy_already_embedded")
bev <- component("car_electric",100,pkm,allow_extension = TRUE)
test("Charging unresolved", weekly(bev,electric(240,2,"unknown")), 7,
     "electricity_household:charging_overlap_risk")
test("Charging removed from 240 kWh", weekly(bev,electric(240,2,"separated")), 18.243076923076923)
test("Generic bus", weekly(component("bus",30,pkm)), issue = "bus:ambiguous_service")
test("Generic train", weekly(component("train",60,pkm)), issue = "train:ambiguous_service")
test("Partial coverage", weekly(car,moto,component("train",60,pkm)), 16.4,
     "motorcycle:unsupported|train:ambiguous_service")
test("Optional coach disabled", weekly(component("bus_long_distance",60,pkm)),
     issue = "bus_long_distance:inactive")
test("Walking assumption excluded", weekly(component("walking",20,pkm)),
     issue = "walking:assumption_only")
test("Conventional cycle excluded", weekly(component("cycling_conventional",10,pkm)),
     issue = "cycling_conventional:assumption_only")
test("Pedelec explicitly enabled", weekly(component("pedelec",10,pkm,allow_extension=TRUE)), 0.03)
write_table(cases, "greenquest_calculation_test_cases.csv")
if (!all(cases$pass)) print(cases[!cases$pass, ])
check("Reference calculations", all(cases$pass), paste(nrow(cases), "test cases"))
check("Default eligibility", identical(which(vapply(seq_len(nrow(r)), function(i) {
  z <- component(r$activity_type[i], 1, paste0(r$input_unit[i], "/week"), charging = "none")
  z$reason == "ok"
}, logical(1))), 1:4), "Only four verified review candidates enabled in reference mode")
check("Ambiguity", all(is.na(mapping$factor_id[mapping$status == "ambiguous"])) &&
      all(mapping$factor_id[!is.na(mapping$factor_id)] %in% r$factor_id),
      "No generic bus or rail default")
write_table(validation, "preprocessing_validation.csv")
print(validation, row.names = FALSE)
