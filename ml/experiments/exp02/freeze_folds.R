source("ml/experiments/exp02/folds.R")
pins <- c("greenquest_exp02_survey_snapshot.csv"="f1e78f3ea3df63c488ebd0eb4dcd778b63aaf0a9b6683883f3bdc8d90a58f2fa",
          "prepared-v1/SHA256SUMS"="3c32dda8caf26dbf023ed92f7d55025e24882bd75411f2ad5c8368bda34e688e",
          "prepared-v1/A.csv"="747b31df00cb3964737b7ef16a585abcad48c5cf74aa17750abfd49073b13e0c",
          "prepared-v1/B.csv"="89374c167623b2df7566b144361ac3519edd7e0106bb588293cd3c30db1b042f",
          "prepared-v1/non_targets.csv"="97171b76d081967a81660f7f53b7062ca660521ff40c8f9eaf673abcba4c8a74")
hash <- function(file) {
  stopifnot(file.exists(file),!nzchar(Sys.readlink(file)))
  substr(system2("sha256sum",shQuote(file),stdout=TRUE),1,64)
}

freeze <- function() {
  root <- file.path(dirname(normalizePath(".")),"PrivateData","EXP02")
  stopifnot(normalizePath(root)==root,as.integer(file.mode(root))==448L,
            !nzchar(Sys.readlink(file.path(root,"prepared-v1"))))
  verify <- function() for (f in names(pins)) {
    if (!identical(hash(file.path(root,f)),pins[[f]])) stop("Input checksum mismatch")
  }
  verify()
  read_set <- function(f) read.csv(file.path(root,"prepared-v1",f),check.names=FALSE)
  a <- read_set("A.csv")
  b <- read_set("B.csv")
  xa <- predictors(a,"A")
  xb <- predictors(b,"B")
  stopifnot(identical(a,b[names(a)]),identical(xa,xb[,columns]),
            nrow(a)==613,length(unique(a$submission_id))==108,
            all(table(factor(a$target,levels=labels))==c(318,215,80)))
  folds <- plan(a)
  stats <- validate_plan(a,folds)
  stopifnot(identical(folds,plan(b)),identical(stats,validate_plan(b,folds)))
  dest <- file.path(root,"folds-seed17-v1")
  mask <- Sys.umask("0077")
  on.exit(Sys.umask(mask))
  stage <- tempfile(".folds-",tmpdir=root)
  stopifnot(dir.create(stage,mode="0700"))
  on.exit(unlink(stage,recursive=TRUE),add=TRUE)
  files <- c("outer.csv","inner.csv","inputs.sha256")
  for (key in names(folds)) {
    file <- file.path(stage,paste0(key,".csv"))
    write.csv(folds[[key]],file,row.names=FALSE)
    stopifnot(identical(read.csv(file),folds[[key]]))
  }
  writeLines(paste(pins,names(pins),sep="  "),file.path(stage,"inputs.sha256"))
  hashes <- vapply(file.path(stage,files),hash,"",USE.NAMES=FALSE)
  writeLines(paste(hashes,files,sep="  "),file.path(stage,"SHA256SUMS"))
  stopifnot(hash(file.path(stage,"SHA256SUMS"))==
            "dfd4fdef50d91f47a952b4793f68469aa3b107db344679ebb6672a521c4210ea")
  verify()
  if (file.exists(dest)) {
    stopifnot(!nzchar(Sys.readlink(dest)),identical(list.files(dest),list.files(stage)))
    for (f in list.files(stage)) stopifnot(hash(file.path(dest,f))==hash(file.path(stage,f)))
    message("Existing fold manifests verified")
  } else {
    stopifnot(is.na(Sys.readlink(dest)),file.rename(stage,dest))
    message("Private fold manifests created")
  }
  stopifnot(as.integer(file.mode(dest))==448L,
            all(as.integer(file.mode(list.files(dest,full.names=TRUE)))==384L))
  cat("Split | Train groups/rows/E/M/H | Evaluation groups/rows/E/M/H\n")
  for (s in rownames(stats)) cat(s,"|",paste(stats[s,1:5],collapse="/"),"|",
                                  paste(stats[s,6:10],collapse="/"),"\n")
}
if (sys.nframe()==0) freeze()
