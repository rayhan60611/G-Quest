// Ordered by onboarding step. Only stable keys and option IDs belong in answers.
export const questions = {
  available_minutes_day: {
    id: "G1",
    step: "personalization",
    priority: "core",
    type: "integer",
    question: "Approximately how many minutes per day could you spend on a sustainability challenge?",
    unit: "minutes/day",
    max: 1440
  },
  existing_habits: {
    id: "G2",
    step: "personalization",
    priority: "core",
    type: "multiple",
    question: "Which of the following sustainable activities do you currently practice?",
    options: {
      walking_cycling: "Walking or cycling instead of using a car for short journeys",
      public_transport: "Using public transportation instead of a car",
      plant_based_meals: "Eating plant-based meals",
      food_waste_prevention: "Planning meals or using leftovers to reduce food waste",
      energy_saving: "Switching off unnecessary lights and electronic devices",
      device_maintenance: "Maintaining electronic devices to extend their lifespan",
      none: "None of the above",
      prefer_not_to_answer: "Prefer not to answer"
    },
    exclusive: [
      "none",
      "prefer_not_to_answer"
    ]
  },
  car_km_week: {
    id: "T1",
    step: "transport",
    priority: "core",
    type: "decimal",
    question: "Approximately how far do you travel by car during a typical week?",
    help: "Count your own travel as driver or passenger.",
    unit: "km/week"
  },
  bus_km_week: {
    id: "T2",
    step: "transport",
    priority: "optional",
    type: "decimal",
    question: "Approximately how far do you travel by bus in a typical week?",
    unit: "km/week"
  },
  train_km_week: {
    id: "T3",
    step: "transport",
    priority: "optional",
    type: "decimal",
    question: "Approximately how far do you travel by train in a typical week?",
    unit: "km/week"
  },
  public_transport_feasibility: {
    id: "T4",
    step: "transport",
    priority: "core",
    type: "single",
    question: "Could you realistically replace at least one of your regular car journeys with public transportation?",
    options: {
      yes: "Yes",
      no: "No",
      not_applicable_no_car: "Not applicable — I do not travel by car"
    }
  },
  active_travel_feasibility: {
    id: "T5",
    step: "transport",
    priority: "core",
    type: "single",
    question: "Could you realistically replace at least one short car journey (1–3 km) with walking or cycling?",
    options: {
      yes: "Yes",
      no: "No",
      not_applicable_no_short_car_journeys: "Not applicable — I do not make short car journeys"
    }
  },
  bicycle_access: {
    id: "T6",
    step: "transport",
    priority: "core",
    type: "single",
    question: "Do you have access to a bicycle that you could use for transportation?",
    options: {
      regular_access: "Regular access",
      occasional_access: "Occasional access",
      can_cycle_no_bicycle: "Can cycle but no bicycle",
      unable_to_cycle: "Unable to cycle",
      prefer_not_to_cycle: "Prefer not to cycle",
      prefer_not_to_answer: "Prefer not to answer"
    }
  },
  electricity_kwh_month: {
    id: "E1",
    step: "electricity",
    priority: "optional",
    type: "decimal",
    question: "Approximately how much electricity does your household use in a month?",
    help: "Use the total for your household.",
    unit: "kWh/month"
  },
  household_size: {
    id: "E2",
    step: "electricity",
    priority: "conditional",
    type: "integer",
    question: "How many people share that household electricity use?",
    unit: "persons"
  },
  electricity_control: {
    id: "E3",
    step: "electricity",
    priority: "core",
    type: "single",
    question: "How much control do you have over electricity-saving activities in your living space?",
    options: {
      full_control: "Full control",
      partial_control: "Partial control",
      no_control: "No control"
    }
  },
  plant_based_capacity_week: {
    id: "F1",
    step: "food",
    priority: "core",
    type: "integer",
    question: "What is the maximum number of plant-based main meals you could realistically eat in a typical week?",
    help: "Plant-based excludes meat, fish, dairy products and eggs.",
    unit: "meals/week"
  },
  food_waste_incidents_30_days: {
    id: "F2",
    step: "food",
    priority: "core",
    type: "integer",
    question: "Approximately how many times have you thrown away edible food at home during the last 30 days?",
    unit: "incidents/30 days"
  },
  beef_meals_week: {
    id: "F3",
    step: "food",
    priority: "optional",
    type: "integer",
    question: "How many meals with beef do you usually eat each week?",
    moreDetails: true,
    unit: "meals/week"
  },
  chicken_meals_week: {
    id: "F4",
    step: "food",
    priority: "optional",
    type: "integer",
    question: "How many meals with chicken do you usually eat each week?",
    moreDetails: true,
    unit: "meals/week"
  },
  vegetarian_meals_week: {
    id: "F5",
    step: "food",
    priority: "optional",
    type: "integer",
    question: "How many vegetarian meals do you usually eat each week?",
    moreDetails: true,
    unit: "meals/week"
  },
  device_maintenance_ability: {
    id: "C1",
    step: "consumption",
    priority: "core",
    type: "single",
    question: "Can you perform at least one basic electronic device maintenance activity?",
    options: {
      independent: "Yes, independently",
      with_assistance: "Yes, with assistance",
      currently_unable: "No, currently unable"
    }
  },
  clothing_items_month: {
    id: "C2",
    step: "consumption",
    priority: "optional",
    type: "integer",
    question: "Roughly how many new clothing items do you buy in a month?",
    moreDetails: true,
    unit: "items/month"
  },
  electronics_items_year: {
    id: "C3",
    step: "consumption",
    priority: "optional",
    type: "integer",
    question: "Roughly how many new electronic devices do you buy in a year?",
    moreDetails: true,
    unit: "items/year"
  },
  preferred_challenges: {
    id: "G3",
    step: "preferences",
    priority: "optional",
    type: "multiple",
    question: "Which sustainability challenges would you be willing to try during the next week?",
    options: {
      "car-free-commute": "Green Commute",
      "public-transport-day": "Public Transport Day",
      "plant-based-meal": "Plant-Based Meal",
      "zero-food-waste": "Zero Food Waste",
      "energy-saver": "Energy Saver",
      "device-longevity": "Device Longevity",
      none: "None of these challenges",
      undecided: "I have not decided yet"
    },
    exclusive: [
      "none",
      "undecided"
    ],
    max: 3
  }
} as const;

