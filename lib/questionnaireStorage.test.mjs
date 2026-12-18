import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as modules from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createInitialLifestyleQuestionnaire } from "./lifestyleQuestionnaire.ts";
import { createQuestionnaire, untouched } from "./questionnaireV2.ts";
import { decodeAssessment, parseStoredAssessment } from "./questionnaireStorage.ts";
import { updateAnswer } from "./questionnaireValidation.ts";

const answered = value => ({ state: "answered", value });
const unknown = { state: "unknown", value: null };
const skipped = { state: "skipped", value: null };
const legacy = {
  ...createInitialLifestyleQuestionnaire(),
  car_km_week: answered(40),
  car_occupants_avg: answered(2),
  time_budget_band: answered("1-2 hours"),
  preferred_focus: answered("Transport"),
};

function fixture() {
  const q = createQuestionnaire();
  Object.assign(q.answers, {
    available_minutes_day: answered(0),
    car_km_week: answered(0),
    bus_km_week: unknown,
    train_km_week: skipped,
    electricity_kwh_month: answered(180.5),
    household_size: answered(3),
    existing_habits: answered(["walking_cycling", "energy_saving"]),
    preferred_challenges: answered(["device-longevity", "plant-based-meal"]),
  });
  return q;
}

test("V1 and tagged V1 prefill only compatible fields", () => {
  for (const record of [legacy, { schemaVersion: 1, answers: legacy }]) {
    const decoded = decodeAssessment(record);
    assert.equal(decoded.kind, "legacy");
    assert.deepEqual(decoded.draft.answers.car_km_week, answered(40));
    assert.deepEqual(decoded.draft.answers.preferred_challenges, untouched);
    assert.deepEqual(decoded.draft.answers.available_minutes_day, untouched);
    assert.deepEqual(decoded.legacy, legacy);
  }
});

test("distinguish SQL NULL, invalid JSON, broken V1/V2 and unknown version", () => {
  assert.equal(decodeAssessment(parseStoredAssessment(null)).kind, "empty");
  for (const raw of ["null", "{", "[]", "false", "{}", '{"schemaVersion":2,"answers":{}}']) {
    assert.equal(decodeAssessment(parseStoredAssessment(raw)).kind, "malformed");
  }
  const broken = decodeAssessment({ ...legacy, household_size: answered(-1) });
  assert.equal(broken.kind, "malformed");
  assert.deepEqual(broken.recovered.answers.car_km_week, answered(40));
  assert.equal(decodeAssessment({ schemaVersion: 99 }).kind, "unsupported");
});

// Same driver shim as database.test.mjs, isolated in this Node test process.
const sqlite = await import("node:sqlite").catch(() => null);
const skip = !sqlite || !modules.registerHooks ? "Requires node:sqlite and registerHooks" : false;

