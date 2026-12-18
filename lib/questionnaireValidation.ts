import { relevantConfirmations, retainedConfirmations } from "./carbonContext";
import {
  questions, untouched, type DraftAnswer, type Field, type FieldsOfType,
  type LifestyleQuestionnaireV2, type QuestionId,
} from "./questionnaireV2";

export type NumericField = FieldsOfType<"decimal" | "integer">;
type MultipleField = FieldsOfType<"multiple">;

export interface ValidationIssue {
  field?: string;
  questionId?: QuestionId;
  code: string;
  message: string;
  severity: "error" | "warning";
}

function issue(field: Field, code: string, message: string,
  severity: ValidationIssue["severity"] = "error"): ValidationIssue {
  return { field, questionId: questions[field].id, code, message, severity };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOption(options: object, value: unknown): value is string {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(options, value);
}

function numericIssue(field: Field, value: unknown): ValidationIssue | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return issue(field, "number", "Enter a finite number of zero or more.");
  }
  const definition = questions[field];
  if (definition.type === "integer" && !Number.isSafeInteger(value)) {
    return issue(field, "integer", "Enter a whole number within the safe integer range.");
  }
  if (field === "household_size" && value < 1) {
    return issue(field, "minimum", "Enter at least one person.");
  }
  if (definition.id === "G1" && value > definition.max) {
    return issue(field, "maximum", "A day has at most 1440 minutes.");
  }
}

// Raw UI input only. Stored answers must already contain numbers.
export function parseNumericInput(field: NumericField, input: unknown):
  { value: number } | { error: ValidationIssue } {
  let value = input;
  if (typeof input === "string") {
    const raw = input.trim();
    if (!/^\d+(?:[.,]\d+)?$/.test(raw)) {
      return { error: issue(field, "format", "Enter digits with at most one decimal separator.") };
    }
    if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(raw)) {
      return { error: issue(field, "ambiguous", "Avoid thousands separators. For three decimal places, append a zero.") };
    }
    if (questions[field].type === "integer" && /[.,]/.test(raw)) {
      return { error: issue(field, "integer", "Enter whole digits only.") };
    }
    const decimal = raw.replace(",", ".");
    const parsed = Number(decimal);
    // Compare significant digits without imposing a fixed decimal-place limit.
    const digits = decimal.replace(".", "").replace(/^0+|0+$/g, "");
    const represented = parsed.toExponential().split("e")[0].replace(".", "").replace(/^0$/, "");
    if (digits !== represented) {
      return { error: issue(field, "precision", "Enter a number that can be stored without losing digits.") };
    }
    value = parsed;
  }
  if (typeof value !== "number") {
    return { error: issue(field, "number", "Enter a number.") };
  }
  const error = numericIssue(field, value);
  return error ? { error } : { value };
}

export function validateAnswer(field: Field, answer: unknown): ValidationIssue | undefined {
  if (!isRecord(answer) || Object.keys(answer).length !== 2 ||
      !hasOption(answer, "state") || !hasOption(answer, "value")) {
    return issue(field, "shape", "Expected an answer with a state and value.");
  }
  const { state, value } = answer;
  if (state !== "answered") {
    if (value === null && (state === "unknown" || state === "skipped" || state === "untouched")) {
      return;
    }
    return issue(field, "state", "Use a known missing-answer state with a null value.");
  }
  const def = questions[field];
  if (def.type === "single") {
    if (!hasOption(def.options, value)) return issue(field, "option", "Choose a listed option.");
    return;
  }
  if (def.type !== "multiple") return numericIssue(field, value);
  if (!Array.isArray(value) || !value.length) {
    return issue(field, "selection", "Select an option or leave the answer open.");
  }
  for (const id of value) {
    if (!hasOption(def.options, id)) return issue(field, "option", "Choose only listed options.");
  }
  if (new Set(value).size !== value.length) {
    return issue(field, "duplicate", "Each option can only be selected once.");
  }
  if (value.length > 1 && def.exclusive.some(id => value.includes(id))) {
    return issue(field, "exclusive", "Select this option by itself.");
  }
  if ("max" in def && value.length > def.max) {
    return issue(field, "limit", "Select up to three challenges.");
  }
}

