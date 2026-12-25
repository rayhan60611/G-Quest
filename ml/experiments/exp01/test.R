source("ml/experiments/exp01/prepare.R")
expect_error <- function(expr, reason) {
  msg <- tryCatch({force(expr); ""}, error=conditionMessage)
  stopifnot(grepl(reason,msg,fixed=TRUE))
}
verify()
expect_error(verify(strrep("0",64)), "checksum mismatch")
expect_error(run("prepared-v1"), "already exists")
stopifnot(habit_level(checkbox[7],1)=="false", habit_level(checkbox[8],1)=="withheld")
expect_error(choices(c("invalid"),checkbox,checkbox[7:8],6), "TRUE")
expect_error(choices(paste(checkbox[c(1,7)],collapse=", "),checkbox,checkbox[7:8],6), "TRUE")
check_repeat <- function() {
  tmp <- basename(tempfile("repeat-",tmpdir=private))
  run(tmp)
  path <- file.path(private,tmp)
  on.exit(unlink(path,recursive=TRUE))
  original <- file.path(private,"prepared-v1")
  files <- c("canonical.jsonl","non_targets.jsonl","features.csv","eda.txt")
  for (f in files) {
    bytes <- function(dir) readBin(file.path(dir,f),"raw",n=file.size(file.path(dir,f)))
    stopifnot(identical(bytes(path),bytes(original)))
  }
  verify()
}
check_repeat()
message("Checksum, overwrite, checkbox and byte reproducibility tests passed")
