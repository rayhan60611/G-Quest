// GQUEST-57: restart persistence, invalid/duplicate writes and a complete reset
// of a schema 8 database (rounds, prediction cache, research rows, ledger).
// Same harness as database.test.mjs: node:sqlite stands in for expo-sqlite.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { ANONYMOUS_ANIMALS } from "./anonymousProfile.ts";
import { CHALLENGES } from "./challenges.ts";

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
const root = mkdtempSync(join(tmpdir(), "greenquest-persistence-"));
let launches = 0;
let files = 0;
after(() => { storage?.closeAllDatabases(); rmSync(root, { recursive: true, force: true }); });

const newFile = () => join(root, `gq-${++files}.db`);
async function launchApp(path) {
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  return import(`./database.ts?persistence=${++launches}`);
}
function raw(path, task) {
  const db = new sqlite.DatabaseSync(path);
  try { return task(db); } finally { db.close(); }
}
const count = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

const ALL_TABLES = [
  "activity_assessment", "challenge_progress", "activity_log", "participation",
  "green_points_transaction", "research_consent", "research_opportunity", "research_event",
  "prediction_cache", "recommendation_round", "round_action",
];

async function seed(path) {
  const db = await launchApp(path);
  await db.initializeDatabase();
  const { getLocalDateKey } = await import("./participation.ts");
  const { categorySet } = await import("./rounds.ts");
  const { createQuestionnaire } = await import("./questionnaireV2.ts");
  const q = createQuestionnaire();
  q.answers.available_minutes_day = { state: "answered", value: 25 };
  await db.saveLifestyleQuestionnaire(q);
  const day = getLocalDateKey();
  const ids = ["energy-saver", "plant-based-meal", "device-longevity"];
  const offer = { id: "round:" + day, day, key: categorySet(ids), items: ids.map((categoryId, i) => {
    const difficulty = ["Easy", "Medium", "Hard"][i];
    return { categoryId, difficulty, variantId: categoryId + ":" + difficulty, status: "offered" };
  }) };
  await db.saveOffer(offer);
  const [done, skipped, joined] = offer.items;
  await db.skipAction(day, skipped.categoryId);
  await db.setActiveChallenge(done.categoryId, undefined, done.variantId);
  await db.startChallenge(done.categoryId);
  const quest = CHALLENGES.find(c => c.id === done.categoryId);
  assert.equal((await db.recordChallengeActivity(quest)).logged, true);
  await db.setActiveChallenge(joined.categoryId, undefined, joined.variantId);
  await db.predictionCache.write([{
    challenge_id: done.categoryId, fingerprint: "f", schema_version: "s", feature_version: "f1",
    model_version: "m", expires: Date.now() + 60_000, easy: 0.2, medium: 0.5, hard: 0.3,
  }], new AbortController().signal);
  // Research is locked in production builds, so synthetic rows are inserted directly
  // to prove that reset removes them, including rows joined to participation.
  raw(path, r => {
    r.exec("INSERT INTO research_consent(singleton,protocol,consented_at) VALUES(1,'synthetic','2026-01-01T00:00:00.000Z')");
    const participant = r.prepare("SELECT participant FROM research_consent").get().participant;
    const pid = r.prepare("SELECT participation_id FROM participation LIMIT 1").get().participation_id;
    r.prepare(`INSERT INTO research_opportunity(id,participant,challenge,day,source,participation)
      VALUES(?,?,?,?,?,?)`).run("a".repeat(32), participant, done.categoryId, day, "rules", pid);
    r.prepare("INSERT INTO research_event(opportunity,kind,occurred_at) VALUES(?,?,?)")
      .run("a".repeat(32), "exposure", "2026-01-01T00:00:00.000Z");
  });
  return { db, quest, offer };
}

