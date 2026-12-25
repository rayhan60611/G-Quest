source("ml/experiments/exp01/manifest.R")
private <- normalizePath("../PrivateData/EXP01", mustWork=TRUE)
stopifnot(identical(private, file.path(dirname(normalizePath(".")), "PrivateData", "EXP01")))
input <- file.path(private, snapshot)

verify <- function(expected=digest) {
  stopifnot(file.exists(input), !nzchar(Sys.readlink(input)))
  hash <- system2("sha256sum", shQuote(input), stdout=TRUE)
  if (!identical(substr(hash, 1, 64), expected)) stop("Snapshot checksum mismatch")
}

choices <- function(strings, domain, exclusive, limit) {
  result <- strsplit(strings, ", ", fixed=TRUE)
  for (v in result) {
    stopifnot(length(v) %in% seq_len(limit), all(v %in% domain), !anyDuplicated(v),
              length(v)==1 || !any(v %in% exclusive))
  }
  result
}

validate <- function(x) {
  headers <- jsonlite::read_json("ml/experiments/exp01/headers.json", simplifyVector=TRUE)
  stopifnot(identical(dim(x), c(106L,22L)), identical(names(x), headers), !anyNA(x),
            all(grepl("^[a-f0-9]{32}$", x[[1]])), !anyDuplicated(x[[1]]),
            !anyDuplicated(x[-1]), all(x[[2]]=="I agree to participate."),
            sum(x[[4]]=="Germany")==104, sum(x[[4]]=="Outside Europe")==2,
            all(x[[5]] %in% modes), all(x[[9]]==""))
  for (i in c(3,6,10,11,14)) {
    v <- x[[i]]
    stopifnot(all(grepl(if (i==6) "^[0-9]+([.][0-9]+)?$" else "^[0-9]+$", v[v!=""])),
              all(is.finite(as.numeric(v[v!=""]))))
  }
  stopifnot(all(as.numeric(x[[3]]) %in% 1:120),
            all(as.numeric(x[[14]])<=1440 | x[[14]]==""),
            all(x[[7]] %in% c("Yes","No","Not applicable — I do not travel by car")),
            all(x[[8]] %in% c("Yes","No","Not applicable — I do not make short car journeys")),
            all(x[[12]] %in% c(
              "Full control — I can perform most electricity-saving activities independently.",
              "No control — I cannot independently perform electricity-saving activities.",
              "Partial control — I can perform some electricity-saving activities, but others depend on people I live with.")),
            all(x[[13]] %in% c("", "No, I am currently unable to perform basic maintenance.",
              "Yes, but I need assistance from someone else.",
              "Yes, I can perform basic maintenance independently.")),
            all(unlist(x[16:21]) %in% c(labels,other)))
  choices(x[[22]], c(titles,"I have not decided yet"), "I have not decided yet", 3)
  choices(x[[15]], checkbox, checkbox[7:8], 6)
}

habit_level <- function(v, j) {
  if (checkbox[8] %in% v) "withheld" else if (checkbox[j] %in% v) "true" else "false"
}

project <- function(x, selections) {
  i <- rep(seq_len(nrow(x)), each=6)
  j <- rep(1:6, nrow(x))
  rating <- as.matrix(x[16:21])[cbind(i,j)]
  minutes <- as.integer(x[[14]][i])
  state <- ifelse(is.na(minutes), "unknown", "answered")
  habit <- mapply(habit_level, selections[i], j, USE.NAMES=FALSE)
  onehot <- function(v, levels) 1L * outer(v, levels, "==")
  features <- cbind(onehot(j, 1:6), ifelse(is.na(minutes), -1, minutes/1440),
                    onehot(state, minute_levels), onehot(habit, habit_levels))
  colnames(features) <- columns
  records <- vapply(seq_along(i), function(k) {
    h <- habit[k]
    request <- list(version=version, challenge_id=challenges[j[k]],
      available_minutes_day=list(state=state[k], value=minutes[k]),
      corresponding_habit=if (h=="withheld") list(state=h,value=NULL) else
        list(state="answered",value=h=="true"))
    row <- list(participant_id=x[[1]][i[k]], features=request,
                perceived_difficulty=list(state="answered",value=rating[k]))
    jsonlite::toJSON(list(research_consent=TRUE,row=row), auto_unbox=TRUE,
                     na="null", null="null")
  }, character(1))
  list(meta=data.frame(participant_id=x[[1]][i], challenge_id=challenges[j], target=rating),
       features=features, records=records, use=rating %in% labels, habit=habit,
       j=j, i=i, minutes=minutes)
}

source("ml/experiments/exp01/eda.R")
run <- function(name="prepared-v1") {
  stopifnot(grepl("^[a-zA-Z0-9_-]+$", name))
  verify()
  out <- file.path(private,name)
  if (file.exists(out)) stop("Output already exists")
  x <- read.csv(input, check.names=FALSE, colClasses="character", na.strings=NULL,
                fill=FALSE, row.names=NULL, fileEncoding="UTF-8")
  selections <- validate(x)
  keep <- x[[4]]=="Germany"
  cohort <- x[keep,]
  p <- project(cohort, selections[keep])
  stats <- analyse(x,cohort,p)
  verify()
  old <- Sys.umask("0077")
  on.exit(Sys.umask(old))
  if (!dir.create(out, mode="0700", showWarnings=FALSE)) stop("Cannot reserve output")
  path <- function(file) file.path(out,file)
  writeLines(p$records, path("canonical.jsonl"))
  writeLines(p$records[!p$use], path("non_targets.jsonl"))
  # Round-trip IEEE doubles without write.csv's default precision loss.
  values <- p$features[p$use,,drop=FALSE]
  storage.mode(values) <- "character"
  values[,7] <- sprintf("%.17g", p$features[p$use,7])
  rows <- cbind(p$meta[p$use,], as.data.frame(values, check.names=FALSE))
  stopifnot(identical(names(rows)[-(1:3)],columns))
  write.csv(rows, path("features.csv"), row.names=FALSE, quote=FALSE)
  writeLines(capture.output(print(stats)),path("eda.txt"))
  verify()
  message("Germany 104 | canonical 624 | supervised 583 | non-target 41")
}
if (sys.nframe()==0) {
  args <- commandArgs(TRUE)
  stopifnot(length(args)<=1)
  if (length(args)) run(args[1]) else run()
}