type Definitions = typeof questions;
export type Field = keyof Definitions;
export type QuestionId = Definitions[Field]["id"];
export type FieldsOfType<K extends Definitions[Field]["type"]> = {
  [F in Field]: Definitions[F]["type"] extends K ? F : never;
}[Field];

type ValueFor<D> =
  D extends { type: "multiple"; options: infer O } ? readonly (keyof O & string)[] :
  D extends { type: "single"; options: infer O } ? keyof O & string :
  number;

export type Value<F extends Field> = ValueFor<Definitions[F]>;

export type Answer<T extends number | string | readonly string[]> =
  | { readonly state: "answered"; readonly value: T }
  | { readonly state: "unknown"; readonly value: null }
  | { readonly state: "skipped"; readonly value: null };

export const untouched = Object.freeze({ state: "untouched", value: null } as const);
export type DraftAnswer<F extends Field> = Answer<Value<F>> | typeof untouched;

export interface LifestyleQuestionnaireV2 {
  readonly schemaVersion: 2;
  readonly carbonContext?: readonly import("./carbonContext").Confirmation[];
  readonly answers: { readonly [F in Field]: DraftAnswer<F> };
}

export function createQuestionnaire(): LifestyleQuestionnaireV2 {
  return {
    schemaVersion: 2,
    answers: {
      available_minutes_day: untouched,
      existing_habits: untouched,
      car_km_week: untouched,
      bus_km_week: untouched,
      train_km_week: untouched,
      public_transport_feasibility: untouched,
      active_travel_feasibility: untouched,
      bicycle_access: untouched,
      electricity_kwh_month: untouched,
      household_size: untouched,
      electricity_control: untouched,
      plant_based_capacity_week: untouched,
      food_waste_incidents_30_days: untouched,
      beef_meals_week: untouched,
      chicken_meals_week: untouched,
      vegetarian_meals_week: untouched,
      device_maintenance_ability: untouched,
      clothing_items_month: untouched,
      electronics_items_year: untouched,
      preferred_challenges: untouched,
    },
  };
}
