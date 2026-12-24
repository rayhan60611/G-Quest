import { eligibleLifestyleChallenges, rankLifestyleChallenges } from "./lifestyleRules";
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

  if ((challenge.id === "car-free-commute" || challenge.id === "public-transport-day") &&
      profile.questionnaire?.car_km_week.value === 0) return false;

  // Legacy profiles have no short-trip walking answer.
  if (challenge.requiresBicycle || challenge.id === "car-free-commute") {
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
  hotspot: FootprintCategory | null,
): string {
  if (hotspot && challenge.category === hotspot) {
    return `${CATEGORY_LABELS[hotspot]} is your largest estimated footprint area. This challenge focuses on that area.`;
  }
  return `This ${challenge.difficulty} challenge takes ${challenge.requiredTimePerDayMins} minutes a day.`;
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

function candidates({ catalog, history }: RecommenderInput) {
  const excluded = new Set([
    ...(history?.activeChallengeIds ?? []),
    ...(history?.completedChallengeIds ?? []),
    ...(history?.skippedChallengeIds ?? []),
  ]);
  return catalog.filter(item => {
    if (excluded.has(item.id)) return false;
    excluded.add(item.id);
    return true;
  });
}

export function eligibleLegacyCandidates(input: RecommenderInput) {
  const profile = enrichProfileFromQuestionnaire(input.profile);
  const feasible = candidates(input).filter(item => isChallengeFeasible(item, profile));
  return { profile, feasible };
}

export function eligibleV2(input: RecommenderInput) {
  const answers = input.ruleBasedRecommendationInputs;
  return answers ? eligibleLifestyleChallenges(candidates(input), answers) : [];
}

/**
 * Unranked eligibility snapshot for validated app inputs. A future ranker may
 * reorder these IDs only. Recheck returned IDs and apply the display cap.
 * Explicit null selects an empty V2 pool. Only omitted V2 inputs use legacy rules.
 */
export function getEligibleChallengeIds(input: RecommenderInput): ReadonlySet<string> {
  if (!Array.isArray(input.catalog)) return new Set();
  return new Set(input.ruleBasedRecommendationInputs === undefined
    ? eligibleLegacyCandidates(input).feasible.map(item => item.id)
    : eligibleV2(input).map(item => item.challengeId));
}

export function getRuleBasedRecommendations(input: RecommenderInput): RecommendationOutput[] {
  const { catalog, history, limit, ruleBasedRecommendationInputs: answers } = input;
  if (!Array.isArray(catalog) || !catalog.length) return [];
  const count = Math.min(3, limit ?? 3);
  if (!Number.isInteger(count) || count < 1) return [];
  // An explicit null means this app user has no validated V2 answers yet.
  if (answers !== undefined) {
    return answers ? rankLifestyleChallenges(eligibleV2(input), answers, count) : [];
  }
  const { profile, feasible } = eligibleLegacyCandidates(input);
  const hotspot = resolveTopFootprintCategory(profile);
  const completedCount = new Set(history?.completedChallengeIds).size;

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

  return ranked.slice(0, count).map(({ challenge, score }) => ({
    challengeId: challenge.id,
    reason: buildReason(challenge, hotspot),
    score,
    estimatedWeeklyCo2eReductionKg: challenge.estimatedWeeklyCo2eReductionKg,
    source: "rules",
  }));
}
