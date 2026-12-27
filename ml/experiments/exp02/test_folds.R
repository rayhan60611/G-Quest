# Synthetic only, with no external data dependencies.
source("ml/experiments/exp02/folds.R")
reject <- function(expr) stopifnot(inherits(try(force(expr),silent=TRUE),"try-error"))
data <- data.frame(submission_id=rep(sprintf("fixture%02d",1:31),each=3),
                   challenge_id=rep(challenges[1:3],31),target=rep(labels,31))
f <- plan(data)
s <- validate_plan(data,f)
stopifnot(nrow(s)==20,all(s>0),identical(f,plan(data[nrow(data):1,])),
          all(table(f$inner$submission_id)==4))
bad <- f
bad$inner$submission_id[1] <- f$outer$submission_id[f$outer$outer==1][1]
reject(validate_plan(data,bad))
bad <- f
bad$outer <- rbind(f$outer,f$outer[1,])
reject(validate_plan(data,bad))
bad <- f
bad$inner <- bad$inner[-1,]
reject(validate_plan(data,bad))
no_hard <- data
no_hard$target[no_hard$submission_id %in% f$outer$submission_id[f$outer$outer==1]] <- "Easy"
reject(validate_plan(no_hard,f))
reject(plan(data[data$target!="Hard",]))
reject(plan(rbind(data,data[1,])))

a <- data
for (name in columns) a[[name]] <- 0
b <- a
for (name in context_names) b[[name]] <- 0
v <- "plant_based_capacity_week=value"
b[[v]][1:3] <- c(100,0,NA)
b[["plant_based_capacity_week=answered"]][1:2] <- 1
b[["plant_based_capacity_week=unknown"]][3] <- 1
x <- predictors(b,"B")
stopifnot(ncol(x)==39,identical(x[,columns],predictors(a,"A")),
          identical(x[1:3,v],c(log1p(100),0,0)),
          x[3,"plant_based_capacity_week=unknown"]==1,
          x[2,"plant_based_capacity_week=answered"]==1)
b$target <- rev(b$target)
b$submission_id <- "ignored"
stopifnot(identical(x,predictors(b,"B")))
reject(predictors(transform(b,leak=target),"B"))
reject(predictors(b,"A"))
b[[v]][3] <- 1
reject(predictors(b,"B"))
message("Synthetic nested partition, coverage and feature tests passed")
