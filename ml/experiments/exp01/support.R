# Private support check only. No cleaning, derived datasets, predictions or scores.
source("ml/experiments/exp01/prepare.R")
verify()
split_path <- file.path(private,"split-seed17-v1.json")
hash <- system2("sha256sum",shQuote(split_path),stdout=TRUE)
stopifnot(substr(hash,1,64)=="75af01461acf3be770bfc6d70a8d231be673cfa8ddecdc289806524318e9400c")
s <- jsonlite::read_json(split_path)
x <- read.csv(input,check.names=FALSE,colClasses="character",na.strings=NULL)
f <- read.csv(file.path(private,"prepared-v1","features.csv"),colClasses="character")
km <- as.numeric(x[[6]])
subsets <- list(primary_car=x[[5]]=="Car", positive=!is.na(km) & km>0,
                zero=!is.na(km) & km==0, missing=is.na(km))
# Screen each mobility challenge separately. No counts or IDs leave this process.
eligible <- function(ids, mask, challenge) {
  key <- intersect(unlist(ids),x[[1]][mask])
  rows <- f[f$participant_id %in% key & f$challenge_id==challenge,]
  length(unique(rows$participant_id))>=10 &&
    all(vapply(labels,function(y) length(unique(rows$participant_id[rows$target==y]))>=5,logical(1)))
}
for (partition in c(list(s$test),s$validation)) {
  pass <- vapply(subsets,function(mask) any(vapply(challenges[1:2],function(ch)
    eligible(partition,mask,ch),logical(1))),logical(1))
  message(if (any(pass)) "Review eligible cells privately" else "All mobility cells below threshold")
}
