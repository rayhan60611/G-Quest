# Read-only structural inspection for this specific Excel snapshot in base R.
path <- "GQuest_EDA_UK_GHG/datasets/raw/ghg-conversion-factors-2026-flat-format-revised.xlsx"
xml <- function(member) {
  con <- unz(path, member, open = "rb")
  on.exit(close(con))
  size <- with(unzip(path, list = TRUE), Length[Name == member])
  result <- rawToChar(readBin(con, "raw", size))
  Encoding(result) <- "UTF-8"
  result
}
matches <- function(x, pattern) regmatches(x, gregexpr(pattern, x, perl = TRUE, useBytes = TRUE))[[1]]
sheets <- matches(xml("xl/workbook.xml"), '<sheet name="[^"]+"[^>]+>')
print(sheets)
print(matches(xml("docProps/core.xml"), "<dcterms:[^>]+>[^<]+"))
strings <- matches(xml("xl/sharedStrings.xml"), "(?s)<si>.*?</si>")
strings <- gsub("<[^>]+>", "", strings)
strings <- gsub("&amp;", "&", strings, fixed = TRUE)
for (i in seq_along(sheets)) {
  sheet <- xml(sprintf("xl/worksheets/sheet%d.xml", i))
  print(matches(sheet, "<dimension [^>]+>"))
  cells <- matches(sheet, '<c r="[^"]+"[^>]*><v>[^<]+</v>')
  stopifnot(length(cells) == length(matches(sheet, "<v>")))
  addr <- sub('^<c r="([^"]+)".*', "\\1", cells)
  row <- as.integer(sub("^[A-Z]+", "", addr))
  column <- sub("[0-9]+$", "", addr)
  value <- sub(".*<v>([^<]+)</v>", "\\1", cells)
  shared <- grepl(' t="s"', cells)
  stopifnot(all(shared | !grepl(' t="', cells)))
  value[shared] <- strings[as.integer(value[shared]) + 1L]
  if (i == 1) {
    print(as.Date(as.numeric(value[addr %in% c("C14", "C20")]), origin = "1899-12-30"))
  } else {
    records <- row >= 7 & row <= 8746
    stopifnot(identical(row[records & column == "A"], 7:8746))
    type <- ifelse(shared, "text", "numeric")
    print(table(column[records], type[records]))
    print(unique(value[records & column == "J" & shared]))
  }
  preview <- i == 1 | row <= 7 | row >= max(row) - 5
  cat(paste(addr[preview], value[preview]), sep = "\n")
}
