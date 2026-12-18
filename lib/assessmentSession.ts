import { retainedConfirmations } from "./carbonContext";
import type { LifestyleQuestionnaire } from "./lifestyleQuestionnaire";
import { convertLegacyQuestionnaire } from "./questionnaireAdapters";
import {
  createQuestionnaire, questions, untouched, type Field, type FieldsOfType,
  type LifestyleQuestionnaireV2,
} from "./questionnaireV2";
import {
  isField, isVisible, parseNumericInput, toggleSelection, updateAnswer,
  validateQuestionnaire, type NumericField,
} from "./questionnaireValidation";

export const sections = [
  ["personalization", "About Your Lifestyle", "Tell us about your routine and the time you have for a new habit."],
  ["transport", "Transportation", "Think about a typical week and the journeys you could change."],
  ["electricity", "Household Electricity", "Consider the energy you share and what you can control."],
  ["food", "Food and Food Waste", "Think about what could realistically fit your routine."],
  ["consumption", "Consumption and Device Habits", "Tell us how you care for your devices and what you buy."],
  ["preferences", "Choose Your Challenges", "Choose up to three ideas. Your choices show interest and don’t commit you to a challenge."],
] as const;

export const reviewPage = sections.length + 1;
export const confirmationPage = reviewPage + 1;
export const fields = Object.keys(questions).filter(isField);
export const pageOf = (field: Field) =>
  sections.findIndex(([step]) => step === questions[field].step) + 1;
export const optionalGroup = (field: Field) =>
  "moreDetails" in questions[field] || field === "bus_km_week" || field === "train_km_week";

export const labels: Record<Field, string> = {
  available_minutes_day: "Available time", existing_habits: "Current habits",
  car_km_week: "Car travel", bus_km_week: "Bus travel", train_km_week: "Train travel",
  public_transport_feasibility: "Replacing a car journey with public transport",
  active_travel_feasibility: "Walking or cycling for short journeys",
  bicycle_access: "Bicycle access", electricity_kwh_month: "Household electricity",
  household_size: "Household size", electricity_control: "Control over energy use",
  plant_based_capacity_week: "Possible plant-based main meals",
  food_waste_incidents_30_days: "Edible food discarded",
  beef_meals_week: "Beef meals", chicken_meals_week: "Chicken meals",
  vegetarian_meals_week: "Vegetarian meals", device_maintenance_ability: "Device maintenance",
  clothing_items_month: "New clothing", electronics_items_year: "New devices",
  preferred_challenges: "Challenges for next week",
};

export function unit(field: Field) {
  const def = questions[field];
  if (field === "household_size") return "people";
  if (field === "food_waste_incidents_30_days") return "times in the last 30 days";
  return "unit" in def ? def.unit : "";
}

