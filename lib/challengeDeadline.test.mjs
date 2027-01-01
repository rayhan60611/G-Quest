// Seven-day challenge lifecycle: persisted acceptance time and deadline, failure
// detection exactly once, restart behaviour and points. Operational data only
// (no research protocol). Same Node/SQLite harness as database.test.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { CHALLENGES } from "./challenges.ts";
import { CHALLENGE_PERIOD_DAYS, challengeDeadline, isPastDeadline } from "./participation.ts";

let sqlite = null;
try { sqlite = await import("node:sqlite"); } catch { sqlite = null; }
const skip = typeof nodeModule.registerHooks !== "function" || !sqlite
  ? "needs Node 22.15+ (node:sqlite and module.registerHooks)" : false;

const STUB_URL = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
if (!skip) {
  nodeModule.registerHooks({
    resolve(specifier, context, next) {
      if (["expo-sqlite", "@react-native-async-storage/async-storage"].includes(specifier)) {
        return { url: STUB_URL, format: "module", shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
}
const storage = skip ? null : await import(STUB_URL);
const root = mkdtempSync(join(tmpdir(), "greenquest-deadline-"));
let launches = 0;
let files = 0;
after(() => { storage?.closeAllDatabases(); rmSync(root, { recursive: true, force: true }); });

const DAY = 86_400_000;
const START = new Date(2026, 11, 10, 9, 0, 0).getTime();
const quest = CHALLENGES.find(c => c.id === "plant-based-meal");

async function launchApp(path) {
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  return import(`./database.ts?deadline=${++launches}`);
}
const raw = (path, task) => {
  const db = new sqlite.DatabaseSync(path);
  try { return task(db); } finally { db.close(); }
};
const ledger = path => raw(path, r => r.prepare("SELECT COUNT(*) AS n FROM green_points_transaction").get().n);

test("pure rules: the deadline is exactly seven days after acceptance", () => {
  assert.equal(CHALLENGE_PERIOD_DAYS, 7);
  assert.equal(challengeDeadline("2026-12-10T08:00:00.000Z"), "2026-12-17T08:00:00.000Z");
  assert.throws(() => challengeDeadline("not a date"));
  const deadline = "2026-12-17T08:00:00.000Z";
  assert.equal(isPastDeadline(deadline, new Date("2026-12-17T07:59:59.999Z")), false);
  assert.equal(isPastDeadline(deadline, new Date("2026-12-17T08:00:00.000Z")), true);
  assert.equal(isPastDeadline(null, new Date()), false);
});

test("acceptance time and deadline are persisted and survive a restart", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let db = await launchApp(path);
  await db.initializeDatabase();
  const accepted = new Date(START).toISOString();
  await db.setActiveChallenge(quest.id);
  db = await launchApp(path);
  const [life] = await db.loadChallengeLifecycle();
  assert.equal(life.acceptedAt, accepted);
  assert.equal(life.deadlineAt, new Date(START + 7 * DAY).toISOString());
  assert.equal(life.outcome, "open");
  // Joining again the same day reuses the participation and keeps its deadline.
  await db.setActiveChallenge(quest.id);
  assert.equal((await db.loadChallengeLifecycle()).length, 1);
  assert.equal((await db.loadChallengeLifecycle())[0].deadlineAt, life.deadlineAt);
});

test("an unfinished challenge is not failed before the deadline, even after reopening", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge(quest.id);
  await db.startChallenge(quest.id);
  t.mock.timers.tick(3 * DAY);
  db = await launchApp(path);
  await db.loadPersistedAppData();
  t.mock.timers.tick(4 * DAY - 1);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  db = await launchApp(path);
  await db.loadPersistedAppData();
  const [life] = await db.loadChallengeLifecycle();
  assert.equal(life.outcome, "open");
  assert.equal(life.failedAt, null);
});

test("an expired challenge fails exactly once, survives restarts and awards no points", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge(quest.id);
  await db.startChallenge(quest.id);
  const deadline = START + 7 * DAY;
  t.mock.timers.tick(7 * DAY); // exactly the deadline instant counts as expired
  // The app was closed at the deadline. The next launch detects and persists the failure.
  db = await launchApp(path);
  const data = await db.loadPersistedAppData();
  const [life] = await db.loadChallengeLifecycle();
  assert.equal(life.outcome, "failed");
  assert.equal(life.failedAt, new Date(deadline).toISOString());
  assert.equal(data.greenPoints, 0);
  assert.equal(ledger(path), 0);
  // Evaluating the same expired challenge again, here and after restarts, changes nothing.
  t.mock.timers.tick(2 * DAY);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  for (let i = 0; i < 2; i++) {
    db = await launchApp(path);
    await db.loadPersistedAppData();
  }
  const [again] = await db.loadChallengeLifecycle();
  assert.deepEqual(again, life);
  assert.equal(ledger(path), 0);
});

test("a late check-in is refused, the failure is kept, and nothing is awarded", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge(quest.id);
  const started = await db.startChallenge(quest.id);
  // Same local day, but the stored deadline has passed.
  raw(path, r => r.prepare("UPDATE participation SET deadline_at = ?").run(new Date(START - 1000).toISOString()));
  await assert.rejects(db.recordChallengeActivity(quest, started), /expired/);
  const [life] = await db.loadChallengeLifecycle();
  assert.equal(life.outcome, "failed");
  assert.equal(life.completedAt, null);
  assert.equal(ledger(path), 0);
  await assert.rejects(db.recordChallengeActivity(quest, started), /expired/);
  await assert.rejects(db.startChallenge(quest.id), /expired/);
  // The failed attempt is kept; accepting again is an immediate retry in a new row.
  // A retry made on the failed attempt's own acceptance day is refused, never silently reused.
  await assert.rejects(db.setActiveChallenge(quest.id), /already accepted today/);
  t.mock.timers.tick(DAY);
  const retry = await db.setActiveChallenge(quest.id);
  assert.notEqual(retry.participationId, started.participationId);
  assert.equal(retry.status, "Joined");
  assert.equal(raw(path, r => r.prepare("SELECT COUNT(*) AS n FROM participation").get().n), 2);
  assert.equal(raw(path, r => r.prepare("SELECT COUNT(*) AS n FROM participation WHERE failed_at IS NOT NULL").get().n), 1);
  assert.equal(raw(path, r => r.prepare("SELECT COUNT(*) AS n FROM participation WHERE status='Completed'").get().n), 0);
});

test("a challenge completed within seven days is never failed, and is paid once", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge(quest.id);
  const started = await db.startChallenge(quest.id);
  const done = await db.recordChallengeActivity(quest, started);
  assert.equal(done.greenPoints, quest.greenPoints);
  t.mock.timers.tick(10 * DAY);
  db = await launchApp(path);
  const data = await db.loadPersistedAppData();
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  const [life] = await db.loadChallengeLifecycle();
  assert.equal(life.outcome, "completed");
  assert.equal(life.failedAt, null);
  assert.equal(data.greenPoints, quest.greenPoints);
  assert.equal(ledger(path), 1);
  // Ten days later the finished participation cannot be paid again.
  await assert.rejects(db.recordChallengeActivity(quest), /Join/);
  // Completion and failure are exclusive in storage as well as in the logic.
  assert.equal(raw(path, r => r.prepare(
    "SELECT COUNT(*) AS n FROM participation WHERE status='Completed' AND failed_at IS NOT NULL").get().n), 0);
});

