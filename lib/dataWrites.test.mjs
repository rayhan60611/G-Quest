// GQUEST-57: invalid and duplicate writes at the storage layer, and exact
// persistence of questionnaire answers across a simulated restart.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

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
const root = mkdtempSync(join(tmpdir(), "greenquest-writes-"));
let launches = 0;
let files = 0;
after(() => { storage?.closeAllDatabases(); rmSync(root, { recursive: true, force: true }); });

async function launchApp(path) {
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  return import(`./database.ts?writes=${++launches}`);
}
function raw(path, task) {
  const db = new sqlite.DatabaseSync(path);
  try { return task(db); } finally { db.close(); }
}
const profileRow = path => raw(path, r => r.prepare(
  "SELECT user_name, user_age, user_sex, user_photo_data_uri, answers_json, assessment_step FROM app_profile WHERE id=1").get());

test("an invalid profile or assessment write is refused and leaves stored data unchanged", { skip }, async () => {
  const path = join(root, `gq-${++files}.db`);
  let db = await launchApp(path);
  await db.initializeDatabase();
  const good = { name: "Sam", age: 30, sex: "other", photoDataUri: null };
  await db.saveUserProfile(good);
  const stored = profileRow(path);
  for (const bad of [
    { ...good, name: "" }, { ...good, name: "x".repeat(61) }, { ...good, name: null },
    { ...good, age: 0 }, { ...good, age: 121 }, { ...good, age: 1.5 }, { ...good, age: null },
    { ...good, sex: "unknown" }, { ...good, sex: null }, { ...good, photoDataUri: 5 },
  ]) await assert.rejects(db.saveUserProfile(bad), /valid name, age, and sex/);
  assert.deepEqual(profileRow(path), stored);

  await db.saveAssessment({ 0: "a" }, 1, false);
  const assessed = profileRow(path);
  for (const [answers, step, done] of [
    [{ 0: "a" }, -1, false], [{ 0: "a" }, 4, false], [{ 0: "a" }, 1.5, false],
    [{ 0: 5 }, 1, false], [null, 1, false], [["a"], 1, false], [{ 0: "a" }, 1, "yes"],
  ]) await assert.rejects(db.saveAssessment(answers, step, done), /Invalid assessment/);
  assert.deepEqual(profileRow(path), assessed);

  const activity = () => raw(path, r => r.prepare("SELECT * FROM activity_assessment").all());
  await db.saveActivityAssessment({ carKmPerWeek: 10, electricityKwhPerWeek: 20 });
  await db.saveActivityAssessment({ carKmPerWeek: 10, electricityKwhPerWeek: 20 });
  const first = activity();
  assert.equal(first.length, 1);
  for (const bad of [
    { carKmPerWeek: -1, electricityKwhPerWeek: 1 }, { carKmPerWeek: 1, electricityKwhPerWeek: -1 },
    { carKmPerWeek: Number.NaN, electricityKwhPerWeek: 1 }, { carKmPerWeek: 1, electricityKwhPerWeek: Infinity },
    { carKmPerWeek: 1001, electricityKwhPerWeek: 1 }, { carKmPerWeek: 1, electricityKwhPerWeek: 10001 },
    { carKmPerWeek: "5", electricityKwhPerWeek: 1 }, null,
  ]) await assert.rejects(db.saveActivityAssessment(bad), /valid weekly activity/);
  assert.deepEqual(activity(), first);

  db = await launchApp(path);
  const loaded = await db.loadPersistedAppData();
  assert.deepEqual(loaded.userProfile, good);
  assert.deepEqual(loaded.activityInputs, { carKmPerWeek: 10, electricityKwhPerWeek: 20 });
});

test("questionnaire answers persist exactly, and an invalid one never replaces them", { skip }, async () => {
  const path = join(root, `gq-${++files}.db`);
  let db = await launchApp(path);
  await db.initializeDatabase();
  const { createQuestionnaire } = await import("./questionnaireV2.ts");
  const q = createQuestionnaire();
  q.answers.available_minutes_day = { state: "answered", value: 35 };
  q.answers.existing_habits = { state: "answered", value: ["plant_based_meals"] };
  const saved = await db.saveLifestyleQuestionnaire(q);
  const bad = createQuestionnaire();
  bad.answers.available_minutes_day = { state: "answered", value: -5 };
  await assert.rejects(db.saveLifestyleQuestionnaire(bad));
  await assert.rejects(db.saveLifestyleQuestionnaire({ version: 99 }));
  db = await launchApp(path);
  const loaded = (await db.loadPersistedAppData()).lifestyleQuestionnaire;
  assert.deepEqual(loaded, saved);
  assert.equal(loaded.answers.available_minutes_day.value, 35);
  assert.deepEqual(loaded.answers.existing_habits.value, ["plant_based_meals"]);
});

test("gameplay and round writes refuse unknown, unjoined, completed and expired requests", { skip }, async () => {
  const path = join(root, `gq-${++files}.db`);
  const db = await launchApp(path);
  await db.initializeDatabase();
  const { getLocalDateKey } = await import("./participation.ts");
  const { categorySet } = await import("./rounds.ts");
  const count = table => raw(path, r => r.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
  const meal = CHALLENGES.find(c => c.id === "plant-based-meal");

  await assert.rejects(db.setActiveChallenge("not-a-challenge"), /Unknown challenge/);
  await assert.rejects(db.startChallenge("plant-based-meal"), /Join this challenge/);
  await assert.rejects(db.recordChallengeActivity(meal), /Join this challenge/);
  await assert.rejects(db.recordChallengeActivity({ ...meal, id: "not-a-challenge" }), /Unknown challenge/);
  assert.equal(count("participation") + count("green_points_transaction"), 0);

  await db.setActiveChallenge(meal.id);
  await db.setActiveChallenge(meal.id);
  assert.equal(count("participation"), 1);
  await db.startChallenge(meal.id);
  await db.startChallenge(meal.id);
  assert.equal(count("participation"), 1);
  while ((await db.loadPersistedAppData()).challengeProgress[meal.id].status !== "Completed") {
    await db.recordChallengeActivity(meal);
  }
  const points = (await db.loadPersistedAppData()).greenPoints;
  await assert.rejects(db.setActiveChallenge(meal.id), /already been completed/);
  assert.equal(count("green_points_transaction"), 1);
  assert.equal((await db.loadPersistedAppData()).greenPoints, points);

  const day = getLocalDateKey();
  const ids = ["energy-saver", "zero-food-waste", "device-longevity"];
  const offer = (when) => ({ id: "round:" + when, day: when, key: categorySet(ids), items: ids.map((categoryId, i) => {
    const difficulty = ["Easy", "Medium", "Hard"][i];
    return { categoryId, difficulty, variantId: categoryId + ":" + difficulty, status: "offered" };
  }) });
  await assert.rejects(db.saveOffer(offer("2020-01-01")), /Expired/);
  assert.equal(count("recommendation_round"), 0);
  await db.saveOffer(offer(day));
  await db.saveOffer(offer(day));
  assert.equal(count("recommendation_round"), 1);
  assert.equal(count("round_action"), 3);
  await db.skipAction(day, "not-a-challenge");
  await db.skipAction("2020-01-01", "energy-saver");
  assert.equal(raw(path, r => r.prepare("SELECT COUNT(*) AS n FROM round_action WHERE status='skipped'").get().n), 0);
  await db.skipAction(day, "energy-saver");
  await db.skipAction(day, "energy-saver");
  assert.equal(raw(path, r => r.prepare("SELECT COUNT(*) AS n FROM round_action WHERE status='skipped'").get().n), 1);
});
