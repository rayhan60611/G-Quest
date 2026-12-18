/// <reference types="jest" />
import { CHALLENGES } from "../lib/challenges";
import { createInitialLifestyleQuestionnaire } from "../lib/lifestyleQuestionnaire";
import { createQuestionnaire, questions, untouched } from "../lib/questionnaireV2";
import {
  isField, isVisible, parseNumericInput, toggleSelection, updateAnswer, validateAnswer, validateQuestionnaire,
} from "../lib/questionnaireValidation";
import {
  buildCarbonEstimatorInputs, buildRuleBasedRecommendationInputs, convertLegacyQuestionnaire,
} from "../lib/questionnaireAdapters";

const draft = createQuestionnaire();
const unknownAnswer = { state: "unknown", value: null } as const;
const skipped = { state: "skipped", value: null } as const;
function answered<const T>(value: T) {
  return { state: "answered" as const, value };
}
const preferences = ["car-free-commute", "public-transport-day", "plant-based-meal"] as const;

describe("V2 dictionary", () => {
  test("exact ordered prompt IDs, priorities and unique fields", () => {
    const defs = Object.values(questions);
    expect(defs.map(q => q.id).join(" ")).toBe("G1 G2 T1 T2 T3 T4 T5 T6 E1 E2 E3 F1 F2 F3 F4 F5 C1 C2 C3 G3");
    expect(defs.filter(q => q.priority === "core").map(q => q.id).join(" "))
      .toBe("G1 G2 T1 T4 T5 T6 E3 F1 F2 C1");
    expect(defs.filter(q => q.priority !== "core")).toHaveLength(10);
    expect(new Set(Object.keys(questions)).size).toBe(20);
    expect(defs.filter(q => "moreDetails" in q).map(q => q.id)).toEqual(["F3","F4","F5","C2","C3"]);
    expect(questions.public_transport_feasibility.question).toContain("regular car journeys");
    expect(questions.active_travel_feasibility.question).toContain("walking or cycling");
  });

  test("units and stable options", () => {
    expect(Object.values(questions).flatMap(q => "unit" in q ? [q.unit] : [])).toEqual([
      "minutes/day", "km/week", "km/week", "km/week", "kWh/month", "persons",
      "meals/week", "incidents/30 days", "meals/week", "meals/week", "meals/week",
      "items/month", "items/year",
    ]);
    for (const q of Object.values(questions)) {
      if ("options" in q) {
        for (const id of Object.keys(q.options)) expect(id).toMatch(/^[a-z_-]+$/);
      }
    }
    const ids = Object.keys(questions.preferred_challenges.options).filter(id => !["none","undecided"].includes(id));
    expect(ids).toHaveLength(6);
    expect(CHALLENGES.filter(c => ids.includes(c.id)).map(c => c.title))
      .toEqual(Object.values(questions.preferred_challenges.options).slice(0, 6));
  });

  test("draft is complete, untouched and versioned", () => {
    expect(draft.schemaVersion).toBe(2);
    expect(Object.keys(draft.answers)).toEqual(Object.keys(questions));
    expect(Object.values(draft.answers).every(a => a.state === "untouched")).toBe(true);
    expect(validateQuestionnaire(draft)).toEqual([]);
    expect(validateQuestionnaire({ schemaVersion: 3, answers: {} })[0].code).toBe("schema");
    expect(validateQuestionnaire({ schemaVersion: 2, answers: {} })).toHaveLength(20);
  });
});

describe("input boundaries", () => {
  test.each([0, 12.5, "12,5", "12.5", "0.125", " 12.50 ", 50000])("valid car km %p", raw => {
    expect(parseNumericInput("car_km_week", raw)).toEqual({ value: Number(String(raw).replace(",", ".")) });
  });
  test.each([-1, "-2", "x", NaN, Infinity, "", "  ", false, {}, null, "2,5.1", "1.1.1", "2,", "1,000", "1.234", "1 000", "1e2"])
    ("reject malformed or ambiguous car km %p", raw => {
      expect(parseNumericInput("car_km_week", raw)).toHaveProperty("error.severity", "error");
    });
  test("integer boundaries", () => {
    for (const value of [0, 1440]) expect(parseNumericInput("available_minutes_day", value)).toEqual({ value });
    for (const value of [1441, 0.5, "1,2", -1]) {
      expect(parseNumericInput("available_minutes_day", value)).toHaveProperty("error");
    }
    expect(parseNumericInput("household_size", 1)).toEqual({ value: 1 });
    for (const value of [0, -1, 1.1]) expect(parseNumericInput("household_size", value)).toHaveProperty("error");
    expect(parseNumericInput("beef_meals_week", 1.5)).toHaveProperty("error");
    expect(parseNumericInput("food_waste_incidents_30_days", -1)).toHaveProperty("error");
    expect(parseNumericInput("plant_based_capacity_week", 0)).toEqual({ value: 0 });
  });
  test("stored state/value pairs are strict", () => {
    for (const answer of [answered(0), unknownAnswer, skipped, untouched]) {
      expect(validateAnswer("car_km_week", answer)).toBeUndefined();
    }
    for (const answer of [answered(null), answered("12"), { ...unknownAnswer, value: 0 },
      { ...skipped, value: [] }, { state: "maybe", value: null }, null]) {
      expect(validateAnswer("car_km_week", answer)).toMatchObject({ questionId: "T1", severity: "error" });
    }
  });
  test("single options are field-specific IDs only", () => {
    for (const [field, def] of Object.entries(questions)) {
      if (def.type !== "single" || !isField(field)) continue;
      for (const [id,label] of Object.entries(def.options)) {
        expect(validateAnswer(field, answered(id))).toBeUndefined();
        expect(validateAnswer(field, answered(label))?.code).toBe("option");
      }
    }
    for (const id of ["yes_for_some", "toString", true, "not_applicable_no_short_car_journeys"]) {
      expect(validateAnswer("public_transport_feasibility", answered(id))?.code).toBe("option");
    }
  });
});

