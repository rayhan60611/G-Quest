# Base R only. No estimator, prediction or metric code.
source("ml/experiments/exp01/manifest.R")
context_names <- unlist(Map(function(key, suffix) paste0(key,"=",suffix),
  c("active_travel_feasibility","public_transport_feasibility","plant_based_capacity_week",
    "food_waste_incidents_30_days","electricity_control","device_maintenance_ability"),
  list(c("yes","no","not_applicable_no_short_car_journeys","unknown"),
       c("yes","no","not_applicable_no_car","unknown"),
       c("value","answered","unknown"),c("value","answered","unknown"),
       c("full_control","partial_control","no_control","unknown"),
       c("independent","with_assistance","currently_unable","unknown"))),use.names=FALSE)

# Fixed, row-local transformation. Metadata never enters the predictor matrix.
predictors <- function(data, variant) {
  stopifnot(variant %in% c("A","B"))
  keys <- c(columns, if (variant=="B") context_names)
  stopifnot(identical(names(data),c("submission_id","challenge_id","target",keys)))
  x <- as.matrix(data[keys])
  stopifnot(is.numeric(x))
  if (variant=="B") for (key in c("plant_based_capacity_week","food_waste_incidents_30_days")) {
    value <- paste0(key,"=value")
    v <- x[,value]
    unknown <- x[,paste0(key,"=unknown")]==1
    answered <- x[,paste0(key,"=answered")]==1
    stopifnot(all(is.na(v)==unknown),!any(unknown & answered),
              all(v[!answered & !unknown]==0),all(v[answered]>=0))
    v[unknown] <- 0
    x[,value] <- log1p(v)
  }
  stopifnot(all(is.finite(x)))
  rownames(x) <- NULL
  x
}

# One class-count vector per group. Target approximately equal class totals
# subject to hard capacities, then improve by swaps without changing sizes.
allocate <- function(counts,k) {
  n <- nrow(counts)
  stopifnot(n>=k, all(colSums(counts>0)>=k))
  capacity <- n %/% k + as.integer(seq_len(k)<=n%%k)
  scaled <- sweep(counts,2,colSums(counts)/k,"/")
  totals <- matrix(0,k,ncol(counts))
  fold <- integer(n)
  for (i in order(-rowSums(scaled^2),runif(n))) {
    cost <- drop(totals %*% scaled[i,])
    cost[capacity==0] <- Inf
    f <- which.min(cost)
    fold[i] <- f
    totals[f,] <- totals[f,]+scaled[i,]
    capacity[f] <- capacity[f]-1L
  }
  pairs <- combn(n,2)
  i <- pairs[1,]
  j <- pairs[2,]
  delta <- scaled[j,]-scaled[i,]
  repeat {
    # Half the change in summed squared deviation for every possible swap.
    shift <- rowSums(delta*(totals[fold[i],]-totals[fold[j],]+delta))
    best <- which.min(shift)
    if (shift[best]>= -1e-12) break
    ids <- pairs[,best]
    f <- fold[ids]
    totals[f[1],] <- totals[f[1],]+delta[best,]
    totals[f[2],] <- totals[f[2],]-delta[best,]
    fold[ids] <- rev(f)
  }
  fold
}

plan <- function(data) {
  stopifnot(!anyNA(data$submission_id),all(nzchar(data$submission_id)),
            all(data$target %in% labels),!anyDuplicated(data[c("submission_id","challenge_id")]))
  set.seed(17,kind="Mersenne-Twister",normal.kind="Inversion",sample.kind="Rejection")
  ids <- sort(unique(data$submission_id),method="radix")
  counts <- unclass(table(factor(data$submission_id,levels=ids),factor(data$target,levels=labels)))
  outer <- data.frame(submission_id=ids,outer=allocate(counts,5))
  inner <- do.call(rbind,lapply(1:5,function(o) {
    keep <- outer$outer!=o
    data.frame(submission_id=ids[keep],outer=o,inner=allocate(counts[keep,,drop=FALSE],3))
  }))
  list(outer=outer,inner=inner)
}

validate_plan <- function(data,folds) {
  ids <- data$submission_id
  out <- folds$outer
  inn <- folds$inner
  partition <- function(key,fold,groups,k) {
    stopifnot(!anyDuplicated(key),setequal(key,groups),all(fold %in% seq_len(k)),
              diff(range(tabulate(fold,nbins=k)))<=1)
  }
  support <- function(mask) {
    counts <- table(factor(data$target[mask],levels=labels))
    stopifnot(all(counts>0))
    c(length(unique(ids[mask])),sum(mask),as.integer(counts))
  }
  pair <- function(train,test) {
    stopifnot(!length(intersect(ids[train],ids[test])))
    c(support(train),support(test))
  }
  partition(out$submission_id,out$outer,unique(ids),5)
  stopifnot(all(inn$outer %in% 1:5))
  stats <- list()
  for (o in 1:5) {
    test <- ids %in% out$submission_id[out$outer==o]
    stats[[paste0("Outer ",o)]] <- pair(!test,test)
    sub <- inn[inn$outer==o,]
    partition(sub$submission_id,sub$inner,unique(ids[!test]),3)
    for (i in 1:3) {
      valid <- ids %in% sub$submission_id[sub$inner==i]
      stopifnot(!any(valid & test))
      stats[[paste0("Inner ",o,".",i)]] <- pair(!test & !valid,valid)
    }
  }
  do.call(rbind,stats)
}
