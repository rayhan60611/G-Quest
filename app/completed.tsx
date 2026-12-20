import { variant } from "@/lib/rounds";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { CompletedScreen } from "@/components/nova/Screens";
import { CHALLENGES } from "@/lib/challenges";
import { getDisplayProgress, getLocalDateKey, isCurrentCompletion } from "@/lib/participation";
import { useRecommendations } from "@/store/useRecommendations";
import { useAppStore } from "@/store/useAppStore";

export default function CompletedRoute() {
  const { participationId } = useLocalSearchParams<{ participationId?: string }>();
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const greenPoints = useAppStore((state) => state.greenPoints);
  const estimate = useAppStore((state) => state.carbonEstimate);
  const [nextRecommendation] = useRecommendations();
  const base = CHALLENGES.find((item) => item.id === activeChallengeId);
  const challenge = base && variant(base, challengeProgress[base.id]?.variantId);
  if (!challenge) return <Redirect href="/recommendations" />;
  const progress = challengeProgress[challenge.id];
  if (!isCurrentCompletion(progress, challenge, participationId, getLocalDateKey())) {
    return <Redirect href="/recommendations" />;
  }

  return (
    <RouteLayout screen="completed" dark showTabs>
      <CompletedScreen
        challenge={challenge}
        progress={getDisplayProgress(progress?.progressCount ?? 0, challenge.targetCount)}
        pointsAwarded={progress?.pointsAwarded ?? 0}
        greenPoints={greenPoints}
        estimate={estimate}
        nextRecommendation={nextRecommendation}
        onNext={() => router.replace(nextRecommendation ? "/recommendations" : "/assessment")}
      />
    </RouteLayout>
  );
}
