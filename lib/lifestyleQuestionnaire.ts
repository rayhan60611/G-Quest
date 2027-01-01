import {
  CAR_KG_CO2E_PER_KM,
  ELECTRICITY_KG_CO2E_PER_KWH,
} from "./carbonCalculator";

export type TriStateStatus = "answered" | "unknown" | "skipped";

export type TriStateValue<T extends number | string = number | string> = {
  state: TriStateStatus;
  value: T | null;
};

export type PreferredFocus =
  | "Transport"
  | "Home energy"
  | "Food"
  | "Shopping"
  | "No preference";

export type TimeBudgetBand =
  | "Under 30 min"
  | "30-60 min"
  | "1-2 hours"
  | "Over 2 hours"
  | "Not sure";

export type LifestyleQuestionnaire = {
  car_km_week: TriStateValue<number>;
  bus_km_week: TriStateValue<number>;
  train_km_week: TriStateValue<number>;
  car_occupants_avg: TriStateValue<number>;
  electricity_kwh_month: TriStateValue<number>;
  household_size: TriStateValue<number>;
  beef_meals_week: TriStateValue<number>;
  chicken_meals_week: TriStateValue<number>;
  vegetarian_meals_week: TriStateValue<number>;
  clothing_items_month: TriStateValue<number>;
  electronics_items_year: TriStateValue<number>;
  preferred_focus: TriStateValue<PreferredFocus>;
  time_budget_band: TriStateValue<TimeBudgetBand>;
};

export type NumericQuestionnaireField =
  | "car_km_week"
  | "bus_km_week"
  | "train_km_week"
  | "car_occupants_avg"
  | "electricity_kwh_month"
  | "household_size"
  | "beef_meals_week"
  | "chicken_meals_week"
  | "vegetarian_meals_week"
  | "clothing_items_month"
  | "electronics_items_year";

export type QuestionnaireField = keyof LifestyleQuestionnaire;

export const PREFERRED_FOCUS_OPTIONS: PreferredFocus[] = [
  "Transport",
  "Home energy",
  "Food",
  "Shopping",
  "No preference",
];

export const TIME_BUDGET_OPTIONS: TimeBudgetBand[] = [
  "Under 30 min",
  "30-60 min",
  "1-2 hours",
  "Over 2 hours",
  "Not sure",
];

export const PARTIAL_COVERAGE_DISCLAIMER =
  "Food (Q7–Q9), Consumer Purchases (Q10–Q11), and Challenge Preferences (Q12–Q13) shape your personalized challenge recommendations only and are not converted into numerical CO₂e totals.";

export const INSUFFICIENT_ESTIMATE_MESSAGE =
  "Insufficient information for a carbon estimate";

/** @deprecated Legacy only; use weeklyCarbon() (lib/weeklyCarbon.ts). Prototype factor, not shown to users. */
export const BUS_KG_CO2E_PER_KM = 0.089;
/** @deprecated Legacy only; use weeklyCarbon() (lib/weeklyCarbon.ts). Prototype factor, not shown to users. */
export const TRAIN_KG_CO2E_PER_KM = 0.041;
const WEEKS_PER_MONTH = 4.33;

type NumericFieldRule = {
  integerOnly: boolean;
  min: number;
  outlierThreshold: number;
  unit: string;
};

export const NUMERIC_FIELD_RULES: Record<
  NumericQuestionnaireField,
  NumericFieldRule
> = {
  car_km_week: {
    integerOnly: false,
    min: 0,
    outlierThreshold: 2500,
    unit: "km/week",
  },
  bus_km_week: {
    integerOnly: false,
    min: 0,
    outlierThreshold: 1500,
    unit: "km/week",
  },
  train_km_week: {
    integerOnly: false,
    min: 0,
    outlierThreshold: 3000,
    unit: "km/week",
  },
  car_occupants_avg: {
    integerOnly: true,
    min: 1,
    outlierThreshold: 9,
    unit: "persons",
  },
  electricity_kwh_month: {
    integerOnly: false,
    min: 0,
    outlierThreshold: 3000,
    unit: "kWh/month",
  },
  household_size: {
    integerOnly: true,
    min: 1,
    outlierThreshold: 15,
    unit: "persons",
  },
  beef_meals_week: {
    integerOnly: true,
    min: 0,
    outlierThreshold: 35,
    unit: "meals/week",
  },
  chicken_meals_week: {
    integerOnly: true,
    min: 0,
    outlierThreshold: 35,
    unit: "meals/week",
  },
  vegetarian_meals_week: {
    integerOnly: true,
    min: 0,
    outlierThreshold: 35,
    unit: "meals/week",
  },
  clothing_items_month: {
    integerOnly: true,
    min: 0,
    outlierThreshold: 30,
    unit: "items/month",
  },
  electronics_items_year: {
    integerOnly: true,
    min: 0,
    outlierThreshold: 15,
    unit: "items/year",
  },
};

