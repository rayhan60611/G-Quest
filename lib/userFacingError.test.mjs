import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { UserFacingError, describeError } from "./userFacingError.ts";

const fallback = "Your profile could not be saved. Please try again.";

test("only a user-facing message is shown; technical errors use the fixed fallback", () => {
  assert.equal(describeError(new UserFacingError("Photo access is needed."), fallback), "Photo access is needed.");
  for (const technical of [
    new Error("SQLITE_ERROR: no such table: app_profile at /data/user/0/greenquest.db"),
    new TypeError("Cannot read properties of undefined"),
    "UPDATE app_profile SET name = ?",
    null,
    new UserFacingError("  "),
  ]) assert.equal(describeError(technical, fallback), fallback);
});

test("profile screens show fixed or user-facing text, never a raw error message", () => {
  const screens = readFileSync(new URL("../components/nova/Screens.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(screens, /(photoError|saveError)\.message/);
  assert.match(screens, /describeError\(photoError,/);
  assert.match(screens, /describeError\(saveError,/);
  const photo = readFileSync(new URL("./profilePhoto.ts", import.meta.url), "utf8");
  assert.equal((photo.match(/throw new UserFacingError\(/g) ?? []).length, 3);
  assert.doesNotMatch(photo, /throw new Error\(/);
});
