import { variant } from "@/lib/rounds";
import { useRecommendations } from "@/store/useRecommendations";
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { ChallengeDetailsScreen } from "@/components/nova/Screens";
import QuestNotFound from "./index";
import { challengeForLink } from "@/lib/challenges";
import { useParticipationDate } from "@/store/useParticipationDate";
import { resolveTodayStatus } from "@/lib/participation";
import { useAppStore } from "@/store/useAppStore";

export default function ChallengeDetailsRoute() {
  const { id, recommended, variant: offered } = useLocalSearchParams<{ id: string; recommended?: string; variant?: string }>();
  const opportunity = useAppStore(state => recommended === "1" && state.selectedChallengeId === id
    ? state.selectedOpportunity : null);
  const base = challengeForLink(id);
  const joinChallenge = useAppStore((state) => state.joinChallenge);
  const progress = useAppStore((state) => base ? state.challengeProgress[base.id] : undefined);
  const status = resolveTodayStatus(progress, useParticipationDate());
  const match = useRecommendations().find(r => r.challenge.id === id && r.challenge.variantId === offered);
  const challenge = status !== "Available" && base ? variant(base, progress?.variantId)
    : recommended === "1" && offered ? match?.challenge : base;
  const [error, setError] = useState<string | null>(null);

  async function joinOrResume() {
    if (!challenge) return;
    setError(null);
    try {
      await joinChallenge(challenge.id, opportunity ?? undefined, challenge.variantId);
      router.replace("/active");
    } catch (joinError) {
      console.error("Could not join the selected challenge.", joinError);
      setError("This quest could not be started. Please try again.");
    }
  }

  function goBack() {
    // After a reload or a direct link this screen can be the first in the
    // stack, so there is nothing to go back to: open Explore instead.
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/recommendations");
    }
  }

  if (!challenge) return <QuestNotFound />;

  return (
    <RouteLayout screen="details" dark={false}>
      <ChallengeDetailsScreen
        challenge={challenge}
        isResuming={status === "Joined" || status === "In Progress"}
        isCompleted={status === "Completed"}
        error={error}
        onBack={goBack}
        onJoin={joinOrResume}
      />
    </RouteLayout>
  );
}