export function displayAnswer(q: LifestyleQuestionnaireV2, field: Field) {
  if (!isVisible(field, q)) return "Not applicable";
  const answer = q.answers[field];
  if (answer.state === "unknown") return "I don’t know";
  if (answer.state === "skipped") return "Skipped";
  if (answer.state === "untouched") return "Not answered";
  const def = questions[field];
  if ("options" in def) {
    const ids: readonly string[] = typeof answer.value === "string" ? [answer.value] :
      typeof answer.value === "number" ? [] : answer.value;
    return Object.entries(def.options).filter(([id]) =>
      ids.includes(id)).map(([, label]) => label).join("\n");
  }
  let suffix = unit(field);
  if (answer.value === 1) {
    if (field === "household_size") suffix = "person";
    else if (field === "food_waste_incidents_30_days") suffix = "time in the last 30 days";
    else suffix = suffix.replace(/^(minute|meal|item)s\//, "$1/");
  }
  return String(answer.value) + " " + suffix;
}

export type Session = {
  q: LifestyleQuestionnaireV2;
  raw: Partial<Record<NumericField, string>>;
  page: number;
  visited: number;
  mode: { kind: "initial" } | {
    kind: "section";
    review: Session;
    hiddenSize?: { answer: LifestyleQuestionnaireV2["answers"]["household_size"]; text?: string };
  };
  dirty: boolean;
  expanded: Record<number, boolean>;
  imported: boolean;
  importIssues: boolean;
  limit?: string;
};

export function startSession(legacy?: LifestyleQuestionnaire | null): Session {
  const converted = legacy ? convertLegacyQuestionnaire(legacy) : null;
  return {
    q: converted?.questionnaire ?? createQuestionnaire(), raw: {}, page: 0,
    visited: 0, mode: { kind: "initial" }, dirty: false, expanded: {},
    imported: !!converted, importIssues: !!converted?.issues.length, limit: undefined,
  };
}

export function numericField(field: Field): field is NumericField {
  return "unit" in questions[field];
}

export function rawText(s: Session, field: NumericField) {
  return s.raw[field] ?? String(s.q.answers[field].value ?? "");
}

function changed(s: Session, q: LifestyleQuestionnaireV2, field: Field, text?: string): Session {
  const raw = { ...s.raw };
  if (numericField(field)) {
    if (text === undefined) delete raw[field];
    else raw[field] = text;
  }
  let mode = s.mode;
  if (mode.kind === "section") {
    const original = mode.review.q;
    // A mobile keyboard may briefly clear E1 while replacing the number.
    if (field === "electricity_kwh_month") {
      const visible = isVisible("household_size", q);
      if (!visible && isVisible("household_size", s.q)) {
        mode = { ...mode, hiddenSize: { answer: s.q.answers.household_size, text: raw.household_size } };
      } else if (visible && mode.hiddenSize) {
        q = updateAnswer(q, "household_size", mode.hiddenSize.answer).questionnaire;
        raw.household_size = mode.hiddenSize.text;
        mode = { ...mode, hiddenSize: undefined };
      }
    }
    if (original.carbonContext) {
      q = { ...q, carbonContext: retainedConfirmations(original, q) };
    }
  }
  if (!isVisible("household_size", q)) delete raw.household_size;
  return { ...s, mode, q, raw, dirty: true, limit: undefined };
}

export function typeNumber(s: Session, field: NumericField, text: string) {
  const result = parseNumericInput(field, text);
  const answer = "error" in result ? untouched : { state: "answered" as const, value: result.value };
  return changed(s, updateAnswer(s.q, field, answer).questionnaire, field, text);
}

export function omit(s: Session, field: Field, state: "unknown" | "skipped") {
  return changed(s, updateAnswer(s.q, field, { state, value: null }).questionnaire, field);
}

function optionOf<T extends object>(options: T, id: string): id is keyof T & string {
  return Object.prototype.hasOwnProperty.call(options, id);
}

export function choose(s: Session, field: FieldsOfType<"multiple" | "single">, id: string): Session {
  const def = questions[field];
  if (def.type === "single" && optionOf(def.options, id)) {
    return changed(s, updateAnswer(s.q, field, { state: "answered", value: id }).questionnaire, field);
  }
  if (field === "existing_habits" && optionOf(questions.existing_habits.options, id)) {
    return changed(s, toggleSelection(s.q, field, id).questionnaire, field);
  }
  if (field === "preferred_challenges" && optionOf(questions.preferred_challenges.options, id)) {
    const result = toggleSelection(s.q, field, id);
    if (result.issues.some(i => i.code === "limit")) return { ...s, limit: id };
    return changed(s, result.questionnaire, field);
  }
  return s;
}

export function issuesFor(s: Session) {
  const issues = validateQuestionnaire(s.q);
  for (const field of fields) {
    if (!numericField(field) || !isVisible(field, s.q)) continue;
    const raw = s.raw[field];
    if (raw === undefined || raw === "") continue;
    const result = parseNumericInput(field, raw);
    if ("error" in result) issues.push(result.error);
  }
  return issues;
}

export function toggleDetails(s: Session): Session {
  return { ...s, expanded: { ...s.expanded, [s.page]: !s.expanded[s.page] } };
}

export function edit(s: Session, page: number): Session {
  if (s.page !== reviewPage || !sections[page - 1]) return s;
  return { ...s, page, mode: { kind: "section", review: s }, limit: undefined };
}

export function back(s: Session): Session {
  if (s.mode.kind === "section") return s.mode.review;
  return { ...s, page: Math.max(0, s.page - 1), limit: undefined };
}

export type Transition = {
  session: Session;
  prompt?: "skip" | "empty";
  target?: Field;
  submission?: LifestyleQuestionnaireV2;
};

export function advance(s: Session, consent?: "skip" | "empty"): Transition {
  if (s.page === confirmationPage) return { session: back(s) };
  const reviewing = s.page === reviewPage;
  const scope = fields.filter(f => (reviewing || pageOf(f) === s.page) && isVisible(f, s.q));
  const issues = issuesFor(s);
  const target = scope.find(f => issues.some(i => i.field === f && i.severity === "error"));
  if (target) {
    let next = reviewing ? edit(s, pageOf(target)) : s;
    if (optionalGroup(target) && !next.expanded[next.page]) next = toggleDetails(next);
    return { session: next, target };
  }
  if (reviewing && s.visited < sections.length) {
    return { session: { ...s, page: s.visited + 1, visited: s.visited + 1 } };
  }
  // Initial pages already offered explicit skipping. A saved V2 record may
  // contain untouched core answers. Review must never convert or reopen them.
  if (!reviewing) {
    const mode = s.mode;
    const missing = scope.filter(f => questions[f].priority === "core" &&
      s.q.answers[f].state === "untouched" &&
      (mode.kind === "initial" || mode.review.q.answers[f].state !== "untouched"));
    if (missing.length && consent !== "skip") return { session: s, prompt: "skip" };
    const next = missing.reduce((draft, f) => omit(draft, f, "skipped"), s);
    if (mode.kind === "section") {
      return { session: { ...next, mode: mode.review.mode, page: reviewPage, limit: undefined } };
    }
    const page = next.page + 1;
    return { session: { ...next, page, limit: undefined,
      visited: Math.max(s.visited, Math.min(page, sections.length)) } };
  }
  const usable = fields.some(f => {
    const a = s.q.answers[f];
    return a.state === "answered" && a.value !== "prefer_not_to_answer" &&
      !(Array.isArray(a.value) && ["prefer_not_to_answer", "undecided"].includes(a.value[0]));
  });
  if (!usable && consent !== "empty") return { session: s, prompt: "empty" };
  return { session: { ...s, page: confirmationPage }, submission: s.q };
}
