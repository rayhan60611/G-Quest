import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { HomeScreen } from "@/components/nova/Screens";
import { CHALLENGES } from "@/lib/challenges";
import {
  getDisplayProgress,
  getLocalDateKey,
  resolveTodayStatus,
} from "@/lib/participation";
import { useRecommendations } from "@/store/useRecommendations";
import { useAppStore } from "@/store/useAppStore";

export default function HomeRoute() {
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const greenPoints = useAppStore((state) => state.greenPoints);
  const pointsTransactions = useAppStore((state) => state.pointsTransactions);
  const completedCount = useAppStore((state) => state.completedCount);
  const anonymousProfile = useAppStore((state) => state.anonymousProfile);
  const userProfile = useAppStore((state) => state.userProfile);
  const selectChallenge = useAppStore((state) => state.selectChallenge);
  const todayKey = getLocalDateKey();
  const activeStatus = activeChallengeId
    ? resolveTodayStatus(challengeProgress[activeChallengeId], todayKey)
    : "Available";
  const activeChallenge =
    activeChallengeId && (activeStatus === "Joined" || activeStatus === "In Progress")
      ? CHALLENGES.find((challenge) => challenge.id === activeChallengeId) ?? null
      : null;
  const progress = activeChallenge
    ? getDisplayProgress(
        challengeProgress[activeChallenge.id]?.progressCount ?? 0,
        activeChallenge.targetCount,
      )
    : 0;
  const recommendations = useRecommendations();

  const displayed = useAppStore(state => state.displayed);
  async function openChallenge(id: string) {
    const match = recommendations.find(item => item.challenge.id === id);
    const opportunity = match ? await displayed(match).catch(() => null) : null;
    selectChallenge(id, opportunity);
    router.push({ pathname: "/details/[id]", params: opportunity ? { id, recommended: "1" } : { id } });
  }

  return (
    <RouteLayout screen="home" dark={false} showTabs>
      <HomeScreen
        activeChallenge={activeChallenge}
        progress={progress}
        completedCount={completedCount}
        greenPoints={greenPoints}
        pointsTransactions={pointsTransactions}
        anonymousProfile={anonymousProfile}
        userProfile={userProfile}
        recommendations={recommendations}
        onContinue={() => router.push("/active")}
        onOpenChallenge={openChallenge}
        onReview={() => router.push("/assessment")}
        onRecommendations={() => router.push("/recommendations")}
        onLibrary={() => router.push("/library")}
        onOpenProfile={() => router.push("/profile")}
      />
    </RouteLayout>
  );
}
