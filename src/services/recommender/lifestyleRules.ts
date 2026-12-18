import type { RuleBasedRecommendationInputs } from "../../../lib/questionnaireAdapters";
import type { RecommendationOutput, RecommenderChallengeItem } from "./types";

type Inputs = RuleBasedRecommendationInputs;
type Habit = NonNullable<Inputs["existing_habits"]["value"]>[number];

function match(id: string, q: Inputs): { habit: Habit; reason: string } | null {
  const car = q.car_km_week.value;
  const transit = q.public_transport_feasibility.value;
  const hasTrips = car !== null && car > 0 && transit !== "not_applicable_no_car";
  switch (id) {
    case "car-free-commute": {
      if (!hasTrips || q.active_travel_feasibility.value !== "yes") return null;
      const access = q.bicycle_access.value;
      const bike = access === "regular_access" || access === "occasional_access";
      return {
        habit: "walking_cycling",
        reason: bike
          ? "You said a short trip could change. Walk only if feasible, or cycle if you can ride safely and have a bike available."
          : "You said a short trip could change. Try this only if walking is safe and feasible for you.",
      };
    }
    case "public-transport-day":
      if (!hasTrips || transit !== "yes") return null;
      return { habit: "public_transport", reason: "You said public transport could replace a regular car journey." };
    case "plant-based-meal":
      if (q.plant_based_capacity_week.value === null || q.plant_based_capacity_week.value < 1) return null;
      return { habit: "plant_based_meals", reason: "You have room for at least one plant-based main meal this week." };
    case "zero-food-waste": {
      const waste = q.food_waste_incidents_30_days.value;
      if (waste === null) return null;
      return {
        habit: "food_waste_prevention",
        reason: waste === 0
          ? "You reported no edible food waste in the last 30 days. Keep that habit going."
          : "You reported discarding edible food. Plan a meal around leftovers or ingredients you have.",
      };
    }
    case "energy-saver": {
      const control = q.electricity_control.value;
      if (control !== "full_control" && control !== "partial_control") return null;
      return {
        habit: "energy_saving",
        reason: control === "partial_control"
          ? "You reported partial control. Switch off only unused lights or devices you control."
          : "You control energy use at home. Switch off an unused light or device when safe.",
      };
    }
    case "device-longevity":
      // V2 records assistance needs but cannot confirm that help is available.
      if (q.device_maintenance_ability.value !== "independent") return null;
      return { habit: "device_maintenance", reason: "You can do basic device care independently. Try a safe cleaning task or software update." };
    default:
      return null;
  }
}

export function rankLifestyleChallenges(
  candidates: RecommenderChallengeItem[], q: Inputs, limit: number,
): RecommendationOutput[] {
  const minutes = q.available_minutes_day.value;
  const preferences = q.preferred_challenges.value;
  if (minutes === null || preferences?.includes("none")) return [];
  const habits = q.existing_habits.value;
  return candidates.flatMap(item => {
    if (item.requiredTimePerDayMins > minutes) return [];
    const fit = match(item.id, q);
    if (!fit) return [];
    const preferred = preferences?.some(id => id === item.id);
    const maintenance = habits?.includes(fit.habit) ||
      (item.id === "zero-food-waste" && q.food_waste_incidents_30_days.value === 0);
    // Four priority tiers. Never interpret missing habits as evidence of a new habit.
    const score = (preferred ? 2 : 0) + (maintenance ? 0 : 1);
    return [{
      challengeId: item.id, score, minutes: item.requiredTimePerDayMins,
      reason: fit.reason, source: "rules" as const,
    }];
  }).sort((a, b) => b.score - a.score || a.minutes - b.minutes ||
    a.challengeId.localeCompare(b.challengeId))
    .slice(0, limit)
    .map(({ minutes: _minutes, ...result }) => result);
}
