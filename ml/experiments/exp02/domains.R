# Frozen domains. Blank is distinct from zero, explicit refusal and inapplicability.
power <- c("Full control — I can perform most electricity-saving activities independently.",
           "Partial control — I can perform some electricity-saving activities, but others depend on people I live with.",
           "No control — I cannot independently perform electricity-saving activities.")
ability <- c("Yes, I can perform basic maintenance independently.",
             "Yes, but I need assistance from someone else.",
             "No, I am currently unable to perform basic maintenance.")
domains <- list("5"=modes, "7"=c("Yes","No","Not applicable — I do not travel by car"),
                "8"=c("Yes","No","Not applicable — I do not make short car journeys"),
                "9"=character(), "12"=power, "13"=ability)
