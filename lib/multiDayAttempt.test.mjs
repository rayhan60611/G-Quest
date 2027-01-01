// GQUEST-56: one seven-day attempt can span several local days (schema 11).
// Same harness as database.test.mjs: node:sqlite stands in for expo-sqlite. These are
// Node/SQLite tests, not Android tests.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { CHALLENGES } from "./challenges.ts";
import { getLocalDateKey, resolveTodayStatus } from "./participation.ts";
import { categorySet } from "./rounds.ts";
import { createQuestionnaire } from "./questionnaireV2.ts";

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
const root = mkdtempSync(join(tmpdir(), "greenquest-attempt-"));
let launches = 0, files = 0;
after(() => { storage?.closeAllDatabases(); rmSync(root, { recursive: true, force: true }); });

const DAY = 86_400_000;
const START = new Date(2026, 11, 10, 9, 0, 0).getTime();
const quest = id => CHALLENGES.find(c => c.id === id);
const three = quest("thermostat-trim");   // three check-ins
const newFile = () => join(root, `gq-${++files}.db`);
async function launchApp(path) {
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  return import(`./database.ts?attempt=${++launches}`);
}
const raw = (path, task) => {
  const db = new sqlite.DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  try { return task(db); } finally { db.close(); }
};
const n = (path, sql) => raw(path, r => r.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get().n);
const ledger = path => n(path, "green_points_transaction");
const clock = (t, at = START) => t.mock.timers.enable({ apis: ["Date"], now: at });

async function accept(db, challenge) {
  await db.setActiveChallenge(challenge.id);
  return db.startChallenge(challenge.id);
}

test("accepting on day 2 reuses the original attempt and keeps its deadline", { skip }, async t => {
  clock(t);
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const first = await accept(db, three);
  await db.recordChallengeActivity(three, first);
  t.mock.timers.tick(DAY);
  const again = await db.setActiveChallenge(three.id);
  assert.equal(again.participationId, first.participationId);
  assert.equal(again.progressCount, 1);
  assert.equal(again.status, "In Progress");
  assert.equal(again.startedAt, first.startedAt);
  assert.equal(again.deadlineAt, first.deadlineAt);
  assert.equal(again.deadlineAt, new Date(START + 7 * DAY).toISOString());
  assert.equal(n(path, "participation"), 1);
  // Joining a third time, on a third day, still never creates a second open attempt.
  t.mock.timers.tick(DAY);
  assert.equal((await db.setActiveChallenge(three.id)).participationId, first.participationId);
  assert.equal(n(path, "participation"), 1);
});

test("several check-ins on one day count, and a day-3 completion awards points once", { skip }, async t => {
  clock(t);
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const first = await accept(db, three);
  const a = await db.recordChallengeActivity(three, first);
  const b = await db.recordChallengeActivity(three, a.progress);
  assert.deepEqual([a.logged, b.logged, b.progress.progressCount, b.transaction], [true, true, 2, null]);
  assert.equal(ledger(path), 0);
  t.mock.timers.tick(2 * DAY); // day 3 of the attempt
  const done = await db.recordChallengeActivity(three, b.progress);
  assert.equal(done.logged, true);
  assert.equal(done.progress.status, "Completed");
  assert.equal(done.progress.completedDate, getLocalDateKey(new Date(START + 2 * DAY)));
  assert.equal(done.progress.participationDate, getLocalDateKey(new Date(START)));
  assert.equal(done.greenPoints, three.greenPoints);
  assert.equal(ledger(path), 1);
  assert.equal((await db.recordChallengeActivity(three, done.progress)).logged, false);
  // Completion prevents Failure at the old deadline, and nothing is paid again.
  t.mock.timers.tick(10 * DAY);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  assert.equal(ledger(path), 1);
  assert.equal(n(path, "participation WHERE failed_at IS NOT NULL"), 0);
  assert.equal((await db.loadPersistedAppData()).greenPoints, three.greenPoints);
});