test("only the expired challenge fails when several were accepted", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge("energy-saver");
  t.mock.timers.tick(5 * DAY);
  await db.setActiveChallenge("zero-food-waste");
  t.mock.timers.tick(2 * DAY + 1000); // energy-saver is past 7 days, zero-food-waste is not
  assert.equal(await db.evaluateChallengeDeadlines(), 1);
  const outcomes = Object.fromEntries((await db.loadChallengeLifecycle()).map(l => [l.challengeId, l.outcome]));
  assert.deepEqual(outcomes, { "energy-saver": "failed", "zero-food-waste": "open" });
});

test("upgrade from schema 8 keeps existing records and backfills deadlines", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge(quest.id);
  const started = await db.startChallenge(quest.id);
  await db.recordChallengeActivity(quest, started);
  await db.setActiveChallenge("energy-saver");
  const before = raw(path, r => r.prepare("SELECT participation_id, status, joined_at FROM participation ORDER BY joined_at, participation_id").all().map(x => ({ ...x })));
  // Rebuild what a released schema 8 database looks like.
  raw(path, r => r.exec(`
    DROP TRIGGER participation_one_open_attempt;
    ALTER TABLE participation DROP COLUMN completed_date;
    ALTER TABLE participation DROP COLUMN deadline_at;
    ALTER TABLE participation DROP COLUMN failed_at;
    DROP TABLE research_event;
    CREATE TABLE research_event (
      id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
      opportunity TEXT NOT NULL REFERENCES research_opportunity(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('exposure','acceptance','skip','start','completion')),
      occurred_at TEXT NOT NULL,
      UNIQUE(opportunity, kind)
    );
    INSERT INTO research_consent(singleton,protocol,consented_at) VALUES(1,'old','2026-12-01T00:00:00.000Z');
    INSERT INTO research_opportunity(id,participant,challenge,day,source)
      SELECT 'b' || substr(lower(hex(randomblob(15))),1,31), participant, 'energy-saver', '2026-12-10', 'rules' FROM research_consent;
    INSERT INTO research_event(opportunity,kind,occurred_at) SELECT id,'exposure','2026-12-10T09:00:00.000Z' FROM research_opportunity;
    PRAGMA user_version = 8;`));
  db = await launchApp(path);
  await db.initializeDatabase();
  const after = raw(path, r => r.prepare("SELECT participation_id, status, joined_at FROM participation ORDER BY joined_at, participation_id").all().map(x => ({ ...x })));
  assert.deepEqual(after, before);
  const lifecycle = await db.loadChallengeLifecycle();
  for (const life of lifecycle) assert.equal(life.deadlineAt, challengeDeadline(life.acceptedAt));
  assert.equal(raw(path, r => r.prepare("PRAGMA user_version").get().user_version), 11);
  raw(path, r => {
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM research_event").get().n, 1);
    r.exec("INSERT INTO research_event(opportunity,kind,occurred_at) SELECT id,'failure','2026-12-18T09:00:00.000Z' FROM research_opportunity");
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM research_event").get().n, 2);
  });
  assert.equal((await db.loadPersistedAppData()).greenPoints, quest.greenPoints);
  // Running the upgrade code a second time (a fresh launch) adds nothing.
  db = await launchApp(path);
  await db.initializeDatabase();
  assert.equal((await db.loadChallengeLifecycle()).length, lifecycle.length);
});

test("the whole lifecycle works offline: no network call is made", { skip }, async t => {
  const path = join(root, `gq-${++files}.db`);
  t.mock.timers.enable({ apis: ["Date"], now: START });
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => { calls++; throw new TypeError("network is off"); };
  t.after(() => { globalThis.fetch = realFetch; });
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.setActiveChallenge(quest.id);
  const started = await db.startChallenge(quest.id);
  await db.recordChallengeActivity(quest, started);
  await db.setActiveChallenge("energy-saver");
  t.mock.timers.tick(8 * DAY);
  await db.loadPersistedAppData();
  await db.evaluateChallengeDeadlines();
  await db.resetLocalData();
  assert.equal(calls, 0);
});
