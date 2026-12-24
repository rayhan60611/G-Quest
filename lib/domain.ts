import type { ActivityInputs } from "@/lib/carbonCalculator";
import type { ChallengeCategory } from "@/lib/challenges";
import type { AnonymousProfile } from "@/lib/anonymousProfile";
import type { PointsTransaction } from "@/lib/points";
import type { UserProfile } from "@/lib/userProfile";

/** Stored participation states. "Available" is derived and never stored. */
export type ParticipationStatus = "Joined" | "In Progress" | "Completed";

export type ChallengeActivity = {
  id: string;
  challengeId: string;
  /** Null for activity recorded before participations existed. */
  participationId: string | null;
  label: string;
  category: ChallengeCategory;
  day: string;
  createdAt: string;
  pointsAwarded: number;
};

/** One participation: a challenge on a single local calendar day. */
export type ChallengeProgress = {
  variantId?: string;
  challengeId: string;
  participationId: string;
  /** Local calendar date (YYYY-MM-DD) the participation belongs to. */
  participationDate: string;
  status: ParticipationStatus;
  progressCount: number;
  pointsAwarded: number;
  /** When the challenge was joined. */
  startedAt: string;
  completedAt: string | null;
};

export type PersistedAppData = {
  rounds: import("./rounds").Round[];
  anonymousProfile: AnonymousProfile;
  userProfile: UserProfile;
  assessmentStep: number;
  answers: Record<number, string>;
  /** Untrusted JSON. Decode by version before exposing to consumers. */
  lifestyleQuestionnaire: unknown;
  hasCompletedOnboarding: boolean;
  activityInputs: ActivityInputs | null;
  activeChallengeId: string | null;
  /** Latest participation per challenge (today's, if one exists). */
  challengeProgress: Record<string, ChallengeProgress>;
  activities: ChallengeActivity[];
  greenPoints: number;
  /**
   * Every recorded GreenPoints award (green_points_transaction), newest first,
   * including awards copied from legacy challenge progress during migration.
   */
  pointsTransactions: PointsTransaction[];
  /** Total completed participations, including repeats on different days. */
  completedCount: number;
};
