# Negative tests mutate verification copies only, never the canonical baseline.
source("ml/experiments/exp01/prepare.R")
check <- function() {
  name <- basename(tempfile("negative-",tmpdir=private))
  path <- file.path(private,name)
  stopifnot(dir.create(path,mode="0700"))
  on.exit(unlink(path,recursive=TRUE))
  baseline <- file.path(private,"prepared-v1")
  files <- c("canonical.jsonl","non_targets.jsonl","features.csv")
  stopifnot(all(file.copy(file.path(baseline,files),path)))
  parity <- function() system2(Sys.getenv("PYTHON","python3"),
    c("-B","-m","ml.experiments.exp01.verify",name),stdout=FALSE,stderr=FALSE)
  stopifnot(parity()==0)
  csv <- file.path(path,"features.csv")
  original <- readLines(csv)
  for (col in c(1,2,3,4,11)) {
    broken <- original
    parts <- strsplit(broken[2],",",fixed=TRUE)[[1]]
    parts[col] <- if (col<=3) "invalid" else "2"
    broken[2] <- paste(parts,collapse=",")
    writeLines(broken,csv)
    stopifnot(parity()!=0)
  }
  writeLines(sub("challenge_id=", "wrong=", original, fixed=TRUE), csv)
  stopifnot(parity()!=0)
  writeLines(original,csv)
  json <- file.path(path,"canonical.jsonl")
  writeLines(gsub('"unknown"', '"skipped"', readLines(json), fixed=TRUE), json)
  stopifnot(parity()!=0)
  message("Rejected group, key, target, vector, state indicator, header and canonical state mismatches")
}
check()
