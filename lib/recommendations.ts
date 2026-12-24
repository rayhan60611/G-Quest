import { selectRound, type Round } from "./rounds";
import { eligibleV2 } from "../src/services/recommender/ruleEngine";
import { rankLifestyleChallenges } from "../src/services/recommender/lifestyleRules";
import type { ChallengeProgress } from "./domain";
import { resolveTodayStatus } from "./participation";
import type { RuleBasedRecommendationInputs } from "./questionnaireAdapters";
import {
  calculateCarbonEstimate,
  type ActivityInputs,
} from "./carbonCalculator";
import { CHALLENGES, type Challenge } from "./challenges";
import type { LifestyleQuestionnaire } from "./lifestyleQuestionnaire";
import {
  getRuleBasedRecommendations,
  type RecommenderInput,
  type RecommendationOutput,
  type RecommendationSource,
  type RecommenderChallengeItem,
  type UserAssessmentProfile,
} from "../src/services/recommender";

export type ChallengeRecommendation = {
  round?: Round;
  challenge: Challenge;
  reason: string;
  score: number;
  estimatedWeeklyCo2eReductionKg?: number;
  source: RecommendationSource;
};

type RecommendationOptions = {
  answers: Record<number, string>;
  activeChallengeId: string | null;
  activeChallengeIds?: string[];
  skippedChallengeIds?: string[];
  ruleBasedRecommendationInputs?: RecommenderInput["ruleBasedRecommendationInputs"];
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
          ? "You selected public transport in your routine."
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

export function getChallengeRecommendations(options: RecommendationOptions): ChallengeRecommendation[] {
  const { answers, activityInputs, lifestyleQuestionnaire, ruleBasedRecommendationInputs } = options;
  const legacy = ruleBasedRecommendationInputs === undefined;
  const outputs = getRuleBasedRecommendations({
    profile: legacy ? buildAssessmentProfileFromAppState(answers, activityInputs, lifestyleQuestionnaire) : null,
    ruleBasedRecommendationInputs,
    catalog: toRecommenderCatalog(),
    limit: 3,
    history: {
      activeChallengeIds: [
        ...(options.activeChallengeIds ?? []),
        ...(options.activeChallengeId ? [options.activeChallengeId] : []),
      ],
      completedChallengeIds: options.completedChallengeIds,
      skippedChallengeIds: options.skippedChallengeIds,
    },
  });
  return mapOutputsToAppRecommendations(outputs, legacy ? answers : {});
}

export async function getRecommendedChallengesForApp(options: RecommendationOptions) {
  return getChallengeRecommendations(options);
}

export function eligibleToday(
  inputs: RuleBasedRecommendationInputs | null,
  progress: Record<string, ChallengeProgress>,
  today: string,
  skippedChallengeIds: string[] = [],
) {
  const activeChallengeIds: string[] = [];
  const completedChallengeIds: string[] = [];
  for (const participation of Object.values(progress)) {
    const status = resolveTodayStatus(participation, today);
    if (status === "Completed") completedChallengeIds.push(participation.challengeId);
    if (status === "Joined" || status === "In Progress") activeChallengeIds.push(participation.challengeId);
  }
  return eligibleV2({
    profile: null, catalog: toRecommenderCatalog(), ruleBasedRecommendationInputs: inputs,
    history: { activeChallengeIds, completedChallengeIds, skippedChallengeIds },
  });
}

export type DifficultyRanks = ReadonlyMap<string, number>;

export function recommendationsForToday(
  inputs: RuleBasedRecommendationInputs | null,
  progress: Record<string, ChallengeProgress>,
  today: string,
  skippedChallengeIds: string[] = [],
  difficulty?: DifficultyRanks,
  history: Round[] = [],
) {
  if (!inputs) return [];
  const eligible = eligibleToday(inputs, progress, today, skippedChallengeIds);
  const ranked = rankLifestyleChallenges(eligible, inputs, eligible.length);
  // Only break equal rule scores. Keep local minutes/ID order for equal difficulty.
  if (difficulty && ranked.length === difficulty.size && ranked.every(r => difficulty.has(r.challengeId))) {
    ranked.sort((a, b) => b.score - a.score ||
      difficulty.get(a.challengeId)! - difficulty.get(b.challengeId)!);
    for (const match of ranked) match.source = "ml";
  }
  const completed = new Set(history.flatMap(r =>
    r.items.filter(item => item.status === "completed").map(item => item.categoryId)));
  ranked.sort((a, b) => b.score - a.score ||
    Number(completed.has(a.challengeId)) - Number(completed.has(b.challengeId)));
  const pool = mapOutputsToAppRecommendations(ranked, {});
  const deck = selectRound(pool, inputs, today, history);
  // A requested online refresh can rank the already offered actions, never
  // replace them or change the effort the participant saw.
  if (ranked[0]?.source === "ml" && history.some(r => r.day === today)) {
    const order = pool.map(r => r.challenge.id);
    deck.sort((a, b) => order.indexOf(a.challenge.id) - order.indexOf(b.challenge.id));
  }
  return deck;
}
