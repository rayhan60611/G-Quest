// Native (Android/iOS) build: the database file is owned by this app process,
// so no cross-tab ownership is needed. The web build lives in
// databaseOwnership.web.ts and exposes the same API.

export class DatabaseInUseError extends Error {
  constructor() {
    super("GreenQuest is already open in another tab.");
    this.name = "DatabaseInUseError";
  }
}

export const DATABASE_IN_USE_MESSAGE =
  "GreenQuest is already open in another tab. Close the other tab, then press Retry.";

export async function acquireDatabaseOwnership(): Promise<void> {}

export function releaseDatabaseOwnership(): void {}
