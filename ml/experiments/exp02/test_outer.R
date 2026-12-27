source("ml/experiments/exp02/outer.R")
outer <- data.frame(submission_id=paste0("fixture",1:10),outer=rep(1:5,each=2))
a <- data.frame(submission_id=rep(outer$submission_id,each=3),
                challenge_id=rep(challenges[1:3],10),target=rep(labels,10))
for (key in columns) a[[key]] <- 0
b <- a
for (key in context_names) b[[key]] <- 0
blocks <- outer_blocks(a,b,outer)
for (block in blocks) {
  stopifnot(!length(intersect(block$train$submission_id,block$test$submission_id)),
            nrow(block$train)==24,nrow(block$test)==6,ncol(block$test)==42)
}
stopifnot(all(table(unlist(lapply(blocks,function(z) z$test$submission_id)))==3))
b[1,4] <- 1
stopifnot(inherits(try(outer_blocks(a,b,outer),silent=TRUE),"try-error"))
message("Synthetic outer projections passed")