test("an attempt fails on day 8 exactly once, then an immediate retry is a new attempt", { skip }, async t => {
  clock(t);
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  const first = await accept(db, three);
  await db.recordChallengeActivity(three, first);
  t.mock.timers.tick(7 * DAY - 1000);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  let data = await db.loadPersistedAppData();
  assert.equal(resolveTodayStatus(data.challengeProgress[three.id], getLocalDateKey()), "In Progress");
  t.mock.timers.tick(1000); // the deadline instant
  assert.equal(await db.evaluateChallengeDeadlines(), 1);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  data = await db.loadPersistedAppData();
  assert.equal(data.greenPoints, 0);
  assert.equal(resolveTodayStatus(data.challengeProgress[three.id], getLocalDateKey()), "Available");
  await assert.rejects(db.recordChallengeActivity(three, first), /expired/);

  // Immediate retry: a new row; the failed attempt is kept unchanged.
  const retry = await db.setActiveChallenge(three.id);
  assert.notEqual(retry.participationId, first.participationId);
  assert.equal(retry.progressCount, 0);
  assert.equal(retry.deadlineAt, new Date(START + 14 * DAY).toISOString());
  assert.equal(n(path, "participation"), 2);
  const failed = raw(path, r => ({ ...r.prepare(
    "SELECT status, progress_count, failed_at FROM participation WHERE participation_id = ?").get(first.participationId) }));
  assert.deepEqual(failed, { status: "In Progress", progress_count: 1, failed_at: new Date(START + 7 * DAY).toISOString() });
  let current = await db.startChallenge(three.id);
  await assert.rejects(db.recordChallengeActivity(three, first), /another/); // stale check-in
  for (let i = 0; i < 3; i++) current = (await db.recordChallengeActivity(three, current)).progress;
  assert.equal(current.status, "Completed");
  assert.equal(ledger(path), 1);
  db = await launchApp(path);
  const lifecycle = await db.loadChallengeLifecycle();
  assert.deepEqual(lifecycle.map(l => l.outcome).sort(), ["completed", "failed"]);
});

test("a challenge completed today cannot be accepted again today, but can be on a later day", { skip }, async t => {
  clock(t);
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  let progress = await accept(db, three);
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  t.mock.timers.tick(2 * DAY);
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  assert.equal(progress.status, "Completed");
  await assert.rejects(db.setActiveChallenge(three.id), /already been completed today/);
  assert.equal(n(path, "participation"), 1);
  assert.equal(ledger(path), 1);
  t.mock.timers.tick(DAY);
  const next = await db.setActiveChallenge(three.id);
  assert.notEqual(next.participationId, progress.participationId);
  assert.equal(next.status, "Joined");
  assert.equal(n(path, "participation"), 2);
  await db.startChallenge(three.id);
  await assert.rejects(db.recordChallengeActivity(three, progress), /another/);
  assert.equal(ledger(path), 1);
});

test("the database refuses a second open attempt for a challenge", { skip }, async t => {
  clock(t);
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const first = await accept(db, three);
  const insert = (id, challenge, joined) => raw(path, r => r.prepare(
    `INSERT INTO participation(participation_id, challenge_id, participation_date, status, progress_count,
       joined_at, deadline_at) VALUES(?, ?, '2026-12-20', 'Joined', 0, ?, ?)`)
    .run(id, challenge, joined, new Date(Date.parse(joined) + 7 * DAY).toISOString()));
  assert.throws(() => insert("second", three.id, new Date(START + DAY).toISOString()), /open attempt/);
  insert("other", "plant-based-meal", new Date(START + DAY).toISOString()); // different challenge is fine
  // Once the attempt has expired a new row is allowed again.
  insert("later", three.id, new Date(START + 8 * DAY).toISOString());
  assert.equal(n(path, "participation"), 3);
  assert.ok(first.participationId);
});

function rewindToVersion10(path) {
  raw(path, r => r.exec(`
    DROP TRIGGER participation_one_open_attempt;
    ALTER TABLE participation DROP COLUMN completed_date;
    PRAGMA user_version = 10;`));
}
const iso = ms => new Date(ms).toISOString();
const legacyColumns = "participation_id, challenge_id, participation_date, status, progress_count, joined_at, completed_at, awarded_points, deadline_at, failed_at";

