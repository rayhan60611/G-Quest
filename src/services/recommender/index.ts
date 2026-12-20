import { getEligibleChallengeIds, getRuleBasedRecommendations } from "./ruleEngine";
import type {
  MlModelPredictor,
  RecommendationOutput,
  RecommenderInput,
} from "./types";

export * from "./types";
export {
  getEligibleChallengeIds,
  getRuleBasedRecommendations,
  isChallengeFeasible,
  resolveTopFootprintCategory,
} from "./ruleEngine";

function isValidMlOutput(
  items: RecommendationOutput[] | null | undefined,
  catalogIds: ReadonlySet<string>,
): items is RecommendationOutput[] {
  if (!Array.isArray(items) || items.length === 0) {
    return false;
  }

  if (new Set(items.map(item => item?.challengeId)).size !== items.length) return false;
  return items.every(
    (item) =>
      typeof item?.challengeId === "string" &&
      catalogIds.has(item.challengeId) &&
      typeof item.reason === "string" &&
      item.reason.trim().length > 0 &&
      typeof item.score === "number" &&
      Number.isFinite(item.score),
  );
}

export async function getRecommendedChallenges(
  input: RecommenderInput,
  mlPredictor?: MlModelPredictor | null,
): Promise<RecommendationOutput[]> {
  if (input.ruleBasedRecommendationInputs !== undefined) return getRuleBasedRecommendations(input);
  const count = Math.min(3, input.limit ?? 3);
  if (!Number.isInteger(count) || count < 1) return [];
  if (mlPredictor) {
    try {
      const eligible = getEligibleChallengeIds(input);
      if (!eligible.size) return [];
      const remaining = new Set(eligible);
      const catalog = input.catalog.filter(item => remaining.delete(item.id));
      const mlResults = await mlPredictor({ ...input, catalog });
      if (isValidMlOutput(mlResults, eligible)) {
        return mlResults.slice(0, count).map((item) => ({
          ...item,
          source: "ml",
        }));
      }
    } catch {
      // Fall back to deterministic rule engine if ML inference fails or is unavailable.
    }
  }

  return getRuleBasedRecommendations({ ...input, limit: count });
}