test("restart keeps profile answers, rounds, progress and a ledger equal to the balance", { skip }, async () => {
  const path = newFile();
  const { quest } = await seed(path);
  const db = await launchApp(path);
  const data = await db.loadPersistedAppData();
  assert.equal(data.greenPoints, quest.greenPoints);
  assert.deepEqual(data.rounds[0].items.map(i => i.status), ["completed", "skipped", "joined"]);
  assert.ok(data.lifestyleQuestionnaire);
  assert.equal(data.pointsTransactions.length, 1);
  raw(path, r => {
    const sum = r.prepare("SELECT COALESCE(SUM(points),0) AS s FROM green_points_transaction").get().s;
    assert.equal(sum, quest.greenPoints);
    assert.equal(r.prepare("SELECT green_points AS g FROM app_profile WHERE id=1").get().g, sum);
  });
});

test("duplicate and invalid writes are rejected without changing stored data", { skip }, async () => {
  const path = newFile();
  const { db, quest, offer } = await seed(path);
  // The completed challenge is no longer active, so a repeat check-in cannot award again.
  await assert.rejects(db.recordChallengeActivity(quest));
  await db.saveOffer(offer);
  await assert.rejects(db.setActiveChallenge("not-a-challenge"));
  raw(path, r => {
    assert.equal(count(r, "green_points_transaction"), 1);
    assert.equal(count(r, "recommendation_round"), 1);
    assert.equal(count(r, "round_action"), 3);
    assert.throws(() => r.exec(`INSERT INTO green_points_transaction
      SELECT 'dup', participation_id, 5, 'x', 'y' FROM green_points_transaction`));
  });
  assert.equal((await db.loadPersistedAppData()).greenPoints, quest.greenPoints);
});

test("reset clears every v8 table including joined round actions and research rows", { skip }, async () => {
  const path = newFile();
  const { db } = await seed(path);
  // Identities are drawn at random from a small list. Pin the old identity to the first
  // animal and force the new draw to the last, so "different" is deterministic.
  const first = ANONYMOUS_ANIMALS[0];
  const last = ANONYMOUS_ANIMALS.at(-1);
  assert.notEqual(first.id, last.id);
  const before = raw(path, r => {
    r.prepare("UPDATE app_profile SET anonymous_name=?, animal_avatar_id=? WHERE id=1")
      .run("Anonymous " + first.name, first.id);
    for (const table of ALL_TABLES.filter(t => !["activity_assessment", "challenge_progress"].includes(t))) {
      assert.ok(count(r, table) > 0, table);
    }
    return r.prepare("SELECT anonymous_name AS n, animal_avatar_id AS a FROM app_profile WHERE id=1").get();
  });
  assert.equal(before.a, first.id);
  const realRandom = Math.random;
  Math.random = () => 0.999999;
  try {
    await db.resetLocalData();
  } finally {
    Math.random = realRandom;
  }
  raw(path, r => {
    for (const table of ALL_TABLES) assert.equal(count(r, table), 0, table);
    assert.equal(count(r, "app_profile"), 1);
    assert.equal(r.prepare("SELECT green_points AS g FROM app_profile").get().g, 0);
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM pragma_foreign_key_check").get().n, 0);
    const after = r.prepare("SELECT anonymous_name AS n, animal_avatar_id AS a FROM app_profile").get();
    assert.equal(after.a, last.id);
    assert.equal(after.n, "Anonymous " + last.name);
    assert.notEqual(after.n, before.n);
    assert.notEqual(after.a, before.a);
  });
  const fresh = await (await launchApp(path)).loadPersistedAppData();
  assert.equal(fresh.greenPoints, 0);
  assert.deepEqual(fresh.rounds, []);
  assert.equal(fresh.lifestyleQuestionnaire, null);
});

test("a failed reset rolls back and leaves all rows intact", { skip }, async () => {
  const path = newFile();
  const { db } = await seed(path);
  const rows = () => raw(path, r => ALL_TABLES.map(t => count(r, t)));
  const before = rows();
  raw(path, r => r.exec(`CREATE TRIGGER fail_reset BEFORE DELETE ON app_profile
    BEGIN SELECT RAISE(ABORT, 'reset failed'); END`));
  await assert.rejects(db.resetLocalData(), /reset failed/);
  assert.deepEqual(rows(), before);
  raw(path, r => r.exec("DROP TRIGGER fail_reset"));
  await db.resetLocalData();
  assert.ok(rows().every(n => n === 0));
});
