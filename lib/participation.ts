import type { ParticipationStatus } from "./domain";

/**
 * Pure participation rules (GQUEST-32 / GQUEST-48). No storage access, so the
 * state machine, daily reset and duplicate-reward rules can be unit-tested.
 *
 * Flow: Available -> Joined -> In Progress -> Completed.
 * "Available" is derived (no participation exists for the local date).
 */
export type ChallengeStatus = "Available" | ParticipationStatus;

const TRANSITIONS: Record<ChallengeStatus, readonly ChallengeStatus[]> = {
  Available: ["Joined"],
  Joined: ["In Progress"],
  "In Progress": ["Completed"],
  Completed: [],
};

export function isParticipationStatus(value: unknown): value is ParticipationStatus {
  return value === "Joined" || value === "In Progress" || value === "Completed";
}

export function canTransition(from: ChallengeStatus, to: ChallengeStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Every accepted challenge has a seven-day completion period. */
export const CHALLENGE_PERIOD_DAYS = 7;

/** Deadline (ISO UTC) for a challenge accepted at the given ISO time. */
export function challengeDeadline(acceptedAtIso: string): string {
  const accepted = new Date(acceptedAtIso);
  if (Number.isNaN(accepted.getTime())) throw new Error("Invalid acceptance time.");
  return new Date(accepted.getTime() + CHALLENGE_PERIOD_DAYS * 86_400_000).toISOString();
}

/** True once the deadline has passed. The deadline instant itself is expired. */
export function isPastDeadline(deadlineIso: string | null | undefined, now: Date): boolean {
  return !!deadlineIso && deadlineIso <= now.toISOString();
}

/** Local calendar date of the device as YYYY-MM-DD (not UTC). */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

type TodayCandidate = {
  participationDate: string;
  status: ParticipationStatus;
  completedDate?: string | null;
  deadlineAt?: string | null;
  failedAt?: string | null;
};

/**
 * Status of a challenge today, from its newest attempt. An attempt that is still
 * open (not completed, not failed, deadline not passed) keeps its status on every
 * day of its seven-day period. A completed attempt counts only on the local day it
 * was completed, so earlier completions stay as history and the challenge can be
 * repeated on a later day. A failed or expired attempt is Available again (retry).
 */
export function resolveTodayStatus(
  progress: TodayCandidate | null | undefined,
  todayKey: string,
  now: Date = new Date(),
): ChallengeStatus {
  if (!progress || progress.failedAt) return "Available";
  if (progress.status === "Completed") {
    return (progress.completedDate ?? progress.participationDate) === todayKey
      ? "Completed" : "Available";
  }
  return isPastDeadline(progress.deadlineAt, now) ? "Available" : progress.status;
}

/** Challenge ids completed on the given local date. */
export function getCompletedTodayIds(
  progressByChallenge: Record<string, TodayCandidate & { challengeId: string }>,
  todayKey: string,
): string[] {
  return Object.values(progressByChallenge)
    .filter(
      (record) =>
        record.status === "Completed" &&
        (record.completedDate ?? record.participationDate) === todayKey,
    )
    .map((record) => record.challengeId);
}

export type JoinPlan = "create" | "reuse" | "reject-completed";

/** An attempt is open until it is completed, failed or past its deadline. */
export function isOpenAttempt(
  attempt: { status: ParticipationStatus; failedAt: string | null; deadlineAt: string | null } | null | undefined,
  now: Date,
): boolean {
  return !!attempt && !attempt.failedAt && attempt.status !== "Completed" &&
    !isPastDeadline(attempt.deadlineAt, now);
}

/**
 * What accepting a challenge does. An open attempt is reused on any day, so a
 * second open attempt can never be created. Otherwise a challenge already completed
 * today cannot be accepted again; after a completion on an earlier day, a failure
 * or an expiry, a new attempt is created and the old row is kept as history.
 */
export function planAttempt(
  newest: { status: ParticipationStatus; failedAt: string | null; deadlineAt: string | null } | null,
  completedToday: boolean,
  now: Date,
): JoinPlan {
  if (isOpenAttempt(newest, now)) return "reuse";
  return completedToday ? "reject-completed" : "create";
}

/** What joining does, given today's participation status (null when none). */
export function planJoin(todayStatus: ParticipationStatus | null): JoinPlan {
  if (todayStatus === null) {
    return "create";
  }
  return todayStatus === "Completed" ? "reject-completed" : "reuse";
}

export type CheckInOutcome =
  | {
      accepted: true;
      status: ParticipationStatus;
      progressCount: number;
      completed: boolean;
      pointsToAward: number;
    }
  | { accepted: false; reason: "not-started" | "already-completed" };

/**
 * Applies one self-reported check-in. Only an In Progress participation can
 * accept it. The check-in that reaches the target completes the participation
 * and is the only one that awards points. A count already at or above the
 * target (a migrated record) completes without being incremented further.
 */
export function applyCheckIn(
  current: { status: ChallengeStatus; progressCount: number },
  targetCount: number,
  rewardPoints: number,
): CheckInOutcome {
  if (!Number.isSafeInteger(targetCount) || targetCount < 1) {
    throw new Error("A challenge target must be a positive whole number.");
  }
  if (current.status === "Completed") {
    return { accepted: false, reason: "already-completed" };
  }
  if (current.status !== "In Progress") {
    return { accepted: false, reason: "not-started" };
  }

  if (!Number.isSafeInteger(current.progressCount) || current.progressCount < 0) {
    throw new Error("Invalid saved progress count.");
  }
  if (!Number.isSafeInteger(rewardPoints) || rewardPoints <= 0) {
    throw new Error("Invalid challenge reward.");
  }
  const progressCount =
    current.progressCount >= targetCount
      ? current.progressCount
      : current.progressCount + 1;
  const completed = progressCount >= targetCount;
  return {
    accepted: true,
    status: completed ? "Completed" : "In Progress",
    progressCount,
    completed,
    pointsToAward: completed ? rewardPoints : 0,
  };
}

/** Progress as a percentage, never above 100. */
export function getProgressPercent(progressCount: number, targetCount: number): number {
  if (targetCount <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((progressCount / targetCount) * 100)));
}

