import { variant } from "@/lib/rounds";
import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { HomeScreen } from "@/components/nova/Screens";
import { challengeForLink } from "@/lib/challenges";
import {
  getDisplayProgress,
  getLocalDateKey,
  resolveTodayStatus,
} from "@/lib/participation";
import { useOfferedDeck } from "@/store/useOfferedDeck";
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
  const base = activeChallengeId && challengeForLink(activeChallengeId);
  const activeChallenge =
    base && (activeStatus === "Joined" || activeStatus === "In Progress")
      ? variant(base, challengeProgress[base.id]?.variantId)
      : null;
  const progress = activeChallenge
    ? getDisplayProgress(
        challengeProgress[activeChallenge.id]?.progressCount ?? 0,
        activeChallenge.targetCount,
      )
    : 0;
  const { recommendations, message } = useOfferedDeck();

  const displayed = useAppStore(state => state.displayed);
  async function openChallenge(id: string) {
    const match = recommendations.find(item => item.challenge.id === id);
    const opportunity = match ? await displayed(match).catch(() => null) : null;
    selectChallenge(id, opportunity);
    router.push({ pathname: "/details/[id]", params: match ? { id, recommended: "1", variant: match.challenge.variantId } : { id } });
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
        roundMessage={message}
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
