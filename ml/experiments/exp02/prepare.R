# From the repository root. No output paths accepted from callers.
source("ml/experiments/exp02/features.R")

validate_sets <- function(sets) {
  A <- sets$A
  B <- sets$B
  N <- sets$non_targets
  all_meta <- rbind(A[1:3],N[1:3])
  unknown <- B[paste0(context_keys,"=unknown")]
  stopifnot(identical(dim(A),c(613L,20L)), identical(dim(B),c(613L,42L)),
            identical(dim(N),c(41L,42L)), identical(A,B[names(A)]),
            length(unique(A$submission_id))==108,
            length(unique(all_meta$submission_id))==109,
            all(table(all_meta$submission_id)==6), !anyDuplicated(all_meta[1:2]),
            all(table(factor(A$target,levels=labels))==c(318,215,80)),
            all(table(factor(N$target,levels=other))==c(23,12,6)),
            all(colSums(unknown)==c(0,0,2,5,0,1)), sum(rowSums(unknown)==0)==605,
            all(colSums(is.na(B))==ifelse(names(B)=="plant_based_capacity_week=value",2,
                ifelse(names(B)=="food_waste_incidents_30_days=value",5,0))),
            all(nzchar(all_meta$submission_id)))
  counts <- rbind(B,N)
  stopifnot(max(counts[["plant_based_capacity_week=value"]],na.rm=TRUE)==100,
            max(counts[["food_waste_incidents_30_days=value"]],na.rm=TRUE)==50)
}

write_sets <- function(sets,dir) {
  for (key in names(sets)) {
    file <- file.path(dir,paste0(key,".csv"))
    frame <- sets[[key]]
    # Preserve the baseline division by 1440 across CSV round trips.
    frame[[10]] <- sprintf("%.17g",frame[[10]])
    write.csv(frame,file,row.names=FALSE,quote=1:3,na="NA",fileEncoding="UTF-8")
    back <- read.csv(file,check.names=FALSE,colClasses=c(rep("character",3),
                     rep("numeric",ncol(frame)-3)))
    original <- sets[[key]]
    stopifnot(identical(names(back),names(original)),
              identical(unname(as.matrix(back[1:3])),unname(as.matrix(original[1:3]))),
              identical(unname(as.matrix(back[-(1:3)])),unname(as.matrix(original[-(1:3)]))))
  }
  files <- paste0(names(sets),".csv")
  lines <- vapply(files,function(f) {
    hash <- system2("sha256sum",shQuote(file.path(dir,f)),stdout=TRUE)
    stopifnot(grepl("^[0-9a-f]{64} ",hash))
    paste0(substr(hash,1,64),"  ",f)
  },"")
  writeLines(lines,file.path(dir,"SHA256SUMS"))
}

prepare_private <- function() {
  root <- normalizePath("../PrivateData/EXP02",mustWork=TRUE)
  stopifnot(identical(root,file.path(dirname(normalizePath(".")),"PrivateData","EXP02")),
            as.integer(file.mode(root))==448L)
  destination <- file.path(root,"prepared-v1")
  mask <- Sys.umask("0077")
  on.exit(Sys.umask(mask))
  stage <- tempfile(".prepare-",tmpdir=root)
  stopifnot(dir.create(stage,mode="0700"))
  on.exit(unlink(stage,recursive=TRUE),add=TRUE)
  build <- function(dir) {
    # Audit verifies both hashes before import and validates every input domain.
    source("ml/experiments/exp02/audit.R",local=TRUE)
    sets <- prepare_sets(raw)
    validate_sets(sets)
    write_sets(sets,dir)
    check_snapshot()
  }
  build(stage)
  # A repeat run verifies existing bytes without changing the saved directory.
  if (!file.exists(destination)) {
    stopifnot(is.na(Sys.readlink(destination)),file.rename(stage,destination))
    message("Published private prepared-v1")
  } else {
    stopifnot(!nzchar(Sys.readlink(destination)),dir.exists(destination),
              identical(list.files(stage,all.files=TRUE),list.files(destination,all.files=TRUE)))
    for (f in list.files(stage)) {
      saved <- file.path(destination,f)
      bytes <- function(p) readBin(p,"raw",n=file.size(p))
      stopifnot(!nzchar(Sys.readlink(saved)),identical(bytes(saved),bytes(file.path(stage,f))))
    }
    message("Byte-identical repeat verified")
  }
  stopifnot(as.integer(file.mode(destination))==448L,
            all(as.integer(file.mode(list.files(destination,full.names=TRUE)))==384L))
}
if (sys.nframe()==0) prepare_private()