test("decimal precision and invalid updates cannot silently alter data", () => {
  expect(parseNumericInput("bus_km_week", "0,00000120")).toEqual({ value: 0.0000012 });
  expect(parseNumericInput("bus_km_week", "9007199254740993")).toHaveProperty("error.code", "precision");
  expect(parseNumericInput("train_km_week", "12,3450")).toEqual({ value: 12.345 });
  expect(updateAnswer(draft, "available_minutes_day", answered(1441)).questionnaire).toBe(draft);
  expect(validateAnswer("car_km_week", { ...answered(0), extra: true })?.code).toBe("shape");
});

describe("checkboxes", () => {
  test("valid habits and three preferences", () => {
    expect(validateAnswer("existing_habits", answered(["walking_cycling","energy_saving"]))).toBeUndefined();
    expect(validateAnswer("preferred_challenges", answered(preferences))).toBeUndefined();
  });
  test("reject combinations including both exclusive choices", () => {
    for (const value of [["none","walking_cycling"],["prefer_not_to_answer","energy_saving"],
      ["none","prefer_not_to_answer"],["energy_saving","energy_saving"],["fake"],[], "none", 1]) {
      expect(validateAnswer("existing_habits", answered(value))).toBeDefined();
    }
    for (const value of [[...preferences,"energy-saver"],[preferences[0],preferences[0]],
      ["none",preferences[0]],["undecided",preferences[0]],["none","undecided"],["fake"],["reusable-kit"],[],null]) {
      expect(validateAnswer("preferred_challenges", answered(value))).toBeDefined();
    }
  });
  test("toggle clears exclusive choices and rejects a fourth without changing the draft", () => {
    const first = toggleSelection(draft, "existing_habits", "none").questionnaire;
    const second = toggleSelection(first, "existing_habits", "energy_saving").questionnaire;
    expect(second.answers.existing_habits).toEqual(answered(["energy_saving"]));
    expect(toggleSelection(second,"existing_habits","energy_saving").questionnaire.answers.existing_habits).toEqual(untouched);
    const full = updateAnswer(draft,"preferred_challenges",answered(preferences)).questionnaire;
    const result = toggleSelection(full,"preferred_challenges","energy-saver");
    expect(result.issues[0].code).toBe("limit");
    expect(result.questionnaire).toBe(full);
    expect(toggleSelection(full,"preferred_challenges","undecided").questionnaire.answers.preferred_challenges)
      .toEqual(answered(["undecided"]));
  });
});

const powered = updateAnswer(draft,"electricity_kwh_month",answered(180)).questionnaire;
const household = updateAnswer(powered,"household_size",answered(3)).questionnaire;

test.each([answered(0), unknownAnswer, skipped, untouched])("clear hidden E2 when power becomes %p", power => {
  expect(isVisible("household_size", household)).toBe(true);
  const next = updateAnswer(household, "electricity_kwh_month", power).questionnaire;
  expect(isVisible("household_size", next)).toBe(false);
  expect(next.answers.household_size).toEqual(untouched);
  expect(household.answers.household_size.value).toBe(3);
  const stale = { ...next, answers: { ...next.answers, household_size: answered(3) } };
  expect(validateQuestionnaire(stale)[0].code).toBe("hidden");
  expect(buildCarbonEstimatorInputs(stale).household_size).toEqual(untouched);
});