test("legacy duplicate unfinished attempts: the newest is current, older ones expire on their own", { skip }, async t => {
  clock(t);
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  rewindToVersion10(path);
  const row = (id, challenge, daysAgo, status, count, done) => raw(path, r => r.prepare(
    `INSERT INTO participation(${legacyColumns}) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`).run(
    id, challenge, getLocalDateKey(new Date(START - daysAgo * DAY)), status, count, iso(START - daysAgo * DAY),
    done ? iso(START - daysAgo * DAY) : null, done ? 20 : 0, iso(START - daysAgo * DAY + 7 * DAY)));
  row("legacy-a", three.id, 3, "In Progress", 1, false);   // older unfinished attempt
  row("legacy-b", three.id, 1, "Joined", 0, false);        // newer unfinished attempt
  row("legacy-done", "plant-based-meal", 5, "Completed", 1, true);
  const before = raw(path, r => r.prepare(`SELECT ${legacyColumns} FROM participation ORDER BY participation_id`).all().map(x => ({ ...x })));

  db = await launchApp(path);
  await db.initializeDatabase();
  raw(path, r => {
    assert.equal(r.prepare("PRAGMA user_version").get().user_version, 11);
    assert.deepEqual(r.prepare(`SELECT ${legacyColumns} FROM participation ORDER BY participation_id`).all().map(x => ({ ...x })), before);
    const dates = Object.fromEntries(r.prepare("SELECT participation_id AS id, completed_date AS d, participation_date AS p FROM participation").all().map(x => [x.id, [x.d, x.p]]));
    assert.equal(dates["legacy-done"][0], dates["legacy-done"][1]); // completion day backfilled
    assert.equal(dates["legacy-a"][0], null);
    assert.equal(dates["legacy-b"][0], null);
  });
  // The most recent unfinished attempt is the current one, and its older sibling is ignored.
  const current = await db.setActiveChallenge(three.id);
  assert.equal(current.participationId, "legacy-b");
  assert.equal((await db.loadPersistedAppData()).challengeProgress[three.id].participationId, "legacy-b");
  let progress = await db.startChallenge(three.id);
  for (let i = 0; i < 3; i++) progress = (await db.recordChallengeActivity(three, progress)).progress;
  assert.equal(progress.status, "Completed");
  assert.equal(ledger(path), 1);
  // The single reward belongs to the newest attempt, not to the older legacy row.
  assert.deepEqual(raw(path, r => r.prepare("SELECT participation_id AS id, points FROM green_points_transaction").all().map(x => ({ ...x }))),
    [{ id: "legacy-b", points: three.greenPoints }]);
  assert.equal(raw(path, r => r.prepare("SELECT progress_count AS c, status AS s FROM participation WHERE participation_id='legacy-a'").get().c), 1);

  // The older row does not block a legitimate new attempt on a later day.
  t.mock.timers.tick(DAY);
  const retry = await db.setActiveChallenge(three.id);
  assert.ok(!["legacy-a", "legacy-b"].includes(retry.participationId));
  // It keeps its original deadline and expires normally, without touching the others.
  t.mock.timers.tick(3 * DAY + 1000); // past legacy-a's deadline (START + 4 days)
  assert.equal(await db.evaluateChallengeDeadlines(), 1);
  const outcomes = Object.fromEntries((await db.loadChallengeLifecycle()).map(l => [l.participationId, l.outcome]));
  assert.deepEqual(outcomes, {
    "legacy-a": "failed", "legacy-b": "completed", [retry.participationId]: "open", "legacy-done": "completed",
  });
  assert.equal(ledger(path), 1);
  const stillWorks = await db.startChallenge(three.id);
  assert.equal((await db.recordChallengeActivity(three, stillWorks)).logged, true);
});

