import { PREFERRED_FOCUS_OPTIONS, TIME_BUDGET_OPTIONS } from "./lifestyleQuestionnaire";
import { createQuestionnaire, untouched, type LifestyleQuestionnaireV2 } from "./questionnaireV2";
import {
  isRecord, isVisible, validateAnswer, validateQuestionnaire,
  type NumericField, type ValidationIssue,
} from "./questionnaireValidation";

const legacyFields = [
  "car_km_week", "bus_km_week", "train_km_week", "electricity_kwh_month",
  "household_size", "beef_meals_week", "chicken_meals_week", "vegetarian_meals_week",
  "clothing_items_month", "electronics_items_year",
] as const satisfies readonly NumericField[];

function validRetiredAnswer(field: string, answer: unknown): boolean {
  if (!isRecord(answer)) return false;
  const { state, value } = answer;
  if (state === "unknown" || state === "skipped") return value === null;
  if (state !== "answered") return false;
  if (field === "car_occupants_avg") {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
  }
  const options = field === "preferred_focus" ? PREFERRED_FOCUS_OPTIONS : TIME_BUDGET_OPTIONS;
  return options.some(option => option === value);
}

// Convert only the unversioned Q1–Q13 object. Never persist or modify the original.
export function convertLegacyQuestionnaire(input: unknown) {
  const initial = createQuestionnaire();
  const answers = { ...initial.answers };
  const issues: ValidationIssue[] = [];
  if (!isRecord(input) || "schemaVersion" in input) {
    issues.push({ code: "legacy", severity: "error", message: "Expected unversioned Q1–Q13 answers." });
    return { questionnaire: initial, issues };
  }
  for (const field of legacyFields) {
    const answer = input[field];
    const error = validateAnswer(field, answer);
    if (error) {
      issues.push(error);
    } else if (isRecord(answer)) {
      const { state, value } = answer;
      if (state === "answered" && typeof value === "number") {
        answers[field] = { state, value };
      } else if (state === "unknown" || state === "skipped") {
        answers[field] = { state, value: null };
      } else {
        issues.push({ field, code: "legacy", severity: "error", message: "Invalid legacy state." });
      }
    }
  }
  for (const field of ["car_occupants_avg", "preferred_focus", "time_budget_band"]) {
    if (!validRetiredAnswer(field, input[field])) {
      issues.push({ field, code: "legacy", severity: "error", message: "Invalid retired answer." });
    }
  }
  const questionnaire = { ...initial, answers };
  if (!isVisible("household_size", questionnaire) && answers.household_size.state === "answered") {
    answers.household_size = untouched;
    issues.push({ field: "household_size", questionId: "E2", code: "hidden", severity: "warning",
      message: "Ignored household size without positive electricity usage." });
  }
  return { questionnaire, issues };
}

// Validate before export even when a caller obtained a typed object from storage.
// Call validateQuestionnaire first for all field messages and review warnings.
function validatedAnswers(source: LifestyleQuestionnaireV2) {
  const error = validateQuestionnaire(source).find(i => i.severity === "error" && i.code !== "hidden");
  if (error) throw new RangeError(error.message);
  if (!isVisible("household_size", source) && source.answers.household_size.state === "answered") {
    return { ...source.answers, household_size: untouched };
  }
  return source.answers;
}

// Personal km/week, total household kWh/month and persons. No unit conversions.
export function buildCarbonEstimatorInputs(source: LifestyleQuestionnaireV2) {
  const answers = validatedAnswers(source);
  return {
    car_km_week: answers.car_km_week,
    bus_km_week: answers.bus_km_week,
    train_km_week: answers.train_km_week,
    electricity_kwh_month: answers.electricity_kwh_month,
    household_size: answers.household_size,
  };
}

export type CarbonEstimatorInputs = ReturnType<typeof buildCarbonEstimatorInputs>;

export function buildRuleBasedRecommendationInputs(source: LifestyleQuestionnaireV2) {
  const answers = validatedAnswers(source);
  return {
    available_minutes_day: answers.available_minutes_day,
    existing_habits: answers.existing_habits,
    car_km_week: answers.car_km_week,
    public_transport_feasibility: answers.public_transport_feasibility,
    active_travel_feasibility: answers.active_travel_feasibility,
    bicycle_access: answers.bicycle_access,
    electricity_control: answers.electricity_control,
    plant_based_capacity_week: answers.plant_based_capacity_week,
    food_waste_incidents_30_days: answers.food_waste_incidents_30_days,
    device_maintenance_ability: answers.device_maintenance_ability,
    preferred_challenges: answers.preferred_challenges,
  };
}

export type RuleBasedRecommendationInputs = ReturnType<typeof buildRuleBasedRecommendationInputs>;
