import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { RecommendationsScreen } from "@/components/nova/Screens";
import { getLocalDateKey } from "@/lib/participation";
import {
  getChallengeRecommendations,
  getRecommendedChallengesForApp,
} from "@/lib/recommendations";
import { getCompletedChallengeIds, useAppStore } from "@/store/useAppStore";

export default function RecommendationsRoute() {
  const selectChallenge = useAppStore((state) => state.selectChallenge);
  const answers = useAppStore((state) => state.answers);
  const lifestyleQuestionnaire = useAppStore((state) => state.lifestyleQuestionnaire);
  const activityInputs = useAppStore((state) => state.activityInputs);
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const todayKey = getLocalDateKey();
  const completedChallengeIds = useMemo(
    () => getCompletedChallengeIds(challengeProgress, todayKey),
    [challengeProgress, todayKey],
  );
  const initialRecommendations = useMemo(
    () =>
      getChallengeRecommendations({
        answers,
        activeChallengeId,
        completedChallengeIds,
        activityInputs,
        lifestyleQuestionnaire,
      }),
    [answers, activeChallengeId, completedChallengeIds, activityInputs, lifestyleQuestionnaire],
  );
  const [recommendations, setRecommendations] = useState(initialRecommendations);

  useEffect(() => {
    let cancelled = false;
    setRecommendations(initialRecommendations);
    getRecommendedChallengesForApp({
      answers,
      activeChallengeId,
      completedChallengeIds,
      activityInputs,
      lifestyleQuestionnaire,
    })
      .then((results) => {
        if (!cancelled) {
          setRecommendations(results);
        }
      })
      .catch(() => {
        // Fallback already handled inside getRecommendedChallenges.
      });
    return () => {
      cancelled = true;
    };
  }, [
    initialRecommendations,
    answers,
    activeChallengeId,
    completedChallengeIds,
    activityInputs,
    lifestyleQuestionnaire,
  ]);

  function openDetails(id: string) {
    selectChallenge(id);
    router.push({ pathname: "/details/[id]", params: { id } });
  }

  return (
    <RouteLayout screen="recommendations" dark showTabs>
      <RecommendationsScreen
        recommendations={recommendations}
        onOpenDetails={openDetails}
        onLibrary={() => router.push("/library")}
      />
    </RouteLayout>
  );
}
