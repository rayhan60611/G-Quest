import assert from "node:assert/strict";
import test from "node:test";

import {
  applyCheckIn,
  canTransition,
  getCompletedTodayIds,
  getDisplayProgress,
  getLocalDateKey,
  getProgressPercent,
  mapLegacyProgress,
  planAttempt,
  planJoin,
  resolveTodayStatus,
} from "./participation.ts";
import { CHALLENGES } from "./challenges.ts";

const STATUSES = ["Available", "Joined", "In Progress", "Completed"];

// ---- State transitions -----------------------------------------------------

test("allows the normal flow Available -> Joined -> In Progress -> Completed", () => {
  assert.equal(canTransition("Available", "Joined"), true);
  assert.equal(canTransition("Joined", "In Progress"), true);
  assert.equal(canTransition("In Progress", "Completed"), true);
});

test("rejects every other transition, including completing directly from Joined", () => {
  const allowed = new Set([
    "Available>Joined",
    "Joined>In Progress",
    "In Progress>Completed",
  ]);
  for (const from of STATUSES) {
    for (const to of STATUSES) {
      assert.equal(
        canTransition(from, to),
        allowed.has(`${from}>${to}`),
        `${from} -> ${to}`,
      );
    }
  }
  assert.equal(canTransition("Joined", "Completed"), false);
  assert.equal(canTransition("Available", "Completed"), false);
  assert.equal(canTransition("In Progress", "Joined"), false);
  assert.equal(canTransition("Completed", "In Progress"), false);
});

// ---- Check-ins, completion and duplicate points ----------------------------

test("a check-in cannot complete a challenge that is only Joined or Available", () => {
  for (const status of ["Available", "Joined"]) {
    const outcome = applyCheckIn({ status, progressCount: 0 }, 1, 30);
    assert.deepEqual(outcome, { accepted: false, reason: "not-started" });
  }
});

test("a single-target challenge completes on the first check-in and awards points once", () => {
  const outcome = applyCheckIn({ status: "In Progress", progressCount: 0 }, 1, 30);
  assert.deepEqual(outcome, {
    accepted: true,
    status: "Completed",
    progressCount: 1,
    completed: true,
    pointsToAward: 30,
  });
});

test("a multi-check-in target stays In Progress without points until the last check-in", () => {
  const first = applyCheckIn({ status: "In Progress", progressCount: 0 }, 3, 30);
  assert.equal(first.accepted && first.status, "In Progress");
  assert.equal(first.accepted && first.pointsToAward, 0);

  const second = applyCheckIn({ status: "In Progress", progressCount: 1 }, 3, 30);
  assert.equal(second.accepted && second.completed, false);
  assert.equal(second.accepted && second.pointsToAward, 0);

  const last = applyCheckIn({ status: "In Progress", progressCount: 2 }, 3, 30);
  assert.equal(last.accepted && last.status, "Completed");
  assert.equal(last.accepted && last.pointsToAward, 30);
});

test("repeated check-ins award points exactly once", () => {
  let state = { status: "In Progress", progressCount: 0 };
  let totalPoints = 0;
  let accepted = 0;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const outcome = applyCheckIn(state, 1, 30);
    if (outcome.accepted) {
      accepted += 1;
      totalPoints += outcome.pointsToAward;
      state = { status: outcome.status, progressCount: outcome.progressCount };
    } else {
      assert.equal(outcome.reason, "already-completed");
    }
  }

  assert.equal(accepted, 1);
  assert.equal(totalPoints, 30);
});

test("a check-in on a Completed participation changes nothing", () => {
  assert.deepEqual(
    applyCheckIn({ status: "Completed", progressCount: 1 }, 1, 30),
    { accepted: false, reason: "already-completed" },
  );
});

test("rejects an invalid target", () => {
  assert.throws(() => applyCheckIn({ status: "In Progress", progressCount: 0 }, 0, 30));
});

test("Green Commute needs one check-in and awards its approved 30 points", () => {
  const commute = CHALLENGES.find((challenge) => challenge.id === "car-free-commute");
  assert.equal(commute.targetCount, 1);
  assert.equal(commute.greenPoints, 30);
  assert.match(commute.description, /one cycling trip/);

  const outcome = applyCheckIn(
    { status: "In Progress", progressCount: 0 },
    commute.targetCount,
    commute.greenPoints,
  );
  assert.equal(outcome.accepted && outcome.pointsToAward, 30);
});

