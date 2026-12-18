import { Redirect, router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { CompletedScreen } from "@/components/nova/Screens";
import { CHALLENGES } from "@/lib/challenges";
import { calculateCarbonEstimate } from "@/lib/carbonCalculator";
import { getDisplayProgress } from "@/lib/participation";
import { useRecommendations } from "@/store/useRecommendations";
import { useAppStore } from "@/store/useAppStore";

export default function CompletedRoute() {
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const greenPoints = useAppStore((state) => state.greenPoints);
  const activityInputs = useAppStore((state) => state.activityInputs);
  const [nextRecommendation] = useRecommendations();
  const challenge = CHALLENGES.find((item) => item.id === activeChallengeId);
  if (!challenge) return <Redirect href="/recommendations" />;
  const progress = challengeProgress[challenge.id];
  const estimate = activityInputs
    ? calculateCarbonEstimate(activityInputs)
    : null;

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