test("migration v10 to v11 keeps estimates and records; a failure rolls back completely", { skip }, async t => {
  clock(t);
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  const q = createQuestionnaire();
  q.answers.car_km_week = { state: "answered", value: 10 };
  await db.saveLifestyleQuestionnaire(q);
  const meal = quest("plant-based-meal");
  await db.recordChallengeActivity(meal, await accept(db, meal));
  const estimates = await db.loadCarbonEstimateHistory();
  assert.equal(estimates.length, 1);
  const participation = raw(path, r => r.prepare("SELECT * FROM participation").all().map(x => ({ ...x })));
  rewindToVersion10(path);
  raw(path, r => r.exec("CREATE TRIGGER fail_backfill BEFORE UPDATE ON participation BEGIN SELECT RAISE(ABORT,'backfill failed'); END;"));

  db = await launchApp(path);
  await assert.rejects(db.initializeDatabase(), /backfill failed/);
  raw(path, r => {
    assert.equal(r.prepare("PRAGMA user_version").get().user_version, 10);
    assert.ok(!r.prepare("PRAGMA table_info(participation)").all().some(c => c.name === "completed_date"));
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'participation_one_open_attempt'").get().n, 0);
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM participation").get().n, 1);
  });

  raw(path, r => r.exec("DROP TRIGGER fail_backfill"));
  db = await launchApp(path);
  await db.initializeDatabase();
  raw(path, r => {
    assert.equal(r.prepare("PRAGMA user_version").get().user_version, 11);
    const after = r.prepare("SELECT * FROM participation").all().map(x => ({ ...x }));
    assert.deepEqual(after.map(({ completed_date, ...rest }) => rest), participation.map(({ completed_date, ...rest }) => rest));
    assert.equal(after[0].completed_date, after[0].participation_date);
    assert.equal(r.prepare("PRAGMA foreign_key_check").all().length, 0);
  });
  assert.deepEqual(await db.loadCarbonEstimateHistory(), estimates); // GQUEST-57 data untouched
  // A second launch changes nothing.
  db = await launchApp(path);
  await db.initializeDatabase();
  assert.equal(n(path, "participation"), 1);
});

test("an app restart during an active attempt resumes it on the next day", { skip }, async t => {
  clock(t);
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  const first = await accept(db, three);
  await db.recordChallengeActivity(three, first);
  t.mock.timers.tick(DAY);
  db = await launchApp(path);
  const data = await db.loadPersistedAppData();
  const saved = data.challengeProgress[three.id];
  assert.equal(saved.participationId, first.participationId);
  assert.equal(saved.progressCount, 1);
  assert.equal(resolveTodayStatus(saved, getLocalDateKey()), "In Progress");
  assert.equal(data.activeChallengeId, three.id);
  let progress = saved;
  for (let i = 0; i < 2; i++) progress = (await db.recordChallengeActivity(three, progress)).progress;
  assert.equal(progress.status, "Completed");
  assert.equal(ledger(path), 1);
  db = await launchApp(path);
  assert.equal((await db.loadPersistedAppData()).greenPoints, three.greenPoints);
});

test("a skipped quest is never a failure, while an accepted unfinished one is", { skip }, async t => {
  clock(t);
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const day = getLocalDateKey();
  const ids = ["energy-saver", "plant-based-meal", "device-longevity"];
  const offer = { id: "round:" + day, day, key: categorySet(ids), items: ids.map((categoryId, i) => {
    const difficulty = ["Easy", "Medium", "Hard"][i];
    return { categoryId, difficulty, variantId: categoryId + ":" + difficulty, status: "offered" };
  }) };
  await db.saveOffer(offer);
  await db.skipAction(day, "energy-saver");
  await db.setActiveChallenge("plant-based-meal", undefined, "plant-based-meal:Medium");
  t.mock.timers.tick(8 * DAY);
  assert.equal(await db.evaluateChallengeDeadlines(), 1);
  const lifecycle = await db.loadChallengeLifecycle();
  assert.deepEqual(lifecycle.map(l => [l.challengeId, l.outcome]), [["plant-based-meal", "failed"]]);
  raw(path, r => {
    assert.equal(r.prepare("SELECT status FROM round_action WHERE category_id = 'energy-saver'").get().status, "skipped");
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM participation WHERE challenge_id = 'energy-saver'").get().n, 0);
  });
  assert.equal(ledger(path), 0);
});

test("production research stays locked: a multi-day attempt records no research rows", { skip }, async t => {
  clock(t);
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await assert.rejects(db.changeResearchConsent(true), /unavailable/);
  let progress = await accept(db, three);
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  t.mock.timers.tick(2 * DAY);
  for (let i = 0; i < 2; i++) progress = (await db.recordChallengeActivity(three, progress)).progress;
  assert.equal(progress.status, "Completed");
  for (const table of ["research_consent", "research_opportunity", "research_event"]) assert.equal(n(path, table), 0);
  await assert.rejects(db.exportResearch(), /unavailable/);
});