// ---- Daily repeatability uses the local calendar date ----------------------

test("the date key follows the local calendar date and rolls over at local midnight", () => {
  assert.equal(getLocalDateKey(new Date(2026, 10, 18, 23, 59, 59)), "2026-11-18");
  assert.equal(getLocalDateKey(new Date(2026, 10, 19, 0, 0, 0)), "2026-11-19");
  assert.equal(getLocalDateKey(new Date(2026, 0, 5, 12, 0, 0)), "2026-01-05");
});

test("a participation from an earlier local day is Available again today", () => {
  const yesterday = { participationDate: "2026-11-18", status: "Completed" };
  assert.equal(resolveTodayStatus(yesterday, "2026-11-19"), "Available");
  assert.equal(resolveTodayStatus(yesterday, "2026-11-18"), "Completed");
  assert.equal(resolveTodayStatus(null, "2026-11-18"), "Available");
  assert.equal(resolveTodayStatus(undefined, "2026-11-18"), "Available");
});

test("an open attempt keeps its status on later days until its deadline", () => {
  const now = new Date("2026-11-19T10:00:00.000Z");
  for (const status of ["Joined", "In Progress"]) {
    const open = { participationDate: "2026-11-18", status, deadlineAt: "2026-11-25T10:00:00.000Z" };
    assert.equal(resolveTodayStatus(open, "2026-11-19", now), status);
    assert.equal(resolveTodayStatus(open, "2026-11-19", new Date("2026-11-25T10:00:00.000Z")), "Available");
    assert.equal(resolveTodayStatus({ ...open, failedAt: "2026-11-25T10:00:00.000Z" }, "2026-11-19", now), "Available");
  }
});

test("a completed attempt counts only on the day it was completed", () => {
  const done = { participationDate: "2026-11-18", status: "Completed", completedDate: "2026-11-20" };
  assert.equal(resolveTodayStatus(done, "2026-11-20"), "Completed");
  assert.equal(resolveTodayStatus(done, "2026-11-21"), "Available");
  assert.equal(resolveTodayStatus(done, "2026-11-18"), "Available");
  assert.deepEqual(getCompletedTodayIds({ x: { ...done, challengeId: "x" } }, "2026-11-20"), ["x"]);
});

test("accepting reuses an open attempt, rejects a same-day completion, otherwise creates", () => {
  const now = new Date("2026-11-19T10:00:00.000Z");
  const open = { status: "In Progress", failedAt: null, deadlineAt: "2026-11-25T10:00:00.000Z" };
  assert.equal(planAttempt(open, false, now), "reuse");
  assert.equal(planAttempt({ ...open, status: "Joined" }, false, now), "reuse");
  assert.equal(planAttempt(null, false, now), "create");
  assert.equal(planAttempt({ ...open, status: "Completed" }, true, now), "reject-completed");
  assert.equal(planAttempt({ ...open, status: "Completed" }, false, now), "create"); // repeat on a later day
  assert.equal(planAttempt({ ...open, failedAt: "2026-11-25T10:00:00.000Z" }, false, now), "create"); // retry after failure
  assert.equal(planAttempt({ ...open, deadlineAt: "2026-11-19T10:00:00.000Z" }, false, now), "create"); // expired, not yet recorded
});

test("joining plans a new participation for a new day and never reuses a completed one", () => {
  assert.equal(planJoin(null), "create");
  assert.equal(planJoin("Joined"), "reuse");
  assert.equal(planJoin("In Progress"), "reuse");
  assert.equal(planJoin("Completed"), "reject-completed");
});

test("only challenges completed today are excluded; earlier completions stay as history", () => {
  const history = {
    "car-free-commute": {
      challengeId: "car-free-commute",
      participationDate: "2026-11-18",
      status: "Completed",
    },
    "plant-based-meal": {
      challengeId: "plant-based-meal",
      participationDate: "2026-11-19",
      status: "Completed",
    },
    "energy-saver": {
      challengeId: "energy-saver",
      participationDate: "2026-11-19",
      status: "In Progress",
    },
  };
  const snapshot = structuredClone(history);

  assert.deepEqual(getCompletedTodayIds(history, "2026-11-19"), ["plant-based-meal"]);
  assert.deepEqual(getCompletedTodayIds(history, "2026-11-20"), []);
  assert.deepEqual(history, snapshot);
});

