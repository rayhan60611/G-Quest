# EXP01's project() is called only after replacing the first column with a group key.
source("ml/experiments/exp01/prepare.R")
source("ml/experiments/exp02/domains.R")

context_keys <- c("active_travel_feasibility", "public_transport_feasibility",
                  "plant_based_capacity_week", "food_waste_incidents_30_days",
                  "electricity_control", "device_maintenance_ability")
context_fields <- c(8,7,10,11,12,13)
codes <- list(c("yes","no","not_applicable_no_short_car_journeys"),
              c("yes","no","not_applicable_no_car"), NULL, NULL,
              c("full_control","partial_control","no_control"),
              c("independent","with_assistance","currently_unable"))

context_block <- function(g, j, k) {
  # Rows are grouped by submission, with one active row per block per submission.
  field <- context_fields[k]
  v <- g[[field]]
  stopifnot(!anyNA(v))
  if (is.null(codes[[k]])) {
    stopifnot(all(grepl("^[0-9]+$",v[v!=""])))
    value <- as.numeric(v)
    stopifnot(all(value[v!=""]<=2^53-1))
    # NA is an unanswered applicable count. Inactive slots carry structural zeros.
    block <- cbind(value=value, answered=as.integer(v!=""), unknown=as.integer(v==""))
  } else {
    categories <- c(domains[[as.character(field)]],"")
    stopifnot(all(v %in% categories))
    block <- 1L * outer(v,categories,"==")
    colnames(block) <- c(codes[[k]],"unknown")
  }
  out <- matrix(0, length(j), ncol(block))
  out[j==k,] <- block
  colnames(out) <- paste0(context_keys[k],"=",colnames(block))
  out
}

prepare_sets <- function(x) {
  g <- x[x[[2]]=="I agree to participate." & x[[4]]=="Germany",,drop=FALSE]
  stopifnot(nrow(g)>0, all(unlist(g[16:21]) %in% c(labels,other)))
  g[[1]] <- sprintf("S%04d",seq_len(nrow(g)))
  selected <- choices(g[[15]],checkbox,checkbox[7:8],6)
  p <- project(g,selected)
  names(p$meta)[1] <- "submission_id"
  extra <- do.call(cbind,lapply(1:6,function(k) context_block(g,p$j,k)))
  all_rows <- data.frame(p$meta,p$features,extra,check.names=FALSE)
  stopifnot(!anyDuplicated(names(all_rows)), !anyDuplicated(p$meta[1:2]),
            all(is.finite(p$features)), identical(colnames(p$features),columns))
  B <- all_rows[p$use,,drop=FALSE]
  A <- B[c(names(p$meta),columns)]
  list(A=A,B=B,non_targets=all_rows[!p$use,,drop=FALSE])
}
