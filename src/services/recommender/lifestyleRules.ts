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

/** Feasibility only. The caller has already removed history and duplicate IDs. */
export function eligibleLifestyleChallenges(candidates: RecommenderChallengeItem[], q: Inputs) {
  const time = q.available_minutes_day;
  if (time.state !== "answered" || !Number.isSafeInteger(time.value) ||
      time.value <= 0 || time.value > 1440 || q.preferred_challenges.value?.includes("none")) return [];

  return candidates.flatMap(item => {
    const minutes = item.requiredTimePerDayMins;
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > time.value) return [];
    const fit = match(item.id, q);
    return fit ? [{ challengeId: item.id, minutes, ...fit }] : [];
  });
}

/**
 * Ordinal priorities only. Preference (+2) always outweighs novelty (+1).
 * Unknown, skipped, untouched and withheld habits provide no evidence of novelty.
 * Scores are neither completion probabilities nor difficulty predictions.
 */
export function rankLifestyleChallenges(
  eligible: ReturnType<typeof eligibleLifestyleChallenges>, q: Inputs, limit: number,
): RecommendationOutput[] {
  const answer = q.existing_habits;
  const habits = answer.state === "answered" && answer.value.length > 0 &&
    !answer.value.includes("prefer_not_to_answer") ? answer.value : null;
  const preferences = q.preferred_challenges.value;

  return eligible.map(({ challengeId, minutes, habit, reason }) => {
    const preferred = preferences?.some(id => id === challengeId);
    const maintainingZeroWaste = challengeId === "zero-food-waste" &&
      q.food_waste_incidents_30_days.value === 0;
    const novel = habits !== null && !habits.includes(habit) && !maintainingZeroWaste;
    const score = (preferred ? 2 : 0) + (novel ? 1 : 0);
    return { challengeId, minutes, score, reason, source: "rules" as const };
  }).sort((a, b) => b.score - a.score || a.minutes - b.minutes ||
    (a.challengeId < b.challengeId ? -1 : a.challengeId > b.challengeId ? 1 : 0))
    .slice(0, limit)
    .map(({ minutes: _minutes, ...result }) => result);
}
