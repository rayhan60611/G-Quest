import {
  calculateQuestionnaireEstimate,
  type LifestyleQuestionnaire,
  type PreferredFocus,
  type TimeBudgetBand,
} from "../../../lib/lifestyleQuestionnaire";
import type {
  FootprintCategory,
  RecommendationOutput,
  RecommenderChallengeItem,
  RecommenderInput,
  UserAssessmentProfile,
} from "./types";

const CATEGORY_LABELS: Record<FootprintCategory, string> = {
  transport: "Transport",
  energy: "Home energy",
  diet: "Diet",
  waste: "Waste",
};

function roundScore(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function mapTimeBudgetToDailyMins(
  band: TimeBudgetBand | null | undefined,
): number | null {
  switch (band) {
    case "Under 30 min":
      return 10;
    case "30-60 min":
      return 15;
    case "1-2 hours":
      return 30;
    case "Over 2 hours":
      return 60;
    default:
      return null;
  }
}

function mapFocusToCategory(
  focus: PreferredFocus | null | undefined,
): FootprintCategory | null {
  switch (focus) {
    case "Transport":
      return "transport";
    case "Home energy":
      return "energy";
    case "Food":
      return "diet";
    case "Shopping":
      return "waste";
    default:
      return null;
  }
}

function getAnsweredNumber(
  field: { state: string; value: number | null } | undefined,
): number | null {
  if (!field || field.state !== "answered" || typeof field.value !== "number") {
    return null;
  }
  return Number.isFinite(field.value) ? field.value : null;
}

function enrichProfileFromQuestionnaire(
  profile: UserAssessmentProfile | null | undefined,
): UserAssessmentProfile | null | undefined {
  if (!profile?.questionnaire) {
    return profile;
  }

  const q: LifestyleQuestionnaire = profile.questionnaire;
  const carKm = getAnsweredNumber(q.car_km_week);
  const busKm = getAnsweredNumber(q.bus_km_week);
  const trainKm = getAnsweredNumber(q.train_km_week);
  const elecKwhMonth = getAnsweredNumber(q.electricity_kwh_month);
  const householdSize = getAnsweredNumber(q.household_size);
  const beefMeals = getAnsweredNumber(q.beef_meals_week);
  const chickenMeals = getAnsweredNumber(q.chicken_meals_week);
  const vegMeals = getAnsweredNumber(q.vegetarian_meals_week);
  const clothingItems = getAnsweredNumber(q.clothing_items_month);
  const electronicsItems = getAnsweredNumber(q.electronics_items_year);

  let commuteMode = profile.commuteMode ?? null;
  if (!commuteMode) {
    if (carKm !== null && carKm > 0) {
      commuteMode = "car";
    } else if (
      (busKm !== null && busKm > 0) ||
      (trainKm !== null && trainKm > 0)
    ) {
      commuteMode = "public_transit";
    }
  }

  let heatingHabit = profile.heatingHabit ?? null;
  if (!heatingHabit && elecKwhMonth !== null && householdSize !== null && householdSize >= 1) {
    const perPersonMonth = elecKwhMonth / householdSize;
    if (perPersonMonth >= 150) {
      heatingHabit = "high";
    } else if (perPersonMonth >= 80) {
      heatingHabit = "moderate";
    } else {
      heatingHabit = "low";
    }
  }

  let dietType = profile.dietType ?? null;
  if (!dietType) {
    if (beefMeals !== null && beefMeals >= 3) {
      dietType = "omnivore_frequent_meat";
    } else if (
      (beefMeals !== null && beefMeals > 0) ||
      (chickenMeals !== null && chickenMeals > 0)
    ) {
      dietType = "omnivore_moderate_meat";
    } else if (vegMeals !== null && vegMeals > 0) {
      dietType = "vegetarian";
    }
  }

  let singleUsePlasticFreq = profile.singleUsePlasticFreq ?? null;
  if (
    !singleUsePlasticFreq &&
    ((clothingItems !== null && clothingItems >= 3) ||
      (electronicsItems !== null && electronicsItems >= 1))
  ) {
    singleUsePlasticFreq = "often";
  }

  const timeBand =
    q.time_budget_band.state === "answered" ? q.time_budget_band.value : null;
  const feasibleTimePerDayMins =
    profile.feasibleTimePerDayMins ?? mapTimeBudgetToDailyMins(timeBand);

  const preferredDifficulty =
    profile.preferredDifficulty ??
    (timeBand === "Under 30 min" || timeBand === "30-60 min" || timeBand === "Not sure"
      ? "easy"
      : null);

  let estimatedWeeklyCo2eKg = profile.estimatedWeeklyCo2eKg ?? null;
  if (!estimatedWeeklyCo2eKg) {
    const est = calculateQuestionnaireEstimate(q);
    if (est.hasEstimate) {
      estimatedWeeklyCo2eKg = {
        transport: est.transportKgCo2ePerWeek ?? 0,
        energy: est.electricityKgCo2ePerWeek ?? 0,
        diet: 0,
        waste: 0,
      };
    }
  }

  return {
    ...profile,
    commuteMode,
    heatingHabit,
    dietType,
    singleUsePlasticFreq,
    feasibleTimePerDayMins,
    preferredDifficulty,
    estimatedWeeklyCo2eKg,
  };
}

export function resolveTopFootprintCategory(
  profile: UserAssessmentProfile | null | undefined,
): FootprintCategory | null {
  if (!profile) {
    return null;
  }

  if (profile.topFootprintCategory) {
    return profile.topFootprintCategory;
  }

  const breakdown = profile.estimatedWeeklyCo2eKg;
  if (!breakdown) {
    return null;
  }

  const categories: FootprintCategory[] = [
    "transport",
    "energy",
    "diet",
    "waste",
  ];
  let bestCategory: FootprintCategory | null = null;
  let bestValue = 0;

  for (const category of categories) {
    const value = breakdown[category];
    if (typeof value === "number" && Number.isFinite(value) && value > bestValue) {
      bestValue = value;
      bestCategory = category;
    }
  }

  return bestCategory;
}

export function isChallengeFeasible(
  challenge: RecommenderChallengeItem,
  profile: UserAssessmentProfile | null | undefined,
): boolean {
  if (!profile) {
    return true;
  }

  if (challenge.requiresBicycle) {
    if (profile.hasBicycle === false) {
      return false;
    }
    const maxDistance = challenge.maxCommuteDistanceKm ?? 10;
    if (
      typeof profile.commuteDistanceKm === "number" &&
      Number.isFinite(profile.commuteDistanceKm) &&
      profile.commuteDistanceKm > maxDistance
    ) {
      return false;
    }
  }

  if (
    challenge.requiresHouse &&
    (profile.housingType === "apartment" || profile.housingType === "shared_flat")
  ) {
    return false;
  }

  if (
    typeof profile.feasibleTimePerDayMins === "number" &&
    Number.isFinite(profile.feasibleTimePerDayMins) &&
    challenge.requiredTimePerDayMins > profile.feasibleTimePerDayMins
  ) {
    return false;
  }

  return true;
}

function buildReason(
  challenge: RecommenderChallengeItem,
  profile: UserAssessmentProfile | null | undefined,
  hotspot: FootprintCategory | null,
  isFallback: boolean,
): string {
  const est = challenge.estimatedWeeklyCo2eReductionKg.toFixed(1);

  if (isFallback || !profile) {
    return `A low-barrier starter habit that can cut an estimated ~${est} kg CO₂e/week.`;
  }

  if (hotspot && challenge.category === hotspot) {
    return `${CATEGORY_LABELS[hotspot]} is your largest estimated footprint area—building this habit can cut ~${est} kg CO₂e/week.`;
  }

  if (profile.commuteMode === "car" && challenge.category === "transport") {
    return `You commute by car—swapping trips can cut an estimated ~${est} kg CO₂e/week.`;
  }

  if (
    profile.commuteMode === "public_transit" &&
    challenge.tags?.includes("public_transit")
  ) {
    return `Fits your public-transit routine and can cut an estimated ~${est} kg CO₂e/week.`;
  }

  if (profile.heatingHabit === "high" && challenge.category === "energy") {
    return `With high home heating/energy use, this habit can cut an estimated ~${est} kg CO₂e/week.`;
  }

  if (
    profile.dietType === "omnivore_frequent_meat" &&
    challenge.category === "diet"
  ) {
    return `Plant-forward swaps fit your diet profile and can cut an estimated ~${est} kg CO₂e/week.`;
  }

  if (
    (profile.singleUsePlasticFreq === "often" ||
      profile.singleUsePlasticFreq === "always") &&
    (challenge.category === "waste" ||
      challenge.tags?.includes("reusable_plastic"))
  ) {
    return `Cutting back on single-use plastics can save an estimated ~${est} kg CO₂e/week.`;
  }

  return `A practical ${challenge.difficulty} habit that can cut an estimated ~${est} kg CO₂e/week.`;
}

function scoreChallenge(
  challenge: RecommenderChallengeItem,
  profile: UserAssessmentProfile | null | undefined,
  hotspot: FootprintCategory | null,
  completedCount: number,
): number {
  let score = challenge.estimatedWeeklyCo2eReductionKg * 0.25;

  if (!profile) {
    if (challenge.isStarter) score += 3;
    if (challenge.difficulty === "easy") score += 2;
    return roundScore(score);
  }

  if (hotspot && challenge.category === hotspot) {
    score += 6 + challenge.estimatedWeeklyCo2eReductionKg * 0.8;
  }

  if (profile.commuteMode === "car" && challenge.category === "transport") {
    score += challenge.tags?.includes("car_commuter") ? 4 : 2;
  } else if (
    profile.commuteMode === "public_transit" &&
    challenge.tags?.includes("public_transit")
  ) {
    score += 3;
  }

  if (profile.heatingHabit === "high" && challenge.category === "energy") {
    const isHighLeverageEnergy =
      challenge.tags?.includes("thermostat") ||
      challenge.tags?.includes("standby_energy");
    score += isHighLeverageEnergy ? 4 : 2;
  }

  if (
    profile.dietType === "omnivore_frequent_meat" &&
    challenge.category === "diet"
  ) {
    score += challenge.tags?.includes("plant_forward") ? 4 : 2;
  }

  if (
    (profile.singleUsePlasticFreq === "often" ||
      profile.singleUsePlasticFreq === "always") &&
    (challenge.category === "waste" ||
      challenge.tags?.includes("reusable_plastic"))
  ) {
    score += 4;
  }

  const focusCategory =
    profile?.questionnaire?.preferred_focus.state === "answered"
      ? mapFocusToCategory(profile.questionnaire.preferred_focus.value)
      : null;

  if (focusCategory && challenge.category === focusCategory) {
    score += 12;
  }

  if (profile.preferredDifficulty === "easy" || completedCount === 0) {
    if (challenge.difficulty === "easy") {
      score += 2.5;
    }
  } else if (
    profile.preferredDifficulty === "medium" &&
    challenge.difficulty === "medium"
  ) {
    score += 1.5;
  } else if (
    profile.preferredDifficulty === "hard" &&
    challenge.difficulty === "hard"
  ) {
    score += 2;
  }

  return roundScore(score);
}

export function getRuleBasedRecommendations(
  input: RecommenderInput,
): RecommendationOutput[] {
  const { catalog, history, limit } = input;
  const profile = enrichProfileFromQuestionnaire(input.profile);
  if (!Array.isArray(catalog) || catalog.length === 0) {
    return [];
  }

  const activeSet = new Set(history?.activeChallengeIds ?? []);
  const completedSet = new Set(history?.completedChallengeIds ?? []);
  const skippedSet = new Set(history?.skippedChallengeIds ?? []);

  const uncompleted = catalog.filter(
    (item) =>
      !activeSet.has(item.id) &&
      !completedSet.has(item.id) &&
      !skippedSet.has(item.id),
  );

  const feasible = uncompleted.filter((item) =>
    isChallengeFeasible(item, profile),
  );

  const hotspot = resolveTopFootprintCategory(profile);
  const completedCount = completedSet.size;

  if (feasible.length === 0) {
    const universalStarters = catalog.filter(
      (item) =>
        !item.requiresBicycle &&
        !item.requiresHouse &&
        (item.isStarter || item.difficulty === "easy"),
    );
    const pool = universalStarters.length > 0 ? universalStarters : catalog;
    const sortedFallback = [...pool].sort((a, b) => a.id.localeCompare(b.id));
    const sliced =
      typeof limit === "number" && limit > 0
        ? sortedFallback.slice(0, limit)
        : sortedFallback;

    return sliced.map((challenge) => ({
      challengeId: challenge.id,
      reason: buildReason(challenge, profile, hotspot, true),
      score: roundScore(challenge.estimatedWeeklyCo2eReductionKg * 0.25),
      estimatedWeeklyCo2eReductionKg: challenge.estimatedWeeklyCo2eReductionKg,
      source: "rules",
    }));
  }

  const ranked = feasible
    .map((challenge) => ({
      challenge,
      score: scoreChallenge(challenge, profile, hotspot, completedCount),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.challenge.id.localeCompare(b.challenge.id);
    });

  const sliced =
    typeof limit === "number" && limit > 0 ? ranked.slice(0, limit) : ranked;

  return sliced.map(({ challenge, score }) => ({
    challengeId: challenge.id,
    reason: buildReason(challenge, profile, hotspot, false),
    score,
    estimatedWeeklyCo2eReductionKg: challenge.estimatedWeeklyCo2eReductionKg,
    source: "rules",
  }));
}