/** Progress count for display, never above the target. */
export function getDisplayProgress(progressCount: number, targetCount: number): number {
  return Math.min(Math.max(progressCount, 0), targetCount);
}

export type LegacyProgress = {
  progress_count: number;
  points_awarded: number;
  started_at: string;
  completed_at: string | null;
};

export type MigratedParticipation = {
  status: ParticipationStatus;
  participationDate: string;
  progressCount: number;
  awardedPoints: number;
  joinedAt: string;
  completedAt: string | null;
};

/**
 * Maps a pre-participation challenge_progress row. It never completes a record
 * or changes points: only a row that was already completed becomes Completed,
 * and the status of an incomplete row does not depend on the challenge target.
 */
export function mapLegacyProgress(row: LegacyProgress): MigratedParticipation {
  const status: ParticipationStatus = row.completed_at
    ? "Completed"
    : row.progress_count > 0
      ? "In Progress"
      : "Joined";
  const dateSource = new Date(row.completed_at ?? row.started_at);
  if (Number.isNaN(dateSource.getTime())) {
    throw new Error("Saved challenge progress has an invalid date and was not migrated.");
  }

  return {
    status,
    participationDate: getLocalDateKey(dateSource),
    progressCount: row.progress_count,
    awardedPoints: row.points_awarded,
    joinedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

/** The receipt must identify the committed check-in for today's active quest. */
export function isCurrentCompletion(
  row: import("./domain").ChallengeProgress | undefined,
  challenge: Pick<import("./challenges").Challenge, "id" | "targetCount">,
  participationId: unknown,
  today: string,
): boolean {
  if (!row || !row.completedAt || !row.participationId) return false;
  return row.challengeId === challenge.id && row.participationId === participationId &&
    resolveTodayStatus(row, today) === "Completed" &&
    Number.isSafeInteger(row.progressCount) && row.progressCount >= challenge.targetCount &&
    getLocalDateKey(new Date(row.completedAt)) === today;
}
