import { getRuleBasedRecommendations } from "./ruleEngine";
import type {
  MlModelPredictor,
  RecommendationOutput,
  RecommenderInput,
} from "./types";

export * from "./types";
export {
  getRuleBasedRecommendations,
  isChallengeFeasible,
  resolveTopFootprintCategory,
} from "./ruleEngine";

function isValidMlOutput(
  items: RecommendationOutput[] | null | undefined,
  input: RecommenderInput,
): items is RecommendationOutput[] {
  if (!Array.isArray(items) || items.length === 0) {
    return false;
  }

  const catalogIds = new Set(input.catalog.map((item) => item.id));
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
  if (mlPredictor) {
    try {
      const mlResults = await mlPredictor(input);
      if (isValidMlOutput(mlResults, input)) {
        const sliced =
          typeof input.limit === "number" && input.limit > 0
            ? mlResults.slice(0, input.limit)
            : mlResults;
        return sliced.map((item) => ({
          ...item,
          source: "ml",
        }));
      }
    } catch {
      // Fall back to deterministic rule engine if ML inference fails or is unavailable.
    }
  }

  return getRuleBasedRecommendations(input);
}
