import type { FootprintCategory } from "@/src/services/recommender/types";

export type ChallengeCategory = "Mobility" | "Food" | "Energy" | "Waste";

export type Challenge = {
  variantId?: string;
  id: string;
  title: string;
  category: ChallengeCategory;
  footprintCategory: FootprintCategory;
  description: string;
  eligibility: string;
  mission: string;
  durationDays: number;
  targetCount: number;
  targetUnit: string;
  difficulty: "Easy" | "Medium" | "Hard";
  greenPoints: number;
  estimatedWeeklyCo2eReductionKg: number;
  requiredTimePerDayMins: number;
  requiresBicycle?: boolean;
  maxCommuteDistanceKm?: number;
  requiresHouse?: boolean;
  isStarter?: boolean;
  tags?: string[];
};

export const CHALLENGES: Challenge[] = [
  {
    id: "car-free-commute",
    title: "Green Commute",
    category: "Mobility",
    footprintCategory: "transport",
    description: "Replace a short car journey with one cycling trip or a walk.",
    eligibility: "Choose a safe 1–3 km walk or ride instead of a car trip. Cycle only with access to a suitable bicycle.",
    mission: "Replace a short car journey with one cycling trip or a walk.",
    durationDays: 7,
    targetCount: 1,
    targetUnit: "trip",
    difficulty: "Easy",
    greenPoints: 30,
    estimatedWeeklyCo2eReductionKg: 3.2,
    requiredTimePerDayMins: 15,
    isStarter: true,
    tags: ["bicycle", "car_commuter", "short_trip"],
  },
  {
    id: "public-transport-day",
    title: "Public Transport Day",
    category: "Mobility",
    footprintCategory: "transport",
    description: "Log a journey made by public transport instead of driving.",
    eligibility: "Choose a public-transport journey that fits your day. Check-ins are self-reported.",
    mission: "Record one public-transport journey that replaced a car trip.",
    durationDays: 7,
    targetCount: 1,
    targetUnit: "journey",
    difficulty: "Easy",
    greenPoints: 20,
    estimatedWeeklyCo2eReductionKg: 4.5,
    requiredTimePerDayMins: 10,
    isStarter: true,
    tags: ["car_commuter", "public_transit"],
  },
  {
    id: "plant-based-meal",
    title: "Plant-Based Meal",
    category: "Food",
    footprintCategory: "diet",
    description: "Eat one plant-based main meal.",
    eligibility: "Choose a main meal without meat, fish, dairy products or eggs.",
    mission: "Enjoy and record one plant-based meal.",
    durationDays: 7,
    targetCount: 1,
    targetUnit: "meal",
    difficulty: "Easy",
    greenPoints: 15,
    estimatedWeeklyCo2eReductionKg: 2.8,
    requiredTimePerDayMins: 10,
    isStarter: true,
    tags: ["plant_forward", "starter"],
  },
  {
    id: "zero-food-waste",
    title: "Zero Food Waste",
    category: "Food",
    footprintCategory: "diet",
    description: "Report one day without discarding edible food.",
    eligibility: "Reflect on one day and report whether edible food was discarded.",
    mission: "Log a day when you did not discard edible food.",
    durationDays: 7,
    targetCount: 1,
    targetUnit: "day",
    difficulty: "Medium",
    greenPoints: 20,
    estimatedWeeklyCo2eReductionKg: 1.9,
    requiredTimePerDayMins: 10,
    tags: ["food_waste", "meal_planning"],
  },
  {
    id: "energy-saver",
    title: "Energy Saver",
    category: "Energy",
    footprintCategory: "energy",
    description: "Switch off unused lights or devices you control for one day.",
    eligibility: "Only switch off items that are safe and appropriate to turn off.",
    mission: "Confirm that you switched off unnecessary lighting or equipment for one day.",
    durationDays: 7,
    targetCount: 1,
    targetUnit: "day",
    difficulty: "Easy",
    greenPoints: 15,
    estimatedWeeklyCo2eReductionKg: 2.4,
    requiredTimePerDayMins: 5,
    isStarter: true,
    tags: ["standby_energy", "thermostat", "starter"],
  },
  {
    id: "thermostat-trim",
    title: "Smart Heating Trim",
    category: "Energy",
    footprintCategory: "energy",
    description: "Lower indoor heating by 1°C or reduce heated hours for 3 days.",
    eligibility: "Keep your living space comfortable and safe while trimming excess heating.",
    mission: "Log one day with trimmed heating or thermostat setback.",
    durationDays: 7,
    targetCount: 3,
    targetUnit: "day",
    difficulty: "Easy",
    greenPoints: 25,
    estimatedWeeklyCo2eReductionKg: 3.6,
    requiredTimePerDayMins: 5,
    tags: ["thermostat", "heating"],
  },
  {
    id: "device-longevity",
    title: "Device Longevity",
    category: "Energy",
    footprintCategory: "energy",
    description: "Complete one basic device maintenance action.",
    eligibility: "Choose a safe task you can do, such as cleaning the exterior or updating software.",
    mission: "Complete and record one basic device maintenance action.",
    durationDays: 7,
    targetCount: 1,
    targetUnit: "action",
    difficulty: "Medium",
    greenPoints: 15,
    estimatedWeeklyCo2eReductionKg: 1.2,
    requiredTimePerDayMins: 15,
    tags: ["device_care"],
  },
  {
    id: "reusable-kit",
    title: "Zero Single-Use Kit",
    category: "Waste",
    footprintCategory: "waste",
    description: "Carry a reusable bottle, mug, or bag instead of single-use plastic.",
    eligibility: "Use any reusable bottle, cup, or tote you already own. Check-ins are self-reported.",
    mission: "Log one day using your reusable bottle, cup, or bag.",
    durationDays: 7,
    targetCount: 3,
    targetUnit: "day",
    difficulty: "Easy",
    greenPoints: 20,
    estimatedWeeklyCo2eReductionKg: 1.4,
    requiredTimePerDayMins: 5,
    isStarter: true,
    tags: ["reusable_plastic", "starter"],
  },
  {
    id: "garden-composting",
    title: "Home Garden Compost",
    category: "Waste",
    footprintCategory: "waste",
    description: "Compost kitchen scraps in an outdoor bin or garden space.",
    eligibility: "Requires outdoor yard or garden access for safe composting.",
    mission: "Log two compost batches from kitchen scraps.",
    durationDays: 7,
    targetCount: 2,
    targetUnit: "batch",
    difficulty: "Medium",
    greenPoints: 25,
    estimatedWeeklyCo2eReductionKg: 2.1,
    requiredTimePerDayMins: 15,
    requiresHouse: true,
    tags: ["composting", "garden"],
  },
];

export function formatChallengeTarget(
  challenge: Challenge,
  count = challenge.targetCount,
): string {
  const unit = count === 1 ? challenge.targetUnit : `${challenge.targetUnit}s`;
  return `${count} ${unit}`;
}

export function challengeForLink(id: unknown) {
  return CHALLENGES.find(item => item.id === id);
}
