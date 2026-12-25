counts <- function(v) c(positive=sum(v>0, na.rm=TRUE), zero=sum(v==0, na.rm=TRUE),
                        missing=sum(is.na(v)))
distribution <- function(group, target) table(group, factor(target, levels=c(labels, other)))
analyse <- function(raw, x, p) {
  target <- p$meta$target
  supervised <- target[p$use]
  classes <- table(factor(supervised, levels=labels))
  mode <- factor(match(x[[5]], modes), levels=1:5,
                 labels=c("Car","Public","Bike/walk","Mixed","Missing"))
  km <- as.numeric(x[[6]])
  distance <- ifelse(is.na(km),"Missing",ifelse(km==0,"Zero","Positive"))
  time <- as.numeric(x[[14]])
  patterns <- split(supervised, apply(p$features[p$use,], 1, paste, collapse=":"))
  distinct <- vapply(patterns, function(v) length(unique(v)), integer(1))
  stopifnot(length(target)==624, sum(!p$use)==41, length(supervised)==583,
            length(unique(p$meta$participant_id[p$use]))==103,
            all(classes==c(304,204,75)), all(table(mode)==c(9,81,7,5,2)),
            all(counts(km)==c(39,53,12)), length(patterns)==129, sum(distinct>1)==75)
  missing <- cbind(Source=colSums(raw==""), Germany=colSums(x==""))
  rownames(missing) <- fields
  groups <- factor(p$j, levels=1:6, labels=titles)
  mobility <- lapply(1:2, function(j) {
    y <- target[p$j==j]
    list(mode=distribution(mode,y), distance=distribution(distance,y))
  })
  names(mobility) <- titles[1:2]
  list(blanks=missing, respondents_by_mode=table(mode), car_km=counts(km),
       minutes=counts(time), known_minutes_median=median(time, na.rm=TRUE),
       meal_capacity_above_21=sum(as.numeric(x[[10]])>21,na.rm=TRUE),
       habits=table(groups,factor(p$habit, levels=c("false","true","withheld"))),
       difficulty=distribution(groups,target), mobility=mobility,
       difficulty_by_habit=distribution(p$habit,target),
       difficulty_by_minutes=distribution(ifelse(is.na(p$minutes),"Missing",
         ifelse(p$minutes==0,"Zero","Positive")),target),
       supervised=classes, imbalance=unname(max(classes)/min(classes)),
       patterns_by_number_of_labels=table(distinct),
       observations_in_conflicts=sum(lengths(patterns)[distinct>1]))
}
