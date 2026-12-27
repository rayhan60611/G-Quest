# Run from repository root with Rscript --vanilla. Only aggregate output.
path <- "../PrivateData/EXP02/greenquest_exp02_survey_snapshot.csv"
pin <- "f1e78f3ea3df63c488ebd0eb4dcd778b63aaf0a9b6683883f3bdc8d90a58f2fa"
check_snapshot <- function() {
  stopifnot(file.exists(path), !nzchar(Sys.readlink(path)))
  if (!identical(substr(system2("sha256sum", shQuote(path), stdout=TRUE),1,64),pin))
    stop("EXP02 checksum mismatch")
}
check_snapshot()
# Sourcing defines helpers only. Never invoke run(), project() or the split scripts.
source("ml/experiments/exp01/prepare.R")
verify()
read_raw <- function(p) read.csv(p, check.names=FALSE, colClasses="character",
                                  na.strings=NULL, fileEncoding="UTF-8", fill=FALSE)
raw <- read_raw(path)
old <- read_raw(input)
stopifnot(identical(dim(raw),c(111L,22L)), identical(dim(old),c(106L,22L)),
          names(raw)[1]=="Timestamp", identical(names(raw)[-1],names(old)[-1]),
          !anyNA(raw), !anyNA(old))
stamp <- raw[[1]]
stopifnot(all(grepl("^[0-9]+/[0-9]+/[0-9]+ [0-9]+:[0-9]+:[0-9]+$",stamp)),
          !anyNA(strptime(stamp,"%d/%m/%Y %H:%M:%S",tz="UTC")))

source("ml/experiments/exp02/domains.R")
audit <- function(x) {
  stopifnot(all(x[[2]]=="I agree to participate."),
            all(x[[4]] %in% c("Germany","Outside Europe")),
            all(unlist(x[16:21]) %in% c(labels,other)))
  for (k in names(domains)) stopifnot(all(x[[as.integer(k)]] %in% c("",domains[[k]])))
  for (k in c(3,6,10,11,14)) {
    v <- x[[k]][x[[k]]!=""]
    pattern <- if (k==6) "^[0-9]+([.][0-9]+)?$" else "^[0-9]+$"
    stopifnot(all(grepl(pattern,v)), all(is.finite(as.numeric(v))),
              all(as.numeric(v)<=2^53-1))
    if (k==3) stopifnot(all(as.numeric(v) %in% 1:120))
    if (k==14) stopifnot(all(as.numeric(v)<=1440))
  }
  undecided <- "I have not decided yet"
  willing <- choices(x[[22]],c(titles,undecided),character(),3)
  conflict <- lengths(willing)>1 & vapply(willing,function(v) undecided %in% v,logical(1))
  checked <- choices(x[[15]],checkbox,checkbox[7:8],6)
  keep <- x[[4]]=="Germany"
  g <- x[keep,]
  y <- as.matrix(g[16:21])
  use <- matrix(y %in% labels,nrow(g))
  counts <- t(vapply(g[16:21],function(v)
    as.integer(table(factor(v,levels=c(labels,other)))),integer(6)))
  h <- sapply(1:6,function(j) vapply(checked[keep],habit_level,"",j=j))
  context <- g[c(8,7,10,11,12,13)]
  known <- as.matrix(context)!=""
  mins <- as.numeric(g[[14]])
  km <- as.numeric(g[[6]])
  nums <- function(k) {
    v <- as.numeric(g[[k]])
    c(min(v,na.rm=TRUE),median(v,na.rm=TRUE),max(v,na.rm=TRUE),sum(v==0,na.rm=TRUE))
  }
  categories <- function(k) as.integer(table(factor(g[[k]],levels=domains[[as.character(k)]])))
  stopifnot(sum(counts)==6*nrow(g),sum(use)==sum(counts[,1:3]))
  list(conflicts=sum(conflict),flow=c(nrow(x),sum(keep),sum(!keep),length(y),sum(rowSums(use)>0),
              sum(use),sum(!use),colSums(counts)[1:3]),
       blank=cbind(colSums(x==""),colSums(g=="")),
       rating=cbind(counts,rowSums(counts[,1:3])),
       people=sapply(labels,function(z) sum(rowSums(y==z)>0)),
       habit=cbind(colSums(h=="true"),colSums(h=="false"),colSums(h=="withheld")),
       coverage=cbind(colSums(known),colSums(!known),colSums(use & known),
                      colSums(use & known & !is.na(mins) & h!="withheld")),
       numeric=rbind(nums(14),nums(10),nums(11)),
       category=rbind(categories(8),categories(7),categories(12),categories(13)),
       review=c(sum(as.numeric(g[[10]])>21,na.rm=TRUE),sum(as.numeric(g[[11]])>30,na.rm=TRUE),
                sum(km==0 & g[[8]]=="Yes",na.rm=TRUE),sum(km==0 & g[[7]]=="Yes",na.rm=TRUE),
                sum(km>0 & g[[7]]==domains[["7"]][3],na.rm=TRUE)))
}
a <- audit(old)
b <- audit(raw)
stopifnot(all(a$flow==c(106,104,2,624,103,583,41,304,204,75)))
check_snapshot()
verify()
# Print fixed headings and counts only. No raw text, keys or records.
options(width=125)
show <- function(m, rows, cols) {
  dimnames(m) <- list(rows,cols)
  print(m)
}
cat("Consent and cohort flow\n")
show(rbind(a$flow,b$flow),c("EXP01","EXP02"),
     c("Consented","Germany","Excluded","Ratings","Contributors","Targets","Other",labels))
cat("Willingness conflicts EXP01 and EXP02:",a$conflicts,b$conflicts,"\n")
cat("EXP02 repeated entries beyond first (timestamp, all answers, columns 3-15):",
    sum(duplicated(stamp)),sum(duplicated(raw[-1])),sum(duplicated(raw[3:15])),"\n")
cat("EXP02 blanks (nonzero only)\n")
missing <- b$blank[,1]>0
show(b$blank[missing,,drop=FALSE],fields[missing],c("All","Germany"))
stopifnot(sum(b$coverage[,3])==605, sum(b$coverage[,4])==506)
cat("EXP02 targets with context and with all inputs:",colSums(b$coverage)[3:4],"\n")
cat("Germany ratings\n")
show(b$rating,titles,c(labels,other,"Targets"))
show(rbind(a$people,b$people),c("EXP01 contributors","EXP02 contributors"),labels)
cat("Corresponding habit and context coverage\n")
show(cbind(b$habit,b$coverage,a$coverage[,1],a$coverage[,3]),titles,
     c("Yes","No","Withheld","Valid","Blank","ValidTarget","CompleteTarget","OldValid","OldValidTarget"))
for (z in list(a,b)) {
  cat(if (identical(z,a)) "EXP01\n" else "EXP02\n")
  show(z$numeric,c("Minutes","Meal capacity","Waste"),c("Min","Median","Max","Zero"))
  show(z$category,titles[c(1,2,5,6)],c("A","B","C"))
  cat("Review counts (meals>21, waste>30, zero km active yes, zero km transit yes, positive km transit N/A):",
      z$review,"\n")
}
