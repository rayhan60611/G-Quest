import { createQuestionnaire } from "../../lib/questionnaireV2.ts";
import { buildRuleBasedRecommendationInputs } from "../../lib/questionnaireAdapters.ts";
import { eligibleToday, recommendationsForToday } from "../../lib/recommendations.ts";
import { rankLifestyleChallenges } from "../../src/services/recommender/lifestyleRules.ts";

export const day = "2026-12-27";
const answered = value => ({ state: "answered", value });
const questionnaire = createQuestionnaire();
export const inputs = buildRuleBasedRecommendationInputs({
  ...questionnaire,
  answers: {
    ...questionnaire.answers,
    available_minutes_day: answered(25),
    car_km_week: answered(40),
    active_travel_feasibility: answered("no"),
    public_transport_feasibility: answered("yes"),
    plant_based_capacity_week: answered(4),
    food_waste_incidents_30_days: answered(2),
    electricity_control: answered("partial_control"),
    device_maintenance_ability: answered("with_assistance"),
    existing_habits: answered(["plant_based_meals"]),
    preferred_challenges: answered(["plant-based-meal"]),
  },
});
export const progress = {
  "public-transport-day": { challengeId: "public-transport-day", participationDate: day, status: "Completed" },
};
export const eligible = eligibleToday(inputs, progress, day);
export const priorities = rankLifestyleChallenges(eligible, inputs, eligible.length);
export const rules = recommendationsForToday(inputs, progress, day);
export const offer = rules[0].round;
export const order = deck => deck.map(row => row.challenge.title).join(" > ");


// Notes explain the fixed fixture. Only the engine determines eligibility.
export const notes = {
  "car-free-commute": "Walking/cycling replacement is infeasible",
  "public-transport-day": "Already completed today",
  "device-longevity": "Assistance needed; independent care is required",
};
