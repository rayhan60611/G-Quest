import type { Challenge } from "./challenges";
import type { ChallengeRecommendation } from "./recommendations";

export function homeQuests(active: Challenge | null, matches: ChallengeRecommendation[]) {
  const challenge = active ?? matches[0]?.challenge;
  return {
    challenge,
    suggestions: matches.filter(item => item.challenge.id !== challenge?.id).slice(0, 2),
    showRecommendations: matches.length > 0,
  };
}