test("SQLite and Zustand assessment lifecycle", { skip }, async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const hooks = modules.registerHooks({
    resolve(name, context, next) {
      if (["expo-sqlite", "@react-native-async-storage/async-storage"].includes(name)) {
        return { url: stub, format: "module", shortCircuit: true };
      }
      return next(name, context);
    },
  });
  const storage = await import(stub);
  const root = mkdtempSync(join(tmpdir(), "greenquest-assessment-"));
  const file = join(root, "fixture.db");
  storage.useDatabaseFile(file);
  const db = new sqlite.DatabaseSync(file);
  t.after(() => {
    db.close();
    storage.closeAllDatabases();
    hooks.deregister();
    rmSync(root, { recursive: true, force: true });
  });
  const { useAppStore } = await import("../store/useAppStore.ts");
  const state = useAppStore.getState;
  const raw = () => db.prepare("SELECT lifestyle_questionnaire_json FROM app_profile").get().lifestyle_questionnaire_json;
  const replace = text => db.prepare("UPDATE app_profile SET lifestyle_questionnaire_json = ?").run(text);
  await state().hydrate();
  assert.equal(state().assessment.kind, "empty");
  assert.equal(state().carbonEstimatorInputs, null);
  const v1 = JSON.stringify(legacy);
  const draft = fixture();

  await t.test("load legacy without rewriting or exposing broken records to rules", async () => {
    replace(v1);
    await state().hydrate();
    assert.deepEqual(state().lifestyleQuestionnaire, legacy);
    assert.equal(raw(), v1);
    assert.equal(state().ruleBasedRecommendationInputs, null);
  });

  await t.test("invalid numeric and stale hidden values never reach disk", async () => {
    for (const value of [NaN, -1, 0]) {
      const bad = fixture();
      bad.answers.electricity_kwh_month = answered(value);
      await assert.rejects(state().saveLifestyleQuestionnaire(bad));
      assert.equal(raw(), v1);
    }
  });

  await t.test("forced failure rolls back backup and onboarding, retry succeeds", async () => {
    db.exec(`CREATE TRIGGER fail_save BEFORE UPDATE OF onboarding_complete ON app_profile
      BEGIN SELECT RAISE(ABORT, 'forced write failure'); END;`);
    await assert.rejects(state().saveLifestyleQuestionnaire(draft), /forced write failure/);
    assert.equal(state().hasCompletedOnboarding, false);
    assert.equal(state().assessment.kind, "legacy");
    assert.deepEqual(draft, fixture());
    assert.equal(raw(), v1);
    assert.equal(db.prepare("SELECT onboarding_complete FROM app_profile").get().onboarding_complete, 0);
    const backup = db.prepare("SELECT value FROM app_meta WHERE key LIKE 'assessment_backup_legacy_%'");
    assert.equal(backup.get(), undefined);
    db.exec("DROP TRIGGER fail_save");
    await state().saveLifestyleQuestionnaire(draft);
    assert.equal(backup.get().value, v1);
    assert.equal(state().hasCompletedOnboarding, true);
    assert.deepEqual(JSON.parse(raw()), draft);
  });

  await t.test("hydrate both projections from saved data with distinct missing states", async () => {
    useAppStore.setState({ assessment: { kind: "empty" }, carbonEstimatorInputs: null,
      ruleBasedRecommendationInputs: null, hasCompletedOnboarding: false });
    await state().hydrate();
    assert.equal(state().hasCompletedOnboarding, true);
    assert.equal(state().lifestyleQuestionnaire, null);
    assert.deepEqual(state().assessment.answers, draft);
    assert.deepEqual(state().carbonEstimatorInputs, {
      car_km_week: answered(0), bus_km_week: unknown, train_km_week: skipped,
      electricity_kwh_month: answered(180.5), household_size: answered(3),
    });
    assert.equal(Object.keys(state().ruleBasedRecommendationInputs).length, 11);
    assert.deepEqual(state().ruleBasedRecommendationInputs.preferred_challenges, draft.answers.preferred_challenges);
    assert.deepEqual(state().ruleBasedRecommendationInputs.available_minutes_day, answered(0));
  });

  await t.test("old V2 stays partial until electricity is confirmed and saved", async () => {
    assert.equal(state().carbonEstimate.total, 0);
    await state().saveLifestyleQuestionnaire({ ...draft, carbonContext: ["separatePower"] });
    const saved = state().carbonEstimate;
    assert.ok(saved.total > 0);
    await state().saveLifestyleQuestionnaire(draft);
    assert.equal(state().carbonEstimate.total, 0);
    await state().saveLifestyleQuestionnaire({ ...draft, carbonContext: ["separatePower"] });
    useAppStore.setState({ carbonEstimate: null });
    await state().hydrate();
    assert.deepEqual(state().carbonEstimate, saved);
  });

  await t.test("section edits stay local until one final save refreshes carbon and recommendations", async () => {
    const { advance, edit, reviewPage, sections, startSession, typeNumber } = await import("./assessmentSession.ts");
    const { recommendationsForToday } = await import("./recommendations.ts");
    const ids = () => recommendationsForToday(state().ruleBasedRecommendationInputs, {}, "2026-12-18")
      .map(item => item.challenge.id);
    const before = raw();
    const total = state().carbonEstimate.total;
    let review = { ...startSession(), q: state().assessment.answers, page: reviewPage, visited: sections.length };
    for (const [page, field, value] of [[1, "available_minutes_day", "60"], [2, "car_km_week", "100"],
      [4, "plant_based_capacity_week", "2"]]) {
      const result = advance(typeNumber(edit(review, page), field, value));
      assert.equal(result.submission, undefined);
      assert.equal(result.session.page, reviewPage);
      review = result.session;
    }
    assert.equal(raw(), before);
    assert.deepEqual(ids(), []);
    assert.equal(state().carbonEstimate.total, total);
    const { submission } = advance(review);
    await state().saveLifestyleQuestionnaire(submission);
    assert.deepEqual(JSON.parse(raw()), review.q);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM app_profile").get().n, 1);
    assert.ok(state().carbonEstimate.total > total);
    assert.deepEqual(ids(), ["plant-based-meal"]);
    await state().hydrate();
    assert.deepEqual(state().assessment.answers, review.q);
    assert.deepEqual(ids(), ["plant-based-meal"]);
  });

  await t.test("protect future versions and keep malformed JSON on explicit replacement", async () => {
    const future = '{"schemaVersion":42}';
    replace(future);
    await state().hydrate();
    assert.equal(state().assessment.kind, "unsupported");
    await assert.rejects(state().saveLifestyleQuestionnaire(draft));
    assert.equal(raw(), future);
    replace("{broken");
    await state().hydrate();
    assert.equal(state().assessment.kind, "malformed");
    assert.equal(state().lifestyleQuestionnaire, null);
    await state().saveLifestyleQuestionnaire(draft);
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key LIKE 'assessment_backup_malformed_%'").get().value, "{broken");
  });

  await t.test("edit, resave and reopen file with fresh connection and database module", async () => {
    const edited = updateAnswer(draft, "electricity_kwh_month", unknown).questionnaire;
    await state().saveLifestyleQuestionnaire(edited);
    assert.deepEqual(state().carbonEstimatorInputs.household_size, untouched);
    storage.closeAllDatabases();
    const restarted = await import("./database.ts?assessment-restart");
    const data = await restarted.loadPersistedAppData();
    assert.deepEqual(decodeAssessment(data.lifestyleQuestionnaire), { kind: "v2", answers: edited });
    assert.equal(data.hasCompletedOnboarding, true);
  });
});
