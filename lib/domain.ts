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

/**
 * One attempt at a challenge. It starts when the challenge is accepted and stays
 * open until it is completed or its seven-day deadline passes (it can span days).
 */
export type ChallengeProgress = {
  variantId?: string;
  challengeId: string;
  participationId: string;
  /** Local calendar date (YYYY-MM-DD) the attempt was accepted. */
  participationDate: string;
  status: ParticipationStatus;
  progressCount: number;
  pointsAwarded: number;
  /** When the challenge was joined. */
  startedAt: string;
  completedAt: string | null;
  /** Local date the attempt was completed; set only when Completed. */
  completedDate?: string | null;
  /** Seven days after acceptance. */
  deadlineAt?: string | null;
  /** Set once when the deadline passed without completion. */
  failedAt?: string | null;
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
  /** Newest attempt per challenge. Use resolveTodayStatus for what to show today. */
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