test("travel contradictions warn without rewriting answers", () => {
  const transit = updateAnswer(draft, "public_transport_feasibility", answered("yes")).questionnaire;
  const active = updateAnswer(transit, "active_travel_feasibility", answered("yes")).questionnaire;
  const noBike = updateAnswer(active, "bicycle_access", answered("unable_to_cycle"));
  expect(noBike.issues).toEqual([]);
  expect(buildRuleBasedRecommendationInputs(noBike.questionnaire).active_travel_feasibility.value).toBe("yes");
  const zero = updateAnswer(active,"car_km_week",answered(0));
  expect(zero.issues.map(i => [i.questionId,i.severity])).toEqual([["T4","warning"],["T5","warning"]]);
  expect(zero.questionnaire.answers.car_km_week.value).toBe(0);
  const car = updateAnswer(active,"car_km_week",answered(10)).questionnaire;
  expect(updateAnswer(car,"public_transport_feasibility",answered("not_applicable_no_car")).issues[0].code).toBe("travel");
});

const legacy = {
  ...createInitialLifestyleQuestionnaire(), car_km_week: answered(0), bus_km_week: unknownAnswer,
  train_km_week: skipped, car_occupants_avg: answered(2), electricity_kwh_month: answered(180),
  household_size: answered(3), beef_meals_week: answered(2), chicken_meals_week: answered(3),
  vegetarian_meals_week: answered(4), clothing_items_month: answered(5), electronics_items_year: answered(6),
  preferred_focus: answered("Transport"), time_budget_band: answered("1-2 hours"),
};

test("transfer ten legacy fields and leave new answers untouched", () => {
  const before = JSON.stringify(legacy);
  const { questionnaire, issues } = convertLegacyQuestionnaire(legacy);
  expect(issues).toEqual([]);
  const { car_occupants_avg, preferred_focus, time_budget_band, ...compatible } = legacy;
  expect(questionnaire.answers).toEqual({ ...draft.answers, ...compatible });
  expect(JSON.stringify(legacy)).toBe(before);
  expect(validateQuestionnaire(questionnaire)).toEqual([]);
});

test("legacy defects reported and isolated", () => {
  const result = convertLegacyQuestionnaire({ ...legacy, car_km_week: answered(-1),
    time_budget_band: answered("nonsense"), electricity_kwh_month: unknownAnswer, beef_meals_week: untouched });
  expect(result.issues.map(i => i.field)).toEqual(expect.arrayContaining([
    "car_km_week","time_budget_band","household_size","beef_meals_week",
  ]));
  expect(result.questionnaire.answers.car_km_week).toEqual(untouched);
  expect(result.questionnaire.answers.household_size).toEqual(untouched);
  for (const value of [null, draft, "{}", {}]) expect(convertLegacyQuestionnaire(value).issues.length).toBeGreaterThan(0);
});

test("carbon export is exact, missing-safe, validated and pure", () => {
  const before = JSON.stringify(powered);
  expect(buildCarbonEstimatorInputs(powered)).toEqual({
    car_km_week: untouched, bus_km_week: untouched, train_km_week: untouched,
    electricity_kwh_month: answered(180), household_size: untouched,
  });
  expect(JSON.stringify(powered)).toBe(before);
  const migrated = convertLegacyQuestionnaire(legacy).questionnaire;
  expect(buildCarbonEstimatorInputs(migrated)).toEqual({
    car_km_week: answered(0), bus_km_week: unknownAnswer, train_km_week: skipped,
    electricity_kwh_month: answered(180), household_size: answered(3),
  });
  expect(() => buildCarbonEstimatorInputs({ ...draft, answers: { ...draft.answers, bus_km_week: answered(NaN) } })).toThrow();
});

test("rules preserve constraints, nondisclosure and distinct preferences without inferences", () => {
  for (const pref of [answered(["none"]), answered(["undecided"]), answered(preferences)] as const) {
    const source = { ...household, answers: { ...household.answers, preferred_challenges: pref,
      existing_habits: answered(["prefer_not_to_answer"]), car_km_week: answered(0),
      public_transport_feasibility: answered("no"), active_travel_feasibility: unknownAnswer,
      bicycle_access: skipped, vegetarian_meals_week: answered(5), food_waste_incidents_30_days: answered(0),
      device_maintenance_ability: answered("with_assistance") } };
    const before = JSON.stringify(source);
    expect(buildRuleBasedRecommendationInputs(source)).toEqual({
      available_minutes_day: untouched, existing_habits: answered(["prefer_not_to_answer"]),
      car_km_week: answered(0), public_transport_feasibility: answered("no"),
      active_travel_feasibility: unknownAnswer, bicycle_access: skipped, electricity_control: untouched,
      plant_based_capacity_week: untouched, food_waste_incidents_30_days: answered(0),
      device_maintenance_ability: answered("with_assistance"), preferred_challenges: pref,
    });
    expect(JSON.stringify(source)).toBe(before);
  }
});
