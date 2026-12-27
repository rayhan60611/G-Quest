# Private projection pipe for outer.py. No scoring or row files.
source("ml/experiments/exp02/folds.R")
outer_blocks <- function(a,b,outer) {
  stopifnot(identical(a,b[names(a)]), !anyDuplicated(outer$submission_id),
            !anyDuplicated(a[c("submission_id","challenge_id")]),
            setequal(a$submission_id,outer$submission_id),setequal(outer$outer,1:5))
  fold <- outer$outer[match(a$submission_id,outer$submission_id)]
  part <- function(mask) {
    x <- predictors(a[mask,],"A")
    z <- predictors(b[mask,],"B")
    stopifnot(identical(x,z[,columns]),setequal(a$target[mask],labels))
    cbind(a[mask,1:3],as.data.frame(z,check.names=FALSE))
  }
  lapply(1:5,function(o) list(train=part(fold!=o),test=part(fold==o)))
}
if (sys.nframe()==0) {
  stopifnot(!isatty(stdout()))
  read <- function(name) read.csv(file.path("../PrivateData/EXP02",name),check.names=FALSE)
  batches <- outer_blocks(read("prepared-v1/A.csv"),read("prepared-v1/B.csv"),
                          read("folds-seed17-v1/outer.csv"))
  for (o in 1:5) for (role in c("train","test")) {
    block <- batches[[o]][[role]]
    block[4:42] <- lapply(block[4:42],function(x) sprintf("%.17g",x))
    write.table(cbind(o,role,block),sep="\t",quote=FALSE,row.names=FALSE,col.names=FALSE)
  }
}
