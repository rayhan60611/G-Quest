snapshot <- "greenquest_exp01_survey_snapshot_2026-12-24.csv"
digest <- "d013429ea4abc67d043445917a7e670a231c787fd01a458c1249c0c5d1a30b6d"
version <- "gquest.difficulty.v1-draft"
layout <- "gquest.difficulty.features.v1-draft"
titles <- c("Green Commute", "Public Transport Day", "Plant-Based Meal",
            "Zero Food Waste", "Energy Saver", "Device Longevity")
challenges <- c("car-free-commute", "public-transport-day", "plant-based-meal",
                "zero-food-waste", "energy-saver", "device-longevity")
habits <- c("walking_cycling", "public_transport", "plant_based_meals",
            "food_waste_prevention", "energy_saving", "device_maintenance")
checkbox <- c("Walking or cycling instead of using a car for short journeys.",
              "Using public transportation instead of a car.",
              "Eating plant-based meals.",
              "Planning meals or using leftovers to reduce food waste.",
              "Switching off unnecessary lights and electronic devices.",
              "Maintaining electronic devices to extend their lifespan.",
              "None of the above.", "Prefer not to answer.")
labels <- c("Easy", "Medium", "Hard")
other <- c("Not possible for me", "Not applicable", "Unable to judge")
states <- c("unknown", "skipped", "untouched")
minute_levels <- c("answered", states)
habit_levels <- c("false", "true", states, "withheld")
columns <- c(paste0("challenge_id=", challenges), "available_minutes_day/1440",
             paste0("minutes_state=", minute_levels), paste0("corresponding_habit=", habit_levels))
modes <- c("Car","Public transportation (bus, tram, train)","Bicycle or Walking","Mixed","")
fields <- c("ID","Consent","Age","Country","Mode","Car km","Public feasibility",
            "Active feasibility","Bicycle access","Meal capacity","Waste","Energy control",
            "Device ability","Minutes","Habits",titles,"Willingness")
