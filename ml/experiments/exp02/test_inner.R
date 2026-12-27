source("ml/experiments/exp02/inner.R")
reject <- function(expr) stopifnot(inherits(try(force(expr),silent=TRUE),"try-error"))
outer <- data.frame(submission_id=paste0("fixture",1:10),outer=rep(1:5,each=2))
inner <- data.frame(submission_id=outer$submission_id[-(1:2)],outer=1,inner=rep(1:3,length.out=8))
a <- data.frame(submission_id=rep(outer$submission_id,each=3),
                challenge_id=rep(challenges[1:3],10),target=rep(labels,10))
for (key in columns) a[[key]] <- 0
b <- a
for (key in context_names) b[[key]] <- 0
splits <- inner_data(a,b,outer,inner,1)
for (split in splits) {
  stopifnot(!length(intersect(split$train$submission_id,split$valid$submission_id)),
            setequal(c(split$train$submission_id,split$valid$submission_id),inner$submission_id))
}
reject(inner_data(a,b[nrow(b):1,],outer,inner,1))
changed <- b
changed[1,4] <- 1
reject(inner_data(a,changed,outer,inner,1))
reject(inner_data(a,transform(b,extra=target),outer,inner,1))
inner$submission_id[1] <- outer$submission_id[1]
reject(inner_data(a,b,outer,inner,1))
message("Inner-only R projection and alignment checks passed")
