/** An error whose message was written for the user and is safe to display. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

/**
 * The text to show for a failure. Only a UserFacingError's own message is shown.
 * Any other error (database, native module, unexpected exception) may contain SQL,
 * file paths or internal details, so a fixed fallback is shown instead.
 */
export function describeError(error: unknown, fallback: string): string {
  return error instanceof UserFacingError && error.message.trim() !== ""
    ? error.message
    : fallback;
}
