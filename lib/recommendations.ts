import {
  calculateCarbonEstimate,
  type ActivityInputs,
} from "./carbonCalculator";
import { CHALLENGES, type Challenge } from "./challenges";
import type { LifestyleQuestionnaire } from "./lifestyleQuestionnaire";
import {
  getRecommendedChallenges,
  getRuleBasedRecommendations,
  type RecommendationOutput,
  type RecommendationSource,
  type RecommenderChallengeItem,
  type UserAssessmentProfile,
} from "../src/services/recommender";

export type ChallengeRecommendation = {
  challenge: Challenge;
  reason: string;
  score: number;
  estimatedWeeklyCo2eReductionKg?: number;
  source: RecommendationSource;
};

type RecommendationOptions = {
  answers: Record<number, string>;
  activeChallengeId: string | null;
  completedChallengeIds: string[];
  activityInputs?: ActivityInputs | null;
  lifestyleQuestionnaire?: LifestyleQuestionnaire | null;
};

export function toRecommenderCatalog(
  challenges: Challenge[] = CHALLENGES,
): RecommenderChallengeItem[] {
  return challenges.map((challenge) => ({
    id: challenge.id,
    title: challenge.title,
    category: challenge.footprintCategory,
    difficulty: challenge.difficulty.toLowerCase() as "easy" | "medium" | "hard",
    durationDays: challenge.durationDays,
    estimatedWeeklyCo2eReductionKg: challenge.estimatedWeeklyCo2eReductionKg,
    requiredTimePerDayMins: challenge.requiredTimePerDayMins,
    requiresBicycle: challenge.requiresBicycle,
    maxCommuteDistanceKm: challenge.maxCommuteDistanceKm,
    requiresHouse: challenge.requiresHouse,
    isStarter: challenge.isStarter,
    tags: challenge.tags,
  }));
}

export function buildAssessmentProfileFromAppState(
  answers: Record<number, string>,
  activityInputs?: ActivityInputs | null,
  lifestyleQuestionnaire?: LifestyleQuestionnaire | null,
): UserAssessmentProfile {
  const travel = (answers[0] ?? "").toLowerCase();
  const meals = (answers[1] ?? "").toLowerCase();
  const home = (answers[2] ?? "").toLowerCase();
  const time = (answers[3] ?? "").toLowerCase();

  let commuteMode: UserAssessmentProfile["commuteMode"] = null;
  let hasBicycle: boolean | null = null;
  if (travel.includes("bicycle")) {
    commuteMode = "bicycle";
    hasBicycle = true;
  } else if (travel.includes("public transport")) {
    commuteMode = "public_transit";
  } else if (travel.includes("car")) {
    commuteMode = "car";
  } else if (travel.includes("walk")) {
    commuteMode = "walk";
  }

  let dietType: UserAssessmentProfile["dietType"] = null;
  if (meals.includes("plant-forward")) {
    dietType = "flexitarian";
  } else if (meals.includes("mix") || meals.includes("simple")) {
    dietType = "omnivore_frequent_meat";
  } else if (meals.includes("new recipes")) {
    dietType = "omnivore_moderate_meat";
  }

  let heatingHabit: UserAssessmentProfile["heatingHabit"] = null;
  let singleUsePlasticFreq: UserAssessmentProfile["singleUsePlasticFreq"] = null;
  if (home.includes("switching off")) {
    heatingHabit = "high";
  } else if (home.includes("packaging")) {
    singleUsePlasticFreq = "often";
  }

  let preferredDifficulty: UserAssessmentProfile["preferredDifficulty"] = null;
  let feasibleTimePerDayMins: number | null = null;
  if (time.includes("few minutes")) {
    preferredDifficulty = "easy";
    feasibleTimePerDayMins = 10;
  } else if (time.includes("one or two actions")) {
    preferredDifficulty = "easy";
    feasibleTimePerDayMins = 15;
  } else if (time.includes("bigger challenge")) {
    preferredDifficulty = "medium";
    feasibleTimePerDayMins = 30;
  }

  let estimatedWeeklyCo2eKg: UserAssessmentProfile["estimatedWeeklyCo2eKg"] =
    null;
  let topFootprintCategory: UserAssessmentProfile["topFootprintCategory"] = null;

  if (activityInputs) {
    const estimate = calculateCarbonEstimate(activityInputs);
    estimatedWeeklyCo2eKg = {
      transport: estimate.carKgCo2ePerWeek,
      energy: estimate.electricityKgCo2ePerWeek,
    };
    if (
      estimate.carKgCo2ePerWeek > 0 ||
      estimate.electricityKgCo2ePerWeek > 0
    ) {
      topFootprintCategory =
        estimate.carKgCo2ePerWeek >= estimate.electricityKgCo2ePerWeek
          ? "transport"
          : "energy";
    }
  }

  return {
    commuteMode,
    hasBicycle,
    heatingHabit,
    dietType,
    singleUsePlasticFreq,
    preferredDifficulty,
    feasibleTimePerDayMins,
    estimatedWeeklyCo2eKg,
    topFootprintCategory,
    questionnaire: lifestyleQuestionnaire ?? null,
  };
}

function mapOutputsToAppRecommendations(
  outputs: RecommendationOutput[],
  answers: Record<number, string>,
): ChallengeRecommendation[] {
  const challengeById = new Map(CHALLENGES.map((item) => [item.id, item]));
  const travel = (answers[0] ?? "").toLowerCase();

  return outputs
    .map((output): ChallengeRecommendation | null => {
      const challenge = challengeById.get(output.challengeId);
      if (!challenge) {
        return null;
      }

      const reason =
        output.challengeId === "public-transport-day" &&
        travel.includes("public transport")
          ? `You selected public transport in your routine—this habit can cut an estimated ~${challenge.estimatedWeeklyCo2eReductionKg.toFixed(1)} kg CO₂e/week.`
          : output.reason;

      return {
        challenge,
        reason,
        score: output.score,
        estimatedWeeklyCo2eReductionKg: output.estimatedWeeklyCo2eReductionKg,
        source: output.source,
      };
    })
    .filter((item): item is ChallengeRecommendation => item !== null);
}

export function getChallengeRecommendations({
  answers,
  activeChallengeId,
  completedChallengeIds,
  activityInputs,
  lifestyleQuestionnaire,
}: RecommendationOptions): ChallengeRecommendation[] {
  const profile = buildAssessmentProfileFromAppState(
    answers,
    activityInputs,
    lifestyleQuestionnaire,
  );
  const outputs = getRuleBasedRecommendations({
    profile,
    catalog: toRecommenderCatalog(),
    history: {
      activeChallengeIds: activeChallengeId ? [activeChallengeId] : [],
      completedChallengeIds,
    },
  });

  return mapOutputsToAppRecommendations(outputs, answers);
}

export async function getRecommendedChallengesForApp({
  answers,
  activeChallengeId,
  completedChallengeIds,
  activityInputs,
  lifestyleQuestionnaire,
}: RecommendationOptions): Promise<ChallengeRecommendation[]> {
  const profile = buildAssessmentProfileFromAppState(
    answers,
    activityInputs,
    lifestyleQuestionnaire,
  );
  const outputs = await getRecommendedChallenges({
    profile,
    catalog: toRecommenderCatalog(),
    history: {
      activeChallengeIds: activeChallengeId ? [activeChallengeId] : [],
      completedChallengeIds,
    },
  });

  return mapOutputsToAppRecommendations(outputs, answers);
}
