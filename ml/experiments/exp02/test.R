# Synthetic only. No private file reads or writes.
source("ml/experiments/exp02/features.R")
fixture <- function() {
  x <- as.data.frame(matrix("",6,22),stringsAsFactors=FALSE)
  x[[1]] <- "synthetic-only"
  x[[2]] <- "I agree to participate."
  x[[2]][5] <- "declined"
  x[[4]] <- "Germany"
  x[[4]][6] <- "elsewhere"
  for (k in c(7,8,12,13)) x[[k]] <- c(domains[[as.character(k)]],"","","")
  x[[10]] <- c("100","0","","2","1","1")
  x[[11]] <- c("0","","50","4","1","1")
  x[[14]] <- c("0","","1440","30","10","10")
  x[[15]] <- checkbox[c(1,7,8,6,2,3)]
  for (k in 16:21) x[[k]] <- rep(labels,2)
  x
}
x <- fixture()
sets <- prepare_sets(x)
A <- sets$A
B <- sets$B
stopifnot(nrow(A)==24,ncol(A)==20,ncol(B)==42,identical(A,B[names(A)]),
          identical(names(A)[-1:-3],columns),all(table(A$submission_id)==6),
          A[1,10]==0,A[7,10]==-1,A[13,10]==1,A[19,10]==30/1440,
          A[7,"minutes_state=unknown"]==1,A[1,"corresponding_habit=true"]==1,
          A[2,"corresponding_habit=false"]==1,A[13,"corresponding_habit=withheld"]==1,
          B[3,"plant_based_capacity_week=value"]==100,
          B[4,"food_waste_incidents_30_days=value"]==0,
          B[4,"food_waste_incidents_30_days=answered"]==1,
          is.na(B[10,"food_waste_incidents_30_days=value"]),
          B[10,"food_waste_incidents_30_days=unknown"]==1,
          B[16,"food_waste_incidents_30_days=value"]==50,
          B[13,"active_travel_feasibility=not_applicable_no_short_car_journeys"]==1,
          B[14,"public_transport_feasibility=not_applicable_no_car"]==1,
          B[11,"electricity_control=partial_control"]==1,
          B[18,"device_maintenance_ability=currently_unable"]==1)
for (k in 1:6) {
  block <- B[startsWith(names(B),paste0(context_keys[k],"="))]
  flags <- block[!endsWith(names(block),"=value")]
  active <- B$challenge_id==challenges[k]
  stopifnot(all(rowSums(flags)==active),all(as.matrix(block[!active,])==0))
}
# Metadata, unrelated answers and target changes cannot affect predictors.
x[[1]] <- "another synthetic marker"
x[[22]] <- "irrelevant"
x[[16]] <- "Hard"
stopifnot(identical(prepare_sets(x)$B[-1:-3],B[-1:-3]))
x[[16]][1:3] <- other
mixed <- prepare_sets(x)
stopifnot(identical(mixed$non_targets$target,other),nrow(mixed$B)==21,
          identical(mixed$A,mixed$B[names(A)]))
for (k in c(7,10,12,15,16)) {
  invalid <- x
  invalid[[k]][1] <- "invalid"
  stopifnot(inherits(try(prepare_sets(invalid),silent=TRUE),"try-error"))
}
message("Synthetic feature and isolation checks passed")
