import { variant } from "@/lib/rounds";
import { useState } from "react";
import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import {
  ActiveProgressScreen,
  EmptyActiveQuestScreen,
} from "@/components/nova/Screens";
import { challengeForLink } from "@/lib/challenges";
import { useParticipationDate } from "@/store/useParticipationDate";
import { resolveTodayStatus } from "@/lib/participation";
import { useAppStore } from "@/store/useAppStore";

export default function ActiveProgressRoute() {
  const [error, setError] = useState<string | null>(null);
  const activeChallengeId = useAppStore((state) => state.activeChallengeId);
  const challengeProgress = useAppStore((state) => state.challengeProgress);
  const activities = useAppStore((state) => state.activities);
  const startChallenge = useAppStore((state) => state.startChallenge);
  const logActivity = useAppStore((state) => state.logActivity);
  const base = activeChallengeId && challengeForLink(activeChallengeId);
  const challenge = base
    ? variant(base, challengeProgress[base.id]?.variantId)
    : null;
  const progressRecord = challenge
    ? challengeProgress[challenge.id] ?? null
    : null;
  const status = resolveTodayStatus(progressRecord, useParticipationDate());
  const progress = progressRecord?.progressCount ?? 0;
  const challengeActivities = progressRecord
    ? activities.filter(
        (activity) => activity.participationId === progressRecord.participationId,
      )
    : [];

  async function start() {
    if (!challenge) {
      return;
    }
    setError(null);
    try {
      await startChallenge(challenge.id);
    } catch (startError) {
      console.error("Could not start the challenge.", startError);
      setError("This quest could not be started. Please try again.");
    }
  }

  async function logAndContinue() {
    setError(null);
    try {
      const result = await logActivity(progressRecord);
      if (result.logged && result.progress.completedAt) {
        router.replace({ pathname: "/completed", params: { participationId: result.progress.participationId } });
      }
    } catch (logError) {
      console.error("Could not save the challenge check-in.", logError);
      setError("Your check-in could not be saved. Please try again.");
    }
  }

  if (!challenge || (status !== "Joined" && status !== "In Progress")) {
    return (
      <RouteLayout screen="active" dark showTabs>
        <EmptyActiveQuestScreen onExplore={() => router.push("/recommendations")} />
      </RouteLayout>
    );
  }

  return (
    <RouteLayout screen="active" dark showTabs>
      <ActiveProgressScreen
        challenge={challenge}
        status={status}
        progress={progress}
        activities={challengeActivities}
        error={error}
        onStart={start}
        onLog={logAndContinue}
      />
    </RouteLayout>
  );
}
