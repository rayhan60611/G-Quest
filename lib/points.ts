import type { Challenge } from "./challenges";

/**
 * GreenPoints rules (GQUEST-34). Pure functions only: no React Native, Expo or
 * database access, so the reward, ledger and duplicate-event rules can be
 * unit-tested directly.
 *
 * This module decides how many points a challenge is worth and keeps the
 * stored total honest against the ledger. It does not decide when a challenge
 * is completed; that stays with the challenge progress / participation logic.
 *
 * GreenPoints reward self-reported participation. They are not a measure of
 * environmental savings.
 */

/**
 * One GreenPoints award, as recorded in the points ledger. The fields mirror
 * the planned `green_points_transaction` table (one row per completed
 * participation).
 */
export type PointsTransaction = {
  transactionId: string;
  participationId: string;
  points: number;
  reason: string;
  /** ISO 8601 timestamp of the award. */
  awardedAt: string;
};

export type RewardCatalogValidation =
  | { valid: true }
  | { valid: false; invalidChallengeIds: string[] };

export type BalanceReconciliation = {
  /** True when the stored total equals the ledger total. */
  consistent: boolean;
  /** The total the ledger supports: the sum of every recorded award. */
  expectedTotal: number;
  storedTotal: number;
  /** storedTotal - expectedTotal: positive when the stored total is too high. */
  drift: number;
};

/** A GreenPoints amount must be a positive whole number. */
export function isValidRewardPoints(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/**
 * The GreenPoints awarded for completing a challenge. Throws instead of
 * awarding a zero, negative, fractional or non-numeric amount.
 */
export function getChallengeReward(
  challenge: Pick<Challenge, "id" | "greenPoints">,
): number {
  if (!isValidRewardPoints(challenge.greenPoints)) {
    throw new Error(
      `Challenge "${challenge.id}" has an invalid GreenPoints reward: ${String(challenge.greenPoints)}. ` +
        "Rewards must be positive whole numbers.",
    );
  }
  return challenge.greenPoints;
}

/**
 * Checks every challenge's reward at once and reports all invalid ones, so a
 * bad catalog entry is found in one pass rather than at its first completion.
 */
export function validateRewardCatalog(
  challenges: readonly Pick<Challenge, "id" | "greenPoints">[],
): RewardCatalogValidation {
  const invalidChallengeIds = challenges
    .filter((challenge) => !isValidRewardPoints(challenge.greenPoints))
    .map((challenge) => challenge.id);

  return invalidChallengeIds.length === 0
    ? { valid: true }
    : { valid: false, invalidChallengeIds };
}

/**
 * Total GreenPoints recorded in the ledger. Every entry must be a positive
 * whole number: a damaged entry throws rather than silently skewing the total.
 */
export function sumLedger(
  entries: readonly Pick<PointsTransaction, "points">[],
): number {
  let total = 0;
  for (const [index, entry] of entries.entries()) {
    if (!isValidRewardPoints(entry.points)) {
      throw new Error(
        `GreenPoints ledger entry ${index} has an invalid amount: ${String(entry.points)}.`,
      );
    }
    total += entry.points;
  }

  if (!Number.isSafeInteger(total)) {
    throw new Error("The GreenPoints ledger total is too large to represent exactly.");
  }
  return total;
}

/**
 * Compares the stored GreenPoints total with the ledger. The ledger is the
 * source of truth; the caller decides how to correct an inconsistent total.
 * Zero is a valid total. Throws when the stored total is negative, fractional,
 * non-numeric or beyond the safe integer range, because no meaningful drift
 * can be calculated from it.
 */
export function reconcileBalance(
  storedTotal: number,
  entries: readonly Pick<PointsTransaction, "points">[],
): BalanceReconciliation {
  if (!Number.isSafeInteger(storedTotal) || storedTotal < 0) {
    throw new Error(
      `The stored GreenPoints total must be a whole number of 0 or more: ${String(storedTotal)}.`,
    );
  }

  const expectedTotal = sumLedger(entries);
  const drift = storedTotal - expectedTotal;
  return {
    consistent: drift === 0,
    expectedTotal,
    storedTotal,
    drift,
  };
}

type RandomUuidSource = { randomUUID?: () => string };

let fallbackSequence = 0;

/**
 * Creates a unique ID for one check-in attempt. Reuse the same ID when the
 * same attempt is retried, so the retry can be recognised as a duplicate.
 *
 * Pass `randomUUID` to supply a generator explicitly (for example
 * `Crypto.randomUUID` from expo-crypto, or a fixed generator in tests).
 * Otherwise the standard Web Crypto `crypto.randomUUID()` is used when the
 * runtime provides it (Node.js, and web in a secure context). Where it is not
 * available, the ID combines the time, a per-session sequence number and a
 * random suffix. That is unique for local duplicate detection on one device,
 * but it is not cryptographically random.
 */
export function createCheckInEventId(randomUUID?: () => string): string {
  const webCrypto = (globalThis as { crypto?: RandomUuidSource }).crypto;
  // Call randomUUID on the crypto object itself: Web Crypto methods need it as
  // their receiver.
  const id = randomUUID
    ? randomUUID()
    : typeof webCrypto?.randomUUID === "function"
      ? webCrypto.randomUUID()
      : null;

  if (id !== null) {
    if (typeof id !== "string" || id.length === 0) {
      throw new Error("The check-in event ID generator returned an empty value.");
    }
    return id;
  }

  fallbackSequence += 1;
  const random = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return `evt-${Date.now().toString(36)}-${fallbackSequence.toString(36)}-${random}`;
}

function isReadonlyStringArray(
  value: ReadonlySet<string> | readonly string[],
): value is readonly string[] {
  return Array.isArray(value);
}

/**
 * True when this check-in event ID has already been processed. Accepts a
 * readonly array or any ReadonlySet implementation: anything that is not an
 * array is queried through its `has` method, so the set does not need to be a
 * native JavaScript Set.
 */
export function hasProcessedEvent(
  processedIds: ReadonlySet<string> | readonly string[],
  eventId: string,
): boolean {
  return isReadonlyStringArray(processedIds)
    ? processedIds.includes(eventId)
    : processedIds.has(eventId);
}

/**
 * The reward still to be earned: the challenge's GreenPoints while its target
 * has not been reached, and 0 once it has. A challenge is complete when
 * `progressCount >= targetCount`, the same rule used when check-ins are saved.
 * The reward is validated first, so an invalid reward throws even for a
 * completed challenge instead of being hidden behind a 0.
 */
export function getPendingReward(
  challenge: Pick<Challenge, "id" | "greenPoints" | "targetCount">,
  progressCount: number,
): number {
  if (!Number.isSafeInteger(challenge.targetCount) || challenge.targetCount < 1) {
    throw new Error(
      `Challenge "${challenge.id}" has an invalid target: ${String(challenge.targetCount)}.`,
    );
  }
  if (!Number.isSafeInteger(progressCount) || progressCount < 0) {
    throw new Error(
      `Progress for challenge "${challenge.id}" must be a whole number of 0 or more: ${String(progressCount)}.`,
    );
  }

  const reward = getChallengeReward(challenge);
  return progressCount >= challenge.targetCount ? 0 : reward;
}
