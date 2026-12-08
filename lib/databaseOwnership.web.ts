// Web build: expo-sqlite keeps the database in OPFS through exclusive sync
// access handles, so only one tab per origin can open it. A Web Lock makes the
// first tab the owner; other tabs find that out before they touch SQLite.

export class DatabaseInUseError extends Error {
  constructor() {
    super("GreenQuest is already open in another tab.");
    this.name = "DatabaseInUseError";
  }
}

export const DATABASE_IN_USE_MESSAGE =
  "GreenQuest is already open in another tab. Close the other tab, then press Retry.";

const LOCK_NAME = "greenquest-database-owner";
// A reloaded tab can start before the browser has released the previous
// document's lock, so wait briefly before deciding another tab owns it.
const LOCK_WAIT_MS = 3000;

type LockManagerLike = {
  request(
    name: string,
    options: { mode: "exclusive"; signal: AbortSignal },
    callback: () => Promise<void>,
  ): Promise<unknown>;
};

let owned = false;
let releaseLock: (() => void) | undefined;
let pending: Promise<void> | undefined;

function getLockManager(): LockManagerLike | undefined {
  const nav = (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator;
  return nav?.locks;
}

function requestOwnership(locks: LockManagerLike): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOCK_WAIT_MS);

    locks
      .request(LOCK_NAME, { mode: "exclusive", signal: controller.signal }, () => {
        clearTimeout(timer);
        owned = true;
        resolve();
        // Keep the lock until releaseDatabaseOwnership() runs, or until the
        // browser drops it when this document is closed, reloaded or crashes.
        return new Promise<void>((release) => {
          releaseLock = release;
        });
      })
      .catch((error: unknown) => {
        clearTimeout(timer);
        const aborted = error instanceof Error && error.name === "AbortError";
        reject(aborted ? new DatabaseInUseError() : error);
      });
  });
}

export async function acquireDatabaseOwnership(): Promise<void> {
  if (owned) {
    return;
  }
  const locks = getLockManager();
  if (!locks) {
    // No Web Locks support: keep the previous behaviour.
    return;
  }
  if (!pending) {
    pending = requestOwnership(locks).finally(() => {
      pending = undefined;
    });
  }
  await pending;
}

// Only called when database initialization fails; while SQLite stays open the
// lock is intentionally never released.
export function releaseDatabaseOwnership(): void {
  const release = releaseLock;
  releaseLock = undefined;
  owned = false;
  release?.();
}
