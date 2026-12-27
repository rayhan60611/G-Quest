# Private pipe to inner.py. Do not write projections to disk or a terminal.
source("ml/experiments/exp02/folds.R")
inner_data <- function(a,b,outer,inner,o) {
  stopifnot(o %in% 1:5, identical(a,b[names(a)]), !anyDuplicated(outer$submission_id),
            !anyDuplicated(a[c("submission_id","challenge_id")]),
            setequal(a$submission_id,outer$submission_id))
  sub <- inner[inner$outer==o,]
  train_ids <- outer$submission_id[outer$outer!=o]
  stopifnot(!anyDuplicated(sub$submission_id),setequal(sub$submission_id,train_ids),
            setequal(sub$inner,1:3))
  fold <- sub$inner[match(a$submission_id,sub$submission_id)]
  # Only groups present in this iteration's inner manifest are eligible.
  lapply(1:3,function(i) {
    part <- function(keep) {
      rows <- which(keep)
      x <- predictors(a[rows,],"A")
      z <- predictors(b[rows,],"B")
      stopifnot(identical(x,z[,columns]),setequal(a$target[rows],labels))
      # One shared metadata vector; B's verified prefix is exactly A.
      cbind(a[rows,1:3],as.data.frame(z,check.names=FALSE))
    }
    list(train=part(fold!=i),valid=part(fold==i))
  })
}
if (sys.nframe()==0) {
  stopifnot(!isatty(stdout()))
  read <- function(name) read.csv(file.path("../PrivateData/EXP02",name),check.names=FALSE)
  batches <- inner_data(read("prepared-v1/A.csv"),read("prepared-v1/B.csv"),
                        read("folds-seed17-v1/outer.csv"),read("folds-seed17-v1/inner.csv"),
                        as.integer(commandArgs(TRUE)))
  for (i in 1:3) for (role in c("train","valid")) {
    block <- batches[[i]][[role]]
    block[4:42] <- lapply(block[4:42],function(x) sprintf("%.17g",x))
    write.table(cbind(i,role,block),sep="\t",quote=FALSE,row.names=FALSE,col.names=FALSE)
  }
}