export function isVisible(field: Field, questionnaire: LifestyleQuestionnaireV2): boolean {
  const power = questionnaire.answers.electricity_kwh_month;
  return questions[field].priority !== "conditional" ||
    (power.state === "answered" && power.value > 0);
}

export function validateQuestionnaire(input: unknown): ValidationIssue[] {
  if (!isRecord(input) || input.schemaVersion !== 2 || !isRecord(input.answers)) {
    return [{ code: "schema", severity: "error", message: "Expected a version 2 questionnaire." }];
  }
  const answers = input.answers;
  const issues: ValidationIssue[] = [];
  for (const field in questions) {
    if (!isField(field)) continue;
    const error = validateAnswer(field, answers[field]);
    if (error) issues.push(error);
  }
  for (const field of Object.keys(answers)) {
    if (!isField(field)) issues.push({ field, code: "field", severity: "error", message: "Unknown question." });
  }
  if (issues.length) return issues;

  if ("carbonContext" in input) {
    const flags = input.carbonContext;
    const allowed = relevantConfirmations(input as unknown as LifestyleQuestionnaireV2);
    if (!Array.isArray(flags) || new Set(flags).size !== flags.length ||
        flags.some(flag => !allowed.includes(flag))) {
      return [{ code: "context", severity: "error", message: "Review carbon confirmations." }];
    }
  }
  const power = answers.electricity_kwh_month;
  const size = answers.household_size;
  if (isRecord(size) && size.state === "answered" &&
      !(isRecord(power) && typeof power.value === "number" && power.value > 0)) {
    issues.push(issue("household_size", "hidden", "Household size needs positive electricity usage."));
  }
  const car = answers.car_km_week;
  const transit = answers.public_transport_feasibility;
  const active = answers.active_travel_feasibility;
  if (isRecord(car) && typeof car.value === "number") {
    if (isRecord(transit) && ((car.value === 0 && transit.value === "yes") ||
        (car.value > 0 && transit.value === "not_applicable_no_car"))) {
      issues.push(issue("public_transport_feasibility", "travel", "Review car distance and regular car journeys for transit replacement.", "warning"));
    }
    if (car.value === 0 && isRecord(active) && active.value === "yes") {
      issues.push(issue("active_travel_feasibility", "travel", "You reported zero car travel but a replaceable short car journey.", "warning"));
    }
  }
  return issues;
}

export function isField(key: string): key is Field {
  return hasOption(questions, key);
}

export function updateAnswer<F extends Field>(
  current: LifestyleQuestionnaireV2, field: F, answer: DraftAnswer<NoInfer<F>>,
): { questionnaire: LifestyleQuestionnaireV2; issues: ValidationIssue[] } {
  return applyAnswer(current, field, answer);
}

function applyAnswer(current: LifestyleQuestionnaireV2, field: Field, answer: unknown) {
  const error = validateAnswer(field, answer);
  if (error) return { questionnaire: current, issues: [error] };
  const next = { ...current, answers: { ...current.answers, [field]: answer } };
  if (field === "electricity_kwh_month" && !isVisible("household_size", next)) {
    next.answers.household_size = untouched;
  }
  if (next.carbonContext) next.carbonContext = retainedConfirmations(current, next);
  const issues = validateQuestionnaire(next);
  return { questionnaire: issues.some(i => i.severity === "error") ? current : next, issues };
}

type Selection = {
  [F in MultipleField]: [field: F, id: keyof (typeof questions)[F]["options"]];
}[MultipleField];

export function toggleSelection(current: LifestyleQuestionnaireV2, ...[field, id]: Selection) {
  const old: readonly string[] = current.answers[field].value ?? [];
  const exclusive: readonly string[] = questions[field].exclusive;
  const value = old.includes(id) ? old.filter(item => item !== id)
    : exclusive.includes(id) ? [id] : [...old.filter(item => !exclusive.includes(item)), id];
  return applyAnswer(current, field, value.length ? { state: "answered", value } : untouched);
}
