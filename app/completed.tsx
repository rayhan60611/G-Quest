import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { CompletedScreen } from "@/components/nova/Screens";
import { CHALLENGES } from "@/lib/challenges";
import { calculateCarbonEstimate } from "@/lib/carbonCalculator";
import {
  getChallengeRecommendations,
  getRecommendedChallengesForApp,
} from "@/lib/recommendations";
import { getCompletedChallengeIds, useAppStore } from "@/store/useAppStore";

export default function CompletedRoute() {
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const activityInputs = useAppStore((state) => state.activityInputs);
  const answers = useAppStore((state) => state.answers);
  const completedChallengeIds = useMemo(
    () => getCompletedChallengeIds(challengeProgress),
    [challengeProgress],
  );
  const challenge =
    CHALLENGES.find((item) => item.id === activeChallengeId) ?? CHALLENGES[0];
  const progress = challengeProgress[challenge.id];
  const estimate = activityInputs
    ? calculateCarbonEstimate(activityInputs)
    : null;
  const initialNext = useMemo(
    () =>
      getChallengeRecommendations({
        answers,
        activeChallengeId: null,
        completedChallengeIds,
        activityInputs,
      })[0] ?? null,
    [answers, completedChallengeIds, activityInputs],
  );
  const [nextRecommendation, setNextRecommendation] = useState(initialNext);

  useEffect(() => {
    let cancelled = false;
    setNextRecommendation(initialNext);
    getRecommendedChallengesForApp({
      answers,
      activeChallengeId: null,
      completedChallengeIds,
      activityInputs,
    })
      .then((results) => {
        if (!cancelled) {
          setNextRecommendation(results[0] ?? null);
        }
      })
      .catch(() => {
        // Fallback already handled inside getRecommendedChallenges.
      });
    return () => {
      cancelled = true;
    };
  }, [initialNext, answers, completedChallengeIds, activityInputs]);

  return (
    <RouteLayout screen="completed" dark showTabs>
      <CompletedScreen
        challenge={challenge}
        progress={progress?.progressCount ?? 0}
        pointsAwarded={progress?.pointsAwarded ?? 0}
        estimate={estimate}
        nextRecommendation={nextRecommendation}
        onNext={() => router.replace("/recommendations")}
      />
    </RouteLayout>
  );
}
