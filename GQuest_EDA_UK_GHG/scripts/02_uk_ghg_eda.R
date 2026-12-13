# Run from repository root. Read-only workbook, deterministic UTF-8 exports.
root <- "GQuest_EDA_UK_GHG"
stopifnot(requireNamespace("readxl", quietly = TRUE))
invisible(Sys.setlocale("LC_COLLATE", "C"))
book <- file.path(root, "datasets/raw/ghg-conversion-factors-2026-flat-format-revised.xlsx")
hash <- grep("^[a-f0-9]{64}$", readLines(file.path(root, "datasets/README.md")), value = TRUE)
verify <- function() stopifnot(length(hash) == 1L,
  identical(substr(system2("sha256sum", book, stdout = TRUE), 1, 64), hash))
verify()
x <- as.data.frame(readxl::read_excel(book, sheet = "Factors by Category",
  range = "A6:J8746", col_types = c(rep("text", 9), "numeric"), trim_ws = FALSE))
n <- nrow(x)
rows <- seq_len(n) + 6L
v <- x[[10]]
missing <- is.na(v)
# Run Phase 01 separately and align its final worksheet by Excel address.
audit <- new.env()
invisible(capture.output(sys.source(file.path(root, "scripts/01_uk_ghg_inspection.R"), audit)))
stored <- function(letter) audit$value[match(paste0(letter, rows), audit$addr)]
decimal <- stored("J")
# Phase 01 leaves XML greater-than entities in vehicle weight labels.
for (k in 1:9) {
  expected <- stored(LETTERS[k])
  Encoding(expected) <- "UTF-8"
  stopifnot(identical(x[[k]], gsub("&gt;", ">", expected, fixed = TRUE)))
}
stopifnot(identical(x$ID, stored("A")), !anyNA(x$ID), is.numeric(v),
  identical(names(x), audit$value[match(paste0(LETTERS[1:10], 6), audit$addr)]),
  identical(is.na(decimal), missing), sum(audit$records & audit$column == "A") == n,
  all(colSums(!is.na(x)) == tabulate(match(audit$column[audit$records], LETTERS), ncol(x))),
  identical(v, as.numeric(decimal)))
# Preserve Excel decimal strings on export instead of write.csv rounding doubles.
records <- data.frame(x, excel_row = rows, check.names = FALSE)
records[[10]] <- decimal
save_csv <- function(data, key) {
  path <- file.path(root, "outputs", paste0("uk_ghg_", key, ".csv"))
  write.csv(data, path, row.names = FALSE, na = "", fileEncoding = "UTF-8")
  check <- read.csv(path, check.names = FALSE, colClasses = "character",
                    na.strings = "", fileEncoding = "UTF-8")
  stopifnot(identical(names(check), names(data)), nrow(check) == nrow(data))
  for (k in seq_along(data)) stopifnot(identical(check[[k]], as.character(data[[k]])))
}
distinct <- function(z) length(unique(z[!is.na(z)]))
energy <- startsWith(x[[9]], "kWh")
summary_row <- function(idx) {
  z <- v[idx]
  total <- length(idx)
  absent <- sum(is.na(z))
  data.frame(total, available = total - absent, missing = absent,
    missing_pct = round(100 * absent / total, 4), zero = sum(z == 0, na.rm = TRUE),
    negative = sum(z < 0, na.rm = TRUE), positive = sum(z > 0, na.rm = TRUE))
}
overview <- data.frame(columns = ncol(x), unique_ids = distinct(x$ID),
  duplicate_ids = distinct(x$ID[duplicated(x$ID)]), duplicate_records = sum(duplicated(x)),
  scopes = distinct(x$Scope), categories = distinct(x[[3]]), subcategories = distinct(x[[4]]),
  units = distinct(x$UOM), indicators = distinct(x[[9]]), summary_row(seq_len(n)))
save_csv(overview, "overview")
save_csv(rbind(data.frame(kind = "GHG", summary_row(which(!energy))),
               data.frame(kind = "Energy", summary_row(which(energy)))), "factor_types")
dictionary <- data.frame(column = names(x), type = sapply(x, typeof), distinct = sapply(x, distinct),
  definition = c("Source factor identifier", "Reporting boundary", "Major category",
  "Subcategory", "Activity or material detail", "Optional additional detail",
  "Source qualifier such as fuel or technology", "Activity input unit",
  "Output indicator per input unit", "2026 conversion value for indicated output"))
save_csv(dictionary, "data_dictionary")
absent <- colSums(is.na(x))
fields <- data.frame(column = names(x), total = n, available = n - absent,
                     missing = absent, missing_pct = round(100 * absent / n, 4))