export function skippedField<T extends number | string>(): TriStateValue<T> {
  return { state: "skipped", value: null };
}

export function unknownField<T extends number | string>(): TriStateValue<T> {
  return { state: "unknown", value: null };
}

export function answeredField<T extends number | string>(
  value: T,
): TriStateValue<T> {
  return { state: "answered", value };
}

export function createInitialLifestyleQuestionnaire(): LifestyleQuestionnaire {
  return {
    car_km_week: skippedField<number>(),
    bus_km_week: skippedField<number>(),
    train_km_week: skippedField<number>(),
    car_occupants_avg: skippedField<number>(),
    electricity_kwh_month: skippedField<number>(),
    household_size: skippedField<number>(),
    beef_meals_week: skippedField<number>(),
    chicken_meals_week: skippedField<number>(),
    vegetarian_meals_week: skippedField<number>(),
    clothing_items_month: skippedField<number>(),
    electronics_items_year: skippedField<number>(),
    preferred_focus: skippedField<PreferredFocus>(),
    time_budget_band: skippedField<TimeBudgetBand>(),
  };
}

export function isCarOccupantsVisible(
  questionnaire: LifestyleQuestionnaire,
): boolean {
  return (
    questionnaire.car_km_week.state === "answered" &&
    typeof questionnaire.car_km_week.value === "number" &&
    questionnaire.car_km_week.value > 0
  );
}

export function isHouseholdSizeVisible(
  questionnaire: LifestyleQuestionnaire,
): boolean {
  return (
    questionnaire.electricity_kwh_month.state === "answered" &&
    typeof questionnaire.electricity_kwh_month.value === "number" &&
    questionnaire.electricity_kwh_month.value > 0
  );
}

export function updateQuestionnaireField<K extends QuestionnaireField>(
  questionnaire: LifestyleQuestionnaire,
  field: K,
  nextValue: LifestyleQuestionnaire[K],
): LifestyleQuestionnaire {
  const updated: LifestyleQuestionnaire = {
    ...questionnaire,
    [field]: nextValue,
  };

  if (field === "car_km_week" && !isCarOccupantsVisible(updated)) {
    updated.car_occupants_avg = skippedField<number>();
  }

  if (field === "electricity_kwh_month" && !isHouseholdSizeVisible(updated)) {
    updated.household_size = skippedField<number>();
  }

  return updated;
}

export type NumericValidationResult =
  | {
      valid: true;
      value: number;
      outlierWarning: string | null;
    }
  | {
      valid: false;
      error: string;
    };

export function validateNumericFieldInput(
  field: NumericQuestionnaireField,
  rawInput: string,
): NumericValidationResult {
  const rule = NUMERIC_FIELD_RULES[field];
  const trimmed = rawInput.trim();

  if (!trimmed) {
    return {
      valid: false,
      error: "Enter a number, or choose 'I do not know' or 'Skip'.",
    };
  }

  if (trimmed.startsWith("-")) {
    return {
      valid: false,
      error: "Negative values are not allowed. Enter 0 or higher.",
    };
  }

  if (!/^(?:\d+|\d*\.\d+)$/.test(trimmed)) {
    return {
      valid: false,
      error: "Enter a valid number (digits only).",
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      valid: false,
      error: "Enter a valid finite number.",
    };
  }

  if (rule.integerOnly && !Number.isInteger(parsed)) {
    return {
      valid: false,
      error: "Enter a whole number (decimals are not allowed for this field).",
    };
  }

  if (parsed < rule.min) {
    return {
      valid: false,
      error:
        rule.min === 1
          ? "Enter at least 1 person."
          : "Negative values are not allowed. Enter 0 or higher.",
    };
  }

  const outlierWarning =
    parsed > rule.outlierThreshold
      ? `This value (${parsed} ${rule.unit}) is unusually high—please double-check before continuing.`
      : null;

  return {
    valid: true,
    value: parsed,
    outlierWarning,
  };
}

