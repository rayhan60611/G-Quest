// GQUEST-57: the real app store's reset (resetDevice), with the shipped research gate.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { ANONYMOUS_ANIMALS } from "./anonymousProfile.ts";
import { CHALLENGES } from "./challenges.ts";
import { getLocalDateKey } from "./participation.ts";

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
const root = mkdtempSync(join(tmpdir(), "greenquest-reset-store-"));
after(() => { storage?.closeAllDatabases(); rmSync(root, { recursive: true, force: true }); });

test("resetDevice clears persisted and in-memory data, and issues a new anonymous identity", { skip }, async () => {
  const path = join(root, "store.db");
  storage.useDatabaseFile(path);
  const raw = new sqlite.DatabaseSync(path);
  const count = table => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const { useAppStore } = await import("../store/useAppStore.ts");
  const { createQuestionnaire } = await import("./questionnaireV2.ts");
  const { recommendationsForToday } = await import("./recommendations.ts");
  const state = useAppStore.getState;
  after(() => raw.close());

  await state().hydrate();
  const q = createQuestionnaire();
  q.answers.available_minutes_day = { state: "answered", value: 25 };
  q.answers.plant_based_capacity_week = { state: "answered", value: 1 };
  await state().saveLifestyleQuestionnaire(q);
  await state().saveUserProfile({ name: "Sam", age: 30, sex: "other", photoDataUri: null });
  const matches = recommendationsForToday(state().ruleBasedRecommendationInputs, {}, getLocalDateKey());
  assert.ok(matches.length >= 1);
  const skippedId = matches[0].challenge.id;
  const meal = CHALLENGES.find(c => c.id !== skippedId && c.id === "plant-based-meal") ?? CHALLENGES.find(c => c.id === "energy-saver");
  await state().offerRound(matches[0].round, () => true);
  assert.equal(state().rounds.length, 1);
  await state().displayed(matches[0], true);
  await state().joinChallenge(meal.id);
  await state().startChallenge(meal.id);
  await state().logActivity();
  assert.ok(state().greenPoints > 0);
  assert.equal(state().skipped.ids.length, 1);
  assert.ok(count("participation") > 0 && count("green_points_transaction") > 0);

  // Pin the previous identity to the first animal and force the next draw to the last.
  const first = ANONYMOUS_ANIMALS[0];
  const last = ANONYMOUS_ANIMALS.at(-1);
  raw.prepare("UPDATE app_profile SET anonymous_name=?, animal_avatar_id=? WHERE id=1")
    .run("Anonymous " + first.name, first.id);
  await state().hydrate();
  const previous = state().anonymousProfile;
  assert.equal(previous.avatarId, first.id);

  const realRandom = Math.random;
  Math.random = () => 0.999999;
  try { await state().resetDevice(); } finally { Math.random = realRandom; }

  const cleared = state();
  assert.equal(cleared.greenPoints, 0);
  assert.deepEqual(cleared.pointsTransactions, []);
  assert.deepEqual(cleared.challengeProgress, {});
  assert.deepEqual(cleared.rounds, []);
  assert.deepEqual(cleared.skipped, { day: "", ids: [] });
  assert.equal(cleared.researchEnabled, false);
  assert.equal(cleared.assessment.kind, "empty");
  assert.equal(cleared.carbonEstimate.total, null);
  assert.equal(cleared.userProfile.name, null);
  assert.equal(cleared.hasCompletedOnboarding, false);
  assert.equal(cleared.anonymousProfile.avatarId, last.id);
  assert.notEqual(cleared.anonymousProfile.displayName, previous.displayName);
  for (const table of ["participation", "green_points_transaction", "activity_log", "challenge_progress",
    "recommendation_round", "round_action", "prediction_cache", "research_consent", "research_opportunity",
    "research_event", "activity_assessment"]) assert.equal(count(table), 0, table);
  assert.equal(count("app_profile"), 1);

  // The stored profile row carries the new identity too, so a restart loads the same one.
  const row = raw.prepare("SELECT anonymous_name AS n, animal_avatar_id AS a, green_points AS g FROM app_profile").get();
  assert.deepEqual({ ...row }, { n: cleared.anonymousProfile.displayName, a: last.id, g: 0 });
});
