import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { HomeScreen } from "@/components/nova/Screens";
import { CHALLENGES } from "@/lib/challenges";
import {
  getChallengeRecommendations,
  getRecommendedChallengesForApp,
} from "@/lib/recommendations";
import { getCompletedChallengeIds, useAppStore } from "@/store/useAppStore";

export default function HomeRoute() {
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const answers = useAppStore((state) => state.answers);
  const lifestyleQuestionnaire = useAppStore((state) => state.lifestyleQuestionnaire);
  const activityInputs = useAppStore((state) => state.activityInputs);
  const greenPoints = useAppStore((state) => state.greenPoints);
  const anonymousProfile = useAppStore((state) => state.anonymousProfile);
  const userProfile = useAppStore((state) => state.userProfile);
  const selectChallenge = useAppStore((state) => state.selectChallenge);
  const completedChallengeIds = useMemo(
    () => getCompletedChallengeIds(challengeProgress),
    [challengeProgress],
  );
  const activeChallenge =
    activeChallengeId &&
    !completedChallengeIds.includes(activeChallengeId)
      ? CHALLENGES.find((challenge) => challenge.id === activeChallengeId) ?? null
      : null;
  const progress = activeChallenge
    ? challengeProgress[activeChallenge.id]?.progressCount ?? 0
    : 0;
  const initialRecommendations = useMemo(
    () =>
      getChallengeRecommendations({
        answers,
        activeChallengeId: activeChallenge?.id ?? null,
        completedChallengeIds,
        activityInputs,
        lifestyleQuestionnaire,
      }),
    [answers, activeChallenge?.id, completedChallengeIds, activityInputs, lifestyleQuestionnaire],
  );
  const [recommendations, setRecommendations] = useState(initialRecommendations);

  useEffect(() => {
    let cancelled = false;
    setRecommendations(initialRecommendations);
    getRecommendedChallengesForApp({
      answers,
      activeChallengeId: activeChallenge?.id ?? null,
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
    activeChallenge?.id,
    completedChallengeIds,
    activityInputs,
    lifestyleQuestionnaire,
  ]);

  const featuredChallenge = activeChallenge ?? recommendations[0]?.challenge ?? CHALLENGES[0];

  function openChallenge(id: string) {
    selectChallenge(id);
    router.push({ pathname: "/details/[id]", params: { id } });
  }

  return (
    <RouteLayout screen="home" dark={false} showTabs>
      <HomeScreen
        activeChallenge={activeChallenge}
        featuredChallenge={featuredChallenge}
        progress={progress}
        completedCount={completedChallengeIds.length}
        greenPoints={greenPoints}
        anonymousProfile={anonymousProfile}
        userProfile={userProfile}
        recommendations={recommendations}
        onContinue={() => router.push("/active")}
        onOpenChallenge={openChallenge}
        onLibrary={() => router.push("/library")}
        onOpenProfile={() => router.push("/profile")}
      />
    </RouteLayout>
  );
}