export type QuestionnaireCarbonEstimate = {
  hasEstimate: boolean;
  message: string;
  transportKgCo2ePerWeek: number | null;
  electricityKgCo2ePerWeek: number | null;
  totalKgCo2ePerWeek: number | null;
  excludedReasons: string[];
  coverageDisclaimer: string;
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * @deprecated Legacy only; use weeklyCarbon() (lib/weeklyCarbon.ts). Kept for
 * the legacy profile branch of src/services/recommender/ruleEngine.ts; its
 * prototype factors differ from the German registry and must not feed
 * displayed figures.
 */
export function calculateQuestionnaireEstimate(
  questionnaire: LifestyleQuestionnaire,
): QuestionnaireCarbonEstimate {
  const excludedReasons: string[] = [];
  let transportTotal = 0;
  let hasAnyTransport = false;

  if (
    questionnaire.car_km_week.state === "answered" &&
    typeof questionnaire.car_km_week.value === "number"
  ) {
    const km = questionnaire.car_km_week.value;
    if (km === 0) {
      hasAnyTransport = true;
    } else if (
      questionnaire.car_occupants_avg.state === "answered" &&
      typeof questionnaire.car_occupants_avg.value === "number" &&
      questionnaire.car_occupants_avg.value >= 1
    ) {
      transportTotal +=
        (km * CAR_KG_CO2E_PER_KM) / questionnaire.car_occupants_avg.value;
      hasAnyTransport = true;
    } else {
      excludedReasons.push(
        "Car travel excluded because average car occupants (Q4) was not answered.",
      );
    }
  }

  if (
    questionnaire.bus_km_week.state === "answered" &&
    typeof questionnaire.bus_km_week.value === "number"
  ) {
    transportTotal += questionnaire.bus_km_week.value * BUS_KG_CO2E_PER_KM;
    hasAnyTransport = true;
  }

  if (
    questionnaire.train_km_week.state === "answered" &&
    typeof questionnaire.train_km_week.value === "number"
  ) {
    transportTotal += questionnaire.train_km_week.value * TRAIN_KG_CO2E_PER_KM;
    hasAnyTransport = true;
  }

  let electricityWeekly: number | null = null;
  if (
    questionnaire.electricity_kwh_month.state === "answered" &&
    typeof questionnaire.electricity_kwh_month.value === "number"
  ) {
    const kwhMonth = questionnaire.electricity_kwh_month.value;
    if (kwhMonth === 0) {
      electricityWeekly = 0;
    } else if (
      questionnaire.household_size.state === "answered" &&
      typeof questionnaire.household_size.value === "number" &&
      questionnaire.household_size.value >= 1
    ) {
      const kwhPerPersonWeek =
        kwhMonth / WEEKS_PER_MONTH / questionnaire.household_size.value;
      electricityWeekly = round2(
        kwhPerPersonWeek * ELECTRICITY_KG_CO2E_PER_KWH,
      );
    } else {
      excludedReasons.push(
        "Household electricity excluded because household size (Q6) was not answered (we do not silently assume 1 person).",
      );
    }
  }

  const transportWeekly = hasAnyTransport ? round2(transportTotal) : null;

  if (transportWeekly === null && electricityWeekly === null) {
    return {
      hasEstimate: false,
      message: INSUFFICIENT_ESTIMATE_MESSAGE,
      transportKgCo2ePerWeek: null,
      electricityKgCo2ePerWeek: null,
      totalKgCo2ePerWeek: null,
      excludedReasons,
      coverageDisclaimer: PARTIAL_COVERAGE_DISCLAIMER,
    };
  }

  const total = round2((transportWeekly ?? 0) + (electricityWeekly ?? 0));
  return {
    hasEstimate: true,
    message: `Indicative partial estimate: ${total.toFixed(2)} kg CO₂e / week`,
    transportKgCo2ePerWeek: transportWeekly,
    electricityKgCo2ePerWeek: electricityWeekly,
    totalKgCo2ePerWeek: total,
    excludedReasons,
    coverageDisclaimer: PARTIAL_COVERAGE_DISCLAIMER,
  };
}