test("check-in logic never mutates an earlier participation record", () => {
  const earlier = Object.freeze({ status: "Completed", progressCount: 1 });
  assert.deepEqual(applyCheckIn(earlier, 1, 30), {
    accepted: false,
    reason: "already-completed",
  });
  assert.deepEqual(earlier, { status: "Completed", progressCount: 1 });
});

// ---- Consistency across screens --------------------------------------------

test("every screen derives the same status from one participation record", () => {
  const today = "2026-11-19";
  for (const status of ["Joined", "In Progress", "Completed"]) {
    const record = { challengeId: "x", participationDate: today, status };
    assert.equal(resolveTodayStatus(record, today), status);
    assert.deepEqual(
      getCompletedTodayIds({ x: record }, today),
      status === "Completed" ? ["x"] : [],
    );
  }
});

test("displayed progress and percent never exceed the target or 100%", () => {
  assert.equal(getProgressPercent(0, 1), 0);
  assert.equal(getProgressPercent(1, 1), 100);
  assert.equal(getProgressPercent(2, 1), 100);
  assert.equal(getProgressPercent(3, 1), 100);
  assert.equal(getProgressPercent(1, 3), 33);
  assert.equal(getProgressPercent(1, 0), 0);
  assert.equal(getDisplayProgress(2, 1), 1);
  assert.equal(getDisplayProgress(1, 3), 1);
  assert.equal(getDisplayProgress(-1, 3), 0);
});

// ---- Migration of existing records -----------------------------------------

const noon = (day) => new Date(2026, 10, day, 12, 0, 0).toISOString();

test("migration keeps a completed record completed with its points and date", () => {
  const migrated = mapLegacyProgress({
    progress_count: 3,
    points_awarded: 30,
    started_at: noon(17),
    completed_at: noon(18),
  });
  assert.equal(migrated.status, "Completed");
  assert.equal(migrated.participationDate, "2026-11-18");
  assert.equal(migrated.awardedPoints, 30);
  assert.equal(migrated.progressCount, 3);
  assert.equal(migrated.completedAt, noon(18));
});

test("migration maps untouched and partly done records without completing them", () => {
  const joined = mapLegacyProgress({
    progress_count: 0,
    points_awarded: 0,
    started_at: noon(18),
    completed_at: null,
  });
  assert.equal(joined.status, "Joined");
  assert.equal(joined.participationDate, "2026-11-18");

  const partial = mapLegacyProgress({
    progress_count: 2,
    points_awarded: 0,
    started_at: noon(18),
    completed_at: null,
  });
  assert.equal(partial.status, "In Progress");
  assert.equal(partial.progressCount, 2);
  assert.equal(partial.awardedPoints, 0);
  assert.equal(partial.completedAt, null);
});

test("an incomplete Green Commute record that already meets the new target completes once", () => {
  const migrated = mapLegacyProgress({
    progress_count: 2,
    points_awarded: 0,
    started_at: noon(18),
    completed_at: null,
  });
  // Migration awards nothing and does not complete it.
  assert.equal(migrated.status, "In Progress");
  assert.equal(migrated.awardedPoints, 0);

  // The next valid check-in confirms completion, awards 30 once and does not
  // push the count beyond what it already was.
  const first = applyCheckIn(
    { status: migrated.status, progressCount: migrated.progressCount },
    1,
    30,
  );
  assert.deepEqual(first, {
    accepted: true,
    status: "Completed",
    progressCount: 2,
    completed: true,
    pointsToAward: 30,
  });

  // A further check-in is a no-op: no second award.
  const second = applyCheckIn({ status: first.status, progressCount: first.progressCount }, 1, 30);
  assert.deepEqual(second, { accepted: false, reason: "already-completed" });
});

test("migration rejects a record with an unreadable date instead of guessing", () => {
  assert.throws(() =>
    mapLegacyProgress({
      progress_count: 1,
      points_awarded: 0,
      started_at: "not a date",
      completed_at: null,
    }),
  );
});

test("invalid saved counts, targets and rewards cannot produce a completion", () => {
  const current = { status: "In Progress", progressCount: 0 };
  for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => applyCheckIn({ ...current, progressCount: bad }, 1, 15));
    assert.throws(() => applyCheckIn(current, bad, 15));
    assert.throws(() => applyCheckIn(current, 1, bad));
  }
  assert.throws(() => applyCheckIn(current, 1, 0));
});