save_csv(fields, "missing_values")
grouped <- function(cols) {
  keys <- x[cols]
  # Group observed combinations only, including incomplete hierarchy paths.
  codes <- lapply(keys, function(z) match(z, unique(z)))
  groups <- split(seq_len(n), do.call(paste, codes))
  out <- cbind(keys[vapply(groups, function(idx) idx[1], integer(1)), , drop = FALSE],
               do.call(rbind, lapply(groups, summary_row)))
  stopifnot(sum(out$total) == n, sum(out$missing) == sum(missing),
            all(out$available == out$positive + out$zero + out$negative))
  out[order(-out$total), ]
}
dimensions <- list(category = 3, scope = 2, unit = 8, indicator = 9, level2 = 4)
tables <- lapply(dimensions, grouped)
for (key in names(tables)) {
  tab <- tables[[key]]
  save_csv(tab[1:2], paste0(key, "_counts"))
  save_csv(tab, paste0(key, "_missingness"))
}
save_csv(grouped(3:6), "hierarchy")
save_csv(grouped(c(3, 4, 8)), "category_units")
repeated <- function(z) duplicated(z) | duplicated(z, fromLast = TRUE)
save_csv(records[repeated(x), ], "duplicate_records")
save_csv(records[repeated(x$ID), ], "duplicate_ids")
save_csv(records[which(v == 0), ], "zero_factors")
save_csv(records[which(v < 0), ], "negative_factors")

# Review pool, including unavailable values and alternative accounting boundaries.
major <- x[[3]]
subgroup <- tolower(sub("^(WTT- |Managed )", "", x[[4]]))
activity <- rep(NA_character_, n)
activity[startsWith(subgroup, "cars (")] <- "Passenger car"
activity[subgroup %in% c("motorbike", "motorbikes")] <- "Motorcycle"
passenger <- major %in% c("Business travel- land", "WTT- pass vehs & travel- land")
activity[passenger & subgroup == "bus"] <- "Public transport - bus"
activity[passenger & subgroup == "rail"] <- "Public transport - rail"
activity[passenger & subgroup == "taxis"] <- "Taxi"
activity[major %in% c("Business travel- sea", "WTT- business travel- sea") &
           subgroup == "ferry"] <- "Public transport - ferry"
activity[major %in% c("Fuels", "WTT- fuels") &
           grepl("^(Petrol |Diesel |CNG$|LPG$)", x[[5]])] <- "Road fuel proxy"
activity[major %in% c("UK electricity", "WTT- UK electricity") |
           x[[4]] == "T&D- UK electricity"] <- "Household grid proxy"
idx <- which(!is.na(activity) & !energy)
candidates <- data.frame(records[idx, ], activity = activity[idx], check.names = FALSE)
stopifnot(!anyNA(candidates$UOM), identical(candidates$ID, x$ID[candidates$excel_row - 6L]),
          identical(candidates$UOM, x$UOM[candidates$excel_row - 6L]),
          identical(is.na(candidates[[10]]), missing[idx]))
save_csv(candidates, "greenquest_candidates")
pool <- split(idx, activity[idx])
save_csv(data.frame(activity = names(pool), do.call(rbind, lapply(pool, summary_row))),
         "candidate_summary")

# Horizontal bars show record counts or percentages, never factor magnitudes.
chart <- function(key, title, labels, values, percent = FALSE, colors = "#14766F") {
  png(file.path(root, "visualizations", paste0("uk_ghg_", key, ".png")),
      width = 12, height = max(4, 1.8 + length(labels) * 0.35), units = "in",
      res = 300, pointsize = 12, bg = "white")
  on.exit(dev.off())
  ink <- "#19354C"
  par(mar = c(3, 1, 3, 2), col.axis = ink, fg = ink, las = 1, xaxs = "i")
  par(mai = replace(par("mai"), 2, max(strwidth(labels, units = "in")) + 0.28))
  limit <- if (percent) 100 else max(values)
  y <- barplot(rev(values), names.arg = rev(labels), horiz = TRUE, axes = FALSE,
               col = rev(colors), border = NA, space = 0.45, xlim = c(0, limit * 1.15))
  ticks <- pretty(c(0, limit))
  axis(1, at = ticks[ticks <= limit], tck = -0.012, cex.axis = 0.85)
  text(rev(values), y, if (percent) sprintf("%.2f%%", rev(values)) else rev(values),
       pos = 4, cex = 0.92, col = ink)
  mtext(title, side = 3, adj = 0, line = 1, font = 2, cex = 1.25)
  mtext(if (percent) "Missing observations (%)" else "Records", side = 1, line = 2)
}
chart("availability", "2026 conversion values", c("Available", "Missing"),
      c(sum(!missing), sum(missing)), colors = c("#14766F", "#BD5629"))
chart("missing_values", "Missing observations by column", fields$column,
      fields$missing_pct, TRUE, "#BD5629")
for (key in c("category", "scope", "unit")) {
  tab <- tables[[key]]
  if (key == "unit") tab <- head(tab, 10)
  chart(paste0(key, "_counts"), switch(key, category = "Records by Level 1 category",
    scope = "Records by reporting scope", unit = "Ten most frequent activity units"),
    tab[[1]], tab$total)
}
tab <- tables$category
tab <- tab[order(-tab$missing_pct), ]
chart("category_missingness", "Missing conversion values by Level 1 category",
      tab[[1]], tab$missing_pct, TRUE, "#BD5629")
verify()
print(overview)
