import test from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, challengeForLink } from "./challenges.ts";

test("each valid link selects its exact quest", () => {
  for (const item of CHALLENGES) assert.equal(challengeForLink(item.id), item);
});
test("missing and unknown IDs never select a fallback quest", () => {
  for (const id of [undefined,null,"","unknown","constructor",[CHALLENGES[0].id]])
    assert.equal(challengeForLink(id), undefined);
});

import { isCurrentCompletion } from "./participation.ts";

test("completion requires today's matching persisted participation and completed goal", () => {
  const challenge = CHALLENGES[0];
  const today = "2026-12-18";
  const row = {
    challengeId: challenge.id, participationId: "p1", participationDate: today,
    status: "Completed", progressCount: challenge.targetCount, completedAt: "2026-12-18T12:00:00",
  };
  const valid = (record, id) => isCurrentCompletion(record, challenge, id, today);
  assert.equal(valid(row, "p1"), true);
  assert.equal(valid(undefined, "p1"), false);
  assert.equal(valid(row, undefined), false);
  assert.equal(valid(row, "other"), false);
  for (const change of [
    { status: "Joined" }, { status: "In Progress" }, { progressCount: 0 },
    { completedAt: null }, { completedAt: "invalid" }, { completedAt: "2026-12-17T12:00:00" },
    { participationDate: "2026-12-17" }, { challengeId: "other" },
  ]) assert.equal(valid({ ...row, ...change }, "p1"), false);
});
