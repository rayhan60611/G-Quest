// Regression tests for lib/database.ts: schema migrations, and the GreenPoints
// ledger (loading, new awards, retries, migrated awards, reloads, the store).
//
// Runs the real database module under Node: `expo-sqlite` and AsyncStorage are
// redirected to the node:sqlite stand-in in ./__test-support__, and every
// "app launch" imports a fresh copy of ./database.ts (its connection cache is
// module state). Historical databases are built from frozen SQL that matches
// the schema each released build wrote:
//   v3   - v1.0.0: profile tables, no participation, no questionnaire column
//   v4-A - 986cd62: v3 + lifestyle_questionnaire_json, stamped 4
//   v4-B - GQUEST-35: v3 + participation tables, stamped 4
//   v5 (broken) - v4-A opened by the merged build before this repair: stamped 5
//          with no participation table.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { CHALLENGES } from "./challenges.ts";

let sqlite = null;
try {
  sqlite = await import("node:sqlite");
} catch {
  sqlite = null;
}
const skip =
  typeof nodeModule.registerHooks !== "function" || !sqlite
    ? "needs Node 22.15+ (node:sqlite and module.registerHooks)"
    : false;

const STUB_URL = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
const STUBBED_MODULES = new Set(["expo-sqlite", "@react-native-async-storage/async-storage"]);

if (!skip) {
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (STUBBED_MODULES.has(specifier)) {
        return { url: STUB_URL, format: "module", shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });
}

const storage = skip ? null : await import(STUB_URL);
const tempRoot = mkdtempSync(join(tmpdir(), "greenquest-migration-"));
let launchCount = 0;
let fileCount = 0;

after(() => {
  storage?.closeAllDatabases();
  rmSync(tempRoot, { recursive: true, force: true });
});

const challenge = (id) => {
  const found = CHALLENGES.find((item) => item.id === id);
  assert.ok(found, `challenge ${id} exists`);
  return found;
};

function newDatabaseFile() {
  fileCount += 1;
  return join(tempRoot, `greenquest-${fileCount}.db`);
}

/** Simulates an app restart: closes connections, loads a fresh database module. */
async function launchApp(path) {
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  launchCount += 1;
  return import(`./database.ts?launch=${launchCount}`);
}

/** Opens the file directly, independent of the app code. */
function withRawDatabase(path, task) {
  const db = new sqlite.DatabaseSync(path);
  try {
    return task(db);
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Historical schemas (frozen copies; never import the current migration code)
// ---------------------------------------------------------------------------

const V3_SCHEMA = `
  CREATE TABLE app_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    answers_json TEXT NOT NULL DEFAULT '{}',
    assessment_step INTEGER NOT NULL DEFAULT 0,
    onboarding_complete INTEGER NOT NULL DEFAULT 0,
    active_challenge_id TEXT,
    green_points INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO app_profile (id) VALUES (1);
  CREATE TABLE app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE activity_assessment (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    car_km_per_week REAL NOT NULL,
    electricity_kwh_per_week REAL NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE challenge_progress (
    challenge_id TEXT PRIMARY KEY NOT NULL,
    progress_count INTEGER NOT NULL DEFAULT 0,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE TABLE activity_log (
    id TEXT PRIMARY KEY NOT NULL,
    challenge_id TEXT NOT NULL,
    label TEXT NOT NULL,
    category TEXT NOT NULL,
    day_label TEXT NOT NULL,
    created_at TEXT NOT NULL,
    points_awarded INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX activity_log_created_at ON activity_log (created_at DESC);
  ALTER TABLE app_profile ADD COLUMN anonymous_name TEXT;
  ALTER TABLE app_profile ADD COLUMN animal_avatar_id TEXT;
  ALTER TABLE app_profile ADD COLUMN user_name TEXT;
  ALTER TABLE app_profile ADD COLUMN user_age INTEGER;
  ALTER TABLE app_profile ADD COLUMN user_sex TEXT;
  ALTER TABLE app_profile ADD COLUMN user_photo_data_uri TEXT;
`;

const PARTICIPATION_SCHEMA = `
  CREATE TABLE participation (
    participation_id TEXT PRIMARY KEY NOT NULL,
    challenge_id TEXT NOT NULL,
    participation_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Joined', 'In Progress', 'Completed')),
    progress_count INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL,
    completed_at TEXT,
    awarded_points INTEGER NOT NULL DEFAULT 0,
    UNIQUE (challenge_id, participation_date)
  );
  CREATE TABLE green_points_transaction (
    transaction_id TEXT PRIMARY KEY NOT NULL,
    participation_id TEXT NOT NULL UNIQUE,
    points INTEGER NOT NULL,
    reason TEXT NOT NULL,
    awarded_at TEXT NOT NULL,
    FOREIGN KEY (participation_id) REFERENCES participation(participation_id) ON DELETE CASCADE
  );
  ALTER TABLE activity_log ADD COLUMN participation_id TEXT
    REFERENCES participation(participation_id);
`;

const QUESTIONNAIRE = { marker: "saved-before-upgrade", diet: "vegetarian" };

/**
 * Saved user data shared by every historical fixture: a completed Plant-Based
 * Meal (15 GreenPoints), Smart Heating Trim one check-in in, two activity log
 * entries and a footprint assessment. Dated now so today's participation exists.
 */
function insertSavedUserData(db, now) {
  db.prepare(
    `UPDATE app_profile
     SET answers_json = ?, assessment_step = 3, onboarding_complete = 1,
         active_challenge_id = 'thermostat-trim', green_points = 15,
         anonymous_name = 'Quiet Owl', animal_avatar_id = 'owl',
         user_name = 'Sam', user_age = 30
     WHERE id = 1`,
  ).run(JSON.stringify({ 0: "car", 1: "mixed" }));
  db.prepare(
    `INSERT INTO activity_assessment VALUES (1, 120, 45, ?)`,
  ).run(now);
  db.prepare(`INSERT INTO app_meta VALUES ('legacy_async_storage_migrated', '1')`).run();
  db.prepare(
    `INSERT INTO challenge_progress VALUES ('plant-based-meal', 1, 15, ?, ?)`,
  ).run(now, now);
  db.prepare(
    `INSERT INTO challenge_progress VALUES ('thermostat-trim', 1, 0, ?, NULL)`,
  ).run(now);
  db.prepare(
    `INSERT INTO activity_log (id, challenge_id, label, category, day_label, created_at, points_awarded)
     VALUES ('log-meal', 'plant-based-meal', 'Enjoy and record one plant-based meal.', 'Food', 'MON', ?, 15)`,
  ).run(now);
  db.prepare(
    `INSERT INTO activity_log (id, challenge_id, label, category, day_label, created_at, points_awarded)
     VALUES ('log-heat', 'thermostat-trim', 'Log one day with trimmed heating or thermostat setback.', 'Energy', 'MON', ?, 0)`,
  ).run(now);
}

/** Builds a database file as a historical app build left it. */
function createHistoricalDatabase(layout, { corruptProgressDate = false } = {}) {
  const path = newDatabaseFile();
  const now = new Date().toISOString();
  withRawDatabase(path, (db) => {
    db.exec("BEGIN");
    db.exec(V3_SCHEMA);
    insertSavedUserData(db, now);
    if (layout === "v4-A" || layout === "v5-broken") {
      db.exec("ALTER TABLE app_profile ADD COLUMN lifestyle_questionnaire_json TEXT");
      db.prepare("UPDATE app_profile SET lifestyle_questionnaire_json = ? WHERE id = 1").run(
        JSON.stringify(QUESTIONNAIRE),
      );
    }
    if (layout === "v4-B") {
      db.exec(PARTICIPATION_SCHEMA);
      const today = localDateKey(new Date());
      db.prepare(
        `INSERT INTO participation VALUES ('p-meal', 'plant-based-meal', ?, 'Completed', 1, ?, ?, 15)`,
      ).run(today, now, now);
      db.prepare(
        `INSERT INTO participation VALUES ('p-heat', 'thermostat-trim', ?, 'In Progress', 1, ?, NULL, 0)`,
      ).run(today, now);
      db.prepare(
        `INSERT INTO green_points_transaction VALUES ('tx-meal', 'p-meal', 15, 'Migrated completion', ?)`,
      ).run(now);
    }
    if (corruptProgressDate) {
      db.prepare(
        `INSERT INTO challenge_progress VALUES ('bike-commute', 0, 0, 'not a date', NULL)`,
      ).run();
    }
    db.exec("COMMIT");
    const version = { v3: 3, "v4-A": 4, "v4-B": 4, "v5-broken": 5 }[layout];
    db.exec(`PRAGMA user_version = ${version}`);
  });
  return path;
}

function localDateKey(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ---------------------------------------------------------------------------
// Inspection helpers
// ---------------------------------------------------------------------------

function inspect(path) {
  return withRawDatabase(path, (db) => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => row.name);
    const columns = (table) =>
      tables.includes(table)
        ? db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name)
        : [];
    const rows = (sql) => db.prepare(sql).all().map((row) => ({ ...row }));
    return {
      userVersion: db.prepare("PRAGMA user_version").get().user_version,
      tables,
      profileColumns: columns("app_profile"),
      activityColumns: columns("activity_log"),
      profile: { ...db.prepare("SELECT * FROM app_profile WHERE id = 1").get() },
      assessment: rows("SELECT * FROM activity_assessment"),
      legacyProgress: rows("SELECT * FROM challenge_progress ORDER BY challenge_id"),
      activityIds: rows("SELECT id FROM activity_log ORDER BY id").map((row) => row.id),
      participations: tables.includes("participation")
        ? rows(
            `SELECT participation_id, challenge_id, status, progress_count, awarded_points
             FROM participation ORDER BY challenge_id, participation_date`,
          )
        : null,
      ledger: tables.includes("green_points_transaction")
        ? rows(
            `SELECT transaction_id, participation_id, points
             FROM green_points_transaction ORDER BY transaction_id`,
          )
        : null,
    };
  });
}

const ledgerSum = (state) => state.ledger.reduce((total, row) => total + row.points, 0);

/** Every saved value from insertSavedUserData is still present after migration. */
function assertUserDataPreserved(state, { questionnaire }) {
  assert.equal(state.profile.green_points, 15);
  assert.equal(state.profile.active_challenge_id, "thermostat-trim");
  assert.equal(state.profile.anonymous_name, "Quiet Owl");
  assert.equal(state.profile.animal_avatar_id, "owl");
  assert.equal(state.profile.user_name, "Sam");
  assert.equal(state.profile.assessment_step, 3);
  assert.equal(state.profile.onboarding_complete, 1);
  assert.deepEqual(JSON.parse(state.profile.answers_json), { 0: "car", 1: "mixed" });
  assert.equal(
    state.profile.lifestyle_questionnaire_json,
    questionnaire ? JSON.stringify(QUESTIONNAIRE) : null,
  );
  assert.equal(state.assessment.length, 1);
  assert.equal(state.assessment[0].car_km_per_week, 120);
  assert.deepEqual(
    state.legacyProgress.map((row) => [row.challenge_id, row.progress_count, row.points_awarded]),
    [
      ["plant-based-meal", 1, 15],
      ["thermostat-trim", 1, 0],
    ],
  );
  assert.deepEqual(state.activityIds, ["log-heat", "log-meal"]);
}

/** Current schema: version 11, participation tables and the added columns. */
function assertCurrentSchema(state) {
  assert.equal(state.userVersion, 11);
  for (const table of ["research_consent","research_opportunity","research_event","prediction_cache","recommendation_round","round_action"]) assert.ok(state.tables.includes(table));
  assert.ok(state.tables.includes("participation"));
  assert.ok(state.tables.includes("green_points_transaction"));
  assert.ok(state.activityColumns.includes("participation_id"));
  assert.ok(state.profileColumns.includes("lifestyle_questionnaire_json"));
}

/** Legacy progress became one participation each; one ledger row covers the 15 points. */
function assertMigratedParticipation(state) {
  assert.deepEqual(
    state.participations.map((row) => [
      row.challenge_id,
      row.status,
      row.progress_count,
      row.awarded_points,
    ]),
    [
      ["plant-based-meal", "Completed", 1, 15],
      ["thermostat-trim", "In Progress", 1, 0],
    ],
  );
  assert.equal(state.ledger.length, 1);
  assert.equal(ledgerSum(state), state.profile.green_points);
}

async function assertAppLoads(database, { questionnaire }) {
  const data = await database.loadPersistedAppData();
  assert.equal(data.greenPoints, 15);
  assert.equal(data.completedCount, 1);
  assert.equal(data.activeChallengeId, "thermostat-trim");
  assert.equal(data.challengeProgress["plant-based-meal"].status, "Completed");
  assert.equal(data.challengeProgress["thermostat-trim"].status, "In Progress");
  assert.equal(data.challengeProgress["thermostat-trim"].progressCount, 1);
  assert.equal(data.activities.length, 2);
  assert.deepEqual(data.lifestyleQuestionnaire, questionnaire ? QUESTIONNAIRE : null);
  assert.equal(data.anonymousProfile.displayName, "Quiet Owl");
  assertMigratedHistory(data);
}

/** The legacy 15-point completion appears in the history read by the app. */
function assertMigratedHistory(data) {
  assert.equal(data.pointsTransactions.length, 1);
  const [migrated] = data.pointsTransactions;
  assert.equal(migrated.points, 15);
  assert.equal(migrated.reason, "Migrated completion");
  assert.equal(
    migrated.participationId,
    data.challengeProgress["plant-based-meal"].participationId,
  );
  assert.ok(!Number.isNaN(Date.parse(migrated.awardedAt)));
  assert.equal(typeof migrated.transactionId, "string");
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

test("fresh installation creates the version 11 schema", { skip }, async () => {
  const path = newDatabaseFile();
  const database = await launchApp(path);
  await database.initializeDatabase();

  const state = inspect(path);
  assertCurrentSchema(state);
  assert.deepEqual(state.participations, []);
  assert.deepEqual(state.ledger, []);
  assert.equal(state.profile.green_points, 0);

  const data = await database.loadPersistedAppData();
  assert.equal(data.greenPoints, 0);
  assert.deepEqual(data.challengeProgress, {});
  assert.deepEqual(data.pointsTransactions, []);

  const relaunched = await launchApp(path);
  await relaunched.initializeDatabase();
  assert.deepEqual(inspect(path), state, "a second launch changes nothing");
});

const UPGRADES = [
  { layout: "v3", label: "upgrade from schema version 3 (v1.0.0)", questionnaire: false },
  { layout: "v4-A", label: "upgrade from version 4-A (986cd62)", questionnaire: true },
  {
    layout: "v5-broken",
    label: "repair of a version 5 database missing the participation table",
    questionnaire: true,
  },
  { layout: "v4-B", label: "upgrade from version 4-B (GQUEST-35)", questionnaire: false },
];

for (const { layout, label, questionnaire } of UPGRADES) {
  test(`${label} keeps all saved data`, { skip }, async () => {
    const path = createHistoricalDatabase(layout);
    const before = inspect(path);
    if (layout === "v5-broken") {
      assert.equal(before.userVersion, 5);
      assert.ok(!before.tables.includes("participation"), "fixture is the broken layout");
    }

    const database = await launchApp(path);
    await database.initializeDatabase();

    const state = inspect(path);
    assertCurrentSchema(state);
    assertUserDataPreserved(state, { questionnaire });
    assertMigratedParticipation(state);
    if (layout === "v4-B") {
      assert.deepEqual(state.participations, before.participations, "existing rows untouched");
      assert.deepEqual(state.ledger, before.ledger, "existing ledger untouched");
    }
    await assertAppLoads(database, { questionnaire });
  });

  test(`${label}: running the migration twice adds no rows`, { skip }, async () => {
    const path = createHistoricalDatabase(layout);
    await (await launchApp(path)).initializeDatabase();
    const first = inspect(path);

    const relaunched = await launchApp(path);
    await relaunched.initializeDatabase();
    const second = inspect(path);

    assert.deepEqual(second, first, "second launch leaves the database unchanged");
    assert.equal(second.participations.length, 2);
    assert.equal(second.ledger.length, 1);
    await assertAppLoads(relaunched, { questionnaire });
  });

  test(`${label}: check-ins work after migration`, { skip }, async () => {
    const path = createHistoricalDatabase(layout);
    const database = await launchApp(path);
    await database.initializeDatabase();
    const heating = challenge("thermostat-trim");

    const second = await database.recordChallengeActivity(heating);
    assert.equal(second.logged, true);
    assert.equal(second.progress.progressCount, 2);
    assert.equal(second.greenPoints, 15, "no reward before the target");
    assert.equal(second.transaction, null, "no transaction before the target");

    const third = await database.recordChallengeActivity(heating);
    assert.equal(third.logged, true);
    assert.equal(third.progress.status, "Completed");
    assert.equal(third.greenPoints, 15 + heating.greenPoints);
    assert.ok(third.transaction, "the completing check-in returns its award");
    assert.equal(third.transaction.points, heating.greenPoints);
    assert.equal(third.transaction.participationId, third.progress.participationId);
    assert.equal(third.transaction.reason, `Completed ${heating.title} (self-reported)`);
    assert.equal(third.transaction.awardedAt, third.progress.completedAt);

    const retry = await database.recordChallengeActivity(heating);
    assert.equal(retry.logged, false, "a retried check-in is not logged");
    assert.equal(retry.greenPoints, 15 + heating.greenPoints, "and awards nothing");
    assert.equal(retry.transaction, null, "and returns no transaction");

    const state = inspect(path);
    assert.equal(state.ledger.length, 2);
    assert.equal(ledgerSum(state), state.profile.green_points);
    assert.equal(state.activityIds.length, 4);
    assert.ok(
      state.ledger.some((row) => row.transaction_id === third.transaction.transactionId),
      "the returned transaction is the stored row",
    );

    // Points and history survive a reload: newest award first, migrated one kept.
    const relaunched = await launchApp(path);
    const data = await relaunched.loadPersistedAppData();
    assert.equal(data.greenPoints, 15 + heating.greenPoints);
    assert.equal(data.completedCount, 2);
    assert.equal(data.pointsTransactions.length, 2);
    assert.deepEqual(data.pointsTransactions[0], third.transaction);
    assert.equal(data.pointsTransactions[1].reason, "Migrated completion");
    assert.equal(
      data.pointsTransactions.reduce((total, entry) => total + entry.points, 0),
      data.greenPoints,
    );
  });
}

test("fresh installation: join, start and complete a challenge awards once", { skip }, async () => {
  const path = newDatabaseFile();
  const database = await launchApp(path);
  await database.initializeDatabase();
  const meal = challenge("plant-based-meal");

  await database.setActiveChallenge(meal.id);
  await database.startChallenge(meal.id);
  const done = await database.recordChallengeActivity(meal);
  assert.equal(done.logged, true);
  assert.equal(done.greenPoints, meal.greenPoints);
  assert.equal(done.transaction?.points, meal.greenPoints);
  const retry = await database.recordChallengeActivity(meal);
  assert.equal(retry.logged, false);
  assert.equal(retry.transaction, null);

  const state = inspect(path);
  assert.equal(state.ledger.length, 1);
  assert.equal(ledgerSum(state), meal.greenPoints);

  const relaunched = await launchApp(path);
  const data = await relaunched.loadPersistedAppData();
  assert.equal(data.greenPoints, meal.greenPoints);
  assert.deepEqual(data.pointsTransactions, [done.transaction]);
});

test("loads the ledger newest first, including awards from earlier days", { skip }, async () => {
  const path = createHistoricalDatabase("v4-B");
  // An older completion from an earlier day, recorded by GQUEST-35.
  withRawDatabase(path, (db) => {
    db.prepare(
      `INSERT INTO participation VALUES
         ('p-old', 'plant-based-meal', '2026-01-05', 'Completed', 1,
          '2026-01-05T09:00:00.000Z', '2026-01-05T09:05:00.000Z', 15)`,
    ).run();
    db.prepare(
      `INSERT INTO green_points_transaction VALUES
         ('tx-old', 'p-old', 15, 'Completed Plant-Based Meal (self-reported)', '2026-01-05T09:05:00.000Z')`,
    ).run();
    db.prepare("UPDATE app_profile SET green_points = 30 WHERE id = 1").run();
  });

  const database = await launchApp(path);
  const data = await database.loadPersistedAppData();
  assert.deepEqual(
    data.pointsTransactions.map((entry) => [entry.transactionId, entry.points]),
    [
      ["tx-meal", 15],
      ["tx-old", 15],
    ],
  );
  assert.deepEqual(data.pointsTransactions[1], {
    transactionId: "tx-old",
    participationId: "p-old",
    points: 15,
    reason: "Completed Plant-Based Meal (self-reported)",
    awardedAt: "2026-01-05T09:05:00.000Z",
  });
  assert.equal(data.greenPoints, 30);
});

test("store: logActivity adds the new award and balance at once", { skip }, async () => {
  const path = createHistoricalDatabase("v4-A");
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  const { useAppStore } = await import("../store/useAppStore.ts");
  const heating = challenge("thermostat-trim");

  await useAppStore.getState().hydrate();
  assertMigratedHistory(useAppStore.getState());
  assert.equal(useAppStore.getState().greenPoints, 15);

  const log = useAppStore.getState().logActivity;
  const [second, repeated] = await Promise.all([log(), log()]);
  assert.equal(second.logged, true);
  assert.equal(repeated.logged, false);
  assert.equal(repeated.progress.progressCount, 2);
  assert.equal(useAppStore.getState().completedCount, 1);
  assert.equal(second.transaction, null);
  assert.equal(useAppStore.getState().pointsTransactions.length, 1);
  assert.equal(useAppStore.getState().greenPoints, 15);

  const third = await useAppStore.getState().logActivity();
  const afterAward = useAppStore.getState();
  assert.equal(afterAward.greenPoints, 15 + heating.greenPoints);
  assert.equal(afterAward.pointsTransactions.length, 2);
  assert.deepEqual(afterAward.pointsTransactions[0], third.transaction);
  assert.equal(afterAward.completedCount, 2);

  const retry = await useAppStore.getState().logActivity();
  assert.equal(retry.transaction, null);
  assert.equal(useAppStore.getState().pointsTransactions.length, 2, "retry adds no history");
  assert.equal(useAppStore.getState().greenPoints, 15 + heating.greenPoints);

  // What the store shows matches what a fresh launch loads from the database.
  const relaunched = await launchApp(path);
  const data = await relaunched.loadPersistedAppData();
  assert.deepEqual(data.pointsTransactions, useAppStore.getState().pointsTransactions);
  assert.equal(data.greenPoints, useAppStore.getState().greenPoints);
});

for (const layout of ["v3", "v4-A", "v5-broken"]) {
  test(`${layout}: a failed participation migration rolls back without data loss`, { skip }, async () => {
    const path = createHistoricalDatabase(layout, { corruptProgressDate: true });
    const before = inspect(path);

    const database = await launchApp(path);
    await assert.rejects(database.initializeDatabase(), /invalid date/);

    const after = inspect(path);
    assert.ok(!after.tables.includes("participation"), "no participation table left behind");
    assert.ok(!after.tables.includes("green_points_transaction"), "no ledger table left behind");
    assert.ok(!after.activityColumns.includes("participation_id"), "activity_log unchanged");
    assert.deepEqual(after.profile, before.profile);
    assert.deepEqual(after.legacyProgress, before.legacyProgress);
    assert.deepEqual(after.activityIds, before.activityIds);
    assert.deepEqual(after.assessment, before.assessment);
    // v3 stays at 3. v4-A's questionnaire step commits before the repair runs,
    // so it is left in the v5-broken layout, which the next launch repairs.
    assert.equal(after.userVersion, layout === "v3" ? 3 : 5);

    // Once the bad row is corrected, the next launch completes the migration.
    withRawDatabase(path, (db) => {
      db.prepare("DELETE FROM challenge_progress WHERE challenge_id = 'bike-commute'").run();
    });
    const relaunched = await launchApp(path);
    await relaunched.initializeDatabase();
    const repaired = inspect(path);
    assertCurrentSchema(repaired);
    assertUserDataPreserved(repaired, { questionnaire: layout !== "v3" });
    assertMigratedParticipation(repaired);
  });
}

test("join, start and check-in enforce catalog targets, identity and reward amounts", { skip }, async () => {
  const path = newDatabaseFile();
  const db = await launchApp(path);
  const quest = challenge("garden-composting");
  await assert.rejects(db.setActiveChallenge("missing"), /Unknown/);
  await assert.rejects(db.startChallenge(quest.id), /Join/);
  const joined = await db.setActiveChallenge(quest.id);
  assert.deepEqual(await db.setActiveChallenge(quest.id), joined);
  await assert.rejects(db.recordChallengeActivity(quest), /Start/);
  const started = await db.startChallenge(quest.id);
  assert.deepEqual(await db.startChallenge(quest.id), started);
  await assert.rejects(db.recordChallengeActivity(quest, { ...started, participationId: "other" }), /another/);
  const altered = { ...quest, targetCount: 1, greenPoints: 999 };
  const first = await db.recordChallengeActivity(altered, started);
  assert.equal(first.progress.status, "In Progress");
  assert.equal(first.greenPoints, 0);
  const restarted = await launchApp(path);
  const resumed = (await restarted.loadPersistedAppData()).challengeProgress[quest.id];
  assert.deepEqual(resumed, first.progress);
  assert.equal((await restarted.recordChallengeActivity(quest, started)).logged, false);
  const done = await restarted.recordChallengeActivity(altered, resumed);
  assert.equal(done.greenPoints, quest.greenPoints);
  assert.equal(done.progress.status, "Completed");
  await assert.rejects(restarted.setActiveChallenge(quest.id), /completed/);
  await assert.rejects(restarted.startChallenge(quest.id), /cannot be started/);
  assert.equal(inspect(path).activityIds.length, 2);
  assert.equal(inspect(path).ledger.length, 1);
});

test("local midnight does not end an open attempt: it continues with its progress", { skip }, async t => {
  const path = newDatabaseFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 18, 23, 59, 59).getTime() });
  const quest = challenge("garden-composting"); // needs two check-ins
  await db.setActiveChallenge(quest.id);
  await db.startChallenge(quest.id);
  const { progress } = await db.recordChallengeActivity(quest);
  assert.equal(progress.participationDate, "2026-12-18");
  t.mock.timers.tick(1000); // 2026-12-19 00:00:00
  // Accepting again on the next day reuses the same attempt; nothing is reset.
  const next = await db.setActiveChallenge(quest.id);
  assert.equal(next.participationId, progress.participationId);
  assert.equal(next.participationDate, "2026-12-18");
  assert.equal(next.progressCount, 1);
  const second = await db.recordChallengeActivity(quest, progress);
  assert.equal(second.logged, true);
  assert.equal(second.progress.progressCount, 2);
  assert.equal(second.progress.status, "Completed");
  assert.equal(second.progress.completedDate, "2026-12-19"); // completed on day 2 of the attempt
  const state = inspect(path);
  assert.deepEqual(state.participations.map(p => [p.status,p.progress_count]), [["Completed",2]]);
  assert.deepEqual(withRawDatabase(path, raw => raw.prepare(
    "SELECT participation_date AS d, completed_date AS c FROM participation").all().map(r => [r.d, r.c])),
    [["2026-12-18","2026-12-19"]]);
  assert.equal(state.ledger.length, 1);
  assert.equal(second.greenPoints, quest.greenPoints);
  assert.equal(state.activityIds.length, 2);
});

test("award rollback, retry and restart repair the cache without duplicating history", { skip }, async () => {
  const path = newDatabaseFile();
  const db = await launchApp(path);
  const meal = challenge("plant-based-meal");
  await db.setActiveChallenge(meal.id);
  const started = await db.startChallenge(meal.id);
  withRawDatabase(path, raw => raw.exec(`
    CREATE TRIGGER reject_balance BEFORE UPDATE OF green_points ON app_profile
    BEGIN SELECT RAISE(ABORT, 'balance write failed'); END;`));
  await assert.rejects(db.recordChallengeActivity(meal, started), /balance write failed/);
  const failed = inspect(path);
  assert.equal(failed.ledger.length, 0);
  assert.equal(failed.activityIds.length, 0);
  assert.equal(failed.participations[0].status, "In Progress");
  assert.equal(failed.participations[0].progress_count, 0);
  withRawDatabase(path, raw => raw.exec("DROP TRIGGER reject_balance"));
  const done = await db.recordChallengeActivity(meal, started);
  assert.equal(done.greenPoints, meal.greenPoints);
  for (const drift of [0, 999]) {
    withRawDatabase(path, raw => raw.prepare("UPDATE app_profile SET green_points = ?").run(drift));
    const restarted = await launchApp(path);
    const data = await restarted.loadPersistedAppData();
    assert.equal(data.greenPoints, meal.greenPoints);
    assert.deepEqual(data.pointsTransactions, [done.transaction]);
    assert.equal(inspect(path).profile.green_points, meal.greenPoints);
    assert.equal((await restarted.recordChallengeActivity(meal)).logged, false);
  }
});

test("one reward per local date survives a restart across midnight", { skip }, async t => {
  const path = newDatabaseFile();
  const db = await launchApp(path);
  const quest = challenge("zero-food-waste");
  await db.initializeDatabase();
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 18, 23, 59, 59).getTime() });
  await db.setActiveChallenge(quest.id);
  const first = await db.startChallenge(quest.id);
  await db.recordChallengeActivity(quest, first);
  t.mock.timers.tick(1000);
  const next = await launchApp(path);
  await next.setActiveChallenge(quest.id);
  const second = await next.startChallenge(quest.id);
  await assert.rejects(next.recordChallengeActivity(quest, first), /another/);
  const done = await next.recordChallengeActivity(quest, second);
  assert.equal(done.greenPoints, 2 * quest.greenPoints);
  assert.equal((await next.recordChallengeActivity(quest, second)).logged, false);
  const data = await (await launchApp(path)).loadPersistedAppData();
  assert.equal(data.completedCount, 2);
  assert.equal(data.greenPoints, 2 * quest.greenPoints);
  assert.deepEqual(data.pointsTransactions.map(tx => tx.participationId),
    [second.participationId, first.participationId]);
});

test("production gate forbids consent, collection and export, including stale consent", { skip }, async () => {
  const path = newDatabaseFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await assert.rejects(db.changeResearchConsent(true), /unavailable/);
  withRawDatabase(path, raw => raw.exec("INSERT INTO research_consent VALUES(1,lower(hex(randomblob(16))),'old','2026-01-01')"));
  const meal = challenge("plant-based-meal");
  assert.equal(await db.recordExposure({ challenge:meal.id, day:localDateKey(new Date()), source:"rules" }), null);
  await db.setActiveChallenge(meal.id);
  await db.startChallenge(meal.id);
  assert.equal((await db.recordChallengeActivity(meal)).greenPoints,meal.greenPoints);
  assert.equal((await db.researchStatus()).enabled,false);
  await assert.rejects(db.exportResearch(), /unavailable/);
  assert.equal(withRawDatabase(path, raw => raw.prepare("SELECT COUNT(*) AS n FROM research_event").get().n),0);
  await db.changeResearchConsent(false);
  assert.equal(withRawDatabase(path, raw => raw.prepare("SELECT COUNT(*) AS n FROM research_consent").get().n),0);
});

test("v5 upgrade preserves gameplay and reset rollback leaves all SQLite rows intact", { skip }, async () => {
  const path = createHistoricalDatabase("v4-B");
  withRawDatabase(path, db => db.exec("ALTER TABLE app_profile ADD COLUMN lifestyle_questionnaire_json TEXT; PRAGMA user_version=5;"));
  const db = await launchApp(path);
  const saved = await db.loadPersistedAppData();
  assert.equal(saved.greenPoints,15);
  assertCurrentSchema(inspect(path));
  withRawDatabase(path, raw => raw.exec(`
    CREATE TRIGGER fail_reset BEFORE DELETE ON app_profile BEGIN SELECT RAISE(ABORT,'reset failed'); END;
  `));
  await assert.rejects(db.resetLocalData(), /reset failed/);
  assert.deepEqual(await db.loadPersistedAppData(), saved);
  withRawDatabase(path, raw => raw.exec("DROP TRIGGER fail_reset"));
  await db.resetLocalData();
  const fresh = await (await launchApp(path)).loadPersistedAppData();
  assert.equal(fresh.greenPoints,0);
  assert.equal(fresh.hasCompletedOnboarding,false);
  assert.equal(fresh.userProfile.name,null);
  assert.equal(fresh.userProfile.photoDataUri,null);
  assert.equal(fresh.activityInputs,null);
  assert.deepEqual(fresh.challengeProgress,{});
  assert.deepEqual(fresh.pointsTransactions,[]);
  assert.deepEqual(fresh.activities,[]);
  assert.deepEqual(fresh.answers,{});
});

test("v6 upgrade, per-candidate cache persistence and consent-safe reuse", { skip }, async () => {
  const { createHash } = await import("node:crypto");
  const { fixture, review } = await import("./__test-support__/mockInference.mjs");
  const { createOnlineSession } = await import("./onlineRecommendations.ts");
  const { createQuestionnaire } = await import("./questionnaireV2.ts");
  const { buildRuleBasedRecommendationInputs } = await import("./questionnaireAdapters.ts");
  const path = newDatabaseFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  withRawDatabase(path, raw => raw.exec("DROP TABLE prediction_cache; PRAGMA user_version=6"));
  db = await launchApp(path);
  await db.initializeDatabase();
  assertCurrentSchema(inspect(path));
  const q = createQuestionnaire();
  const answered = value => ({state:"answered", value});
  q.answers.available_minutes_day = answered(15);
  q.answers.electricity_control = answered("full_control");
  q.answers.device_maintenance_ability = answered("independent");
  await db.saveLifestyleQuestionnaire(q);
  const inputs = buildRuleBasedRecommendationInputs(q);
  const day = "2026-12-20";
  const sent = [];
  let offline = false;
  function session(model = "fixture-v1") {
    review({...fixture.approval, model});
    return createOnlineSession({
      enabled:true, origin:"https://synthetic.invalid", model,
      storage:{cache: db.predictionCache, digest: async text => createHash("sha256").update(text).digest("hex")},
      isOffline: async () => offline,
    }, async (_, { body }) => {
      const { candidates } = JSON.parse(body);
      sent.push(candidates.map(c => c.challenge_id));
      return {ok:true, json:async () => candidates.map(c => ({
        challenge_id:c.challenge_id, schema_version:c.version, model_version:model,
        probabilities:{Easy:.5,Medium:.3,Hard:.2}, ignored:"must-not-persist",
      }))};
    });
  }
  const rows = () => withRawDatabase(path, raw => raw.prepare("SELECT * FROM prediction_cache").all());
  let online = session();
  const start = Date.now();
  await online.reset(true);
  await online.request(inputs,{},day,["device-longevity"]);
  assert.deepEqual(sent,[["energy-saver"]]);
  const [record] = rows();
  assert.deepEqual(Object.keys(record).sort(), ["challenge_id","easy","expires","feature_version",
    "fingerprint","hard","medium","model_version","schema_version"]);
  assert.match(record.fingerprint,/^[a-f0-9]{64}$/);
  assert.ok(record.expires >= start + 7 * 86400000 && record.expires <= Date.now() + 7 * 86400000);
  assert.equal(online.metrics().requests,1);
  assert.ok(online.metrics().requestBytes > 0);

  db = await launchApp(path);
  await db.initializeDatabase();
  online = session();
  await online.request(inputs,{},day);
  assert.equal(online.state.getState().consent,false);
  assert.equal(online.metrics().cacheHits,0);
  await online.reset(true);
  assert.equal(online.state.getState().ranks,undefined);
  await online.request(inputs,{},day);
  assert.deepEqual(sent,[["energy-saver"],["device-longevity"]]);
  assert.equal(online.metrics().cacheHits,1);
  assert.equal(rows().length,2);
  offline = true;
  await online.request(inputs,{},day);
  assert.equal(online.state.getState().status,"ready");
  assert.equal(online.metrics().cacheHits,3);
  assert.equal(sent.length,2);

  withRawDatabase(path, raw => raw.exec("UPDATE prediction_cache SET expires=1 WHERE challenge_id='energy-saver'"));
  await online.request(inputs,{},day);
  assert.equal(online.state.getState().status,"fallback");
  assert.equal(online.metrics().fallbacks,1);
  assert.equal(sent.length,2);
  assert.equal(rows().length,1);
  offline = false;
  await online.request(inputs,{},day);
  assert.deepEqual(sent.at(-1),["energy-saver"]);
  for (const field of ["schema_version","feature_version","fingerprint","model_version","easy"]) {
    withRawDatabase(path, raw => raw.exec("UPDATE prediction_cache SET " + field +
      (field === "easy" ? "=2" : "='invalid'") + " WHERE challenge_id='energy-saver'"));
    const before = sent.length;
    await online.request(inputs,{},day);
    assert.equal(sent.length,before+1);
    assert.deepEqual(sent.at(-1),["energy-saver"]);
  }
  const changed = {...inputs,existing_habits:answered(["energy_saving"])};
  await online.request(changed,{},day);
  assert.equal(sent.at(-1).length,2);
  await online.request({...changed,existing_habits:answered(["none"])},{},day);
  assert.deepEqual(sent.at(-1),["energy-saver"]);
  const updated = session("fixture-v2");
  await updated.reset(true);
  await updated.request(inputs,{},day);
  assert.equal(sent.at(-1).length,2);
  await updated.reset(false);
  assert.equal(rows().length,0);
  await updated.reset(true);
  await updated.request(inputs,{},day);
  assert.equal(rows().length,2);
  q.answers.available_minutes_day = answered(30);
  await db.saveLifestyleQuestionnaire(q);
  assert.equal(rows().length,0);
  await updated.request(buildRuleBasedRecommendationInputs(q),{},day);
  assert.equal(rows().length,2);
  await db.resetLocalData();
  assert.equal(rows().length,0);
});

async function syntheticOffer() {
  const { getLocalDateKey } = await import("./participation.ts");
  const { categorySet } = await import("./rounds.ts");
  const day = getLocalDateKey();
  const ids = ["energy-saver", "plant-based-meal", "device-longevity"];
  return { id:"round:"+day, day, key:categorySet(ids), items:ids.map((categoryId,i) => {
    const difficulty = ["Easy","Medium","Hard"][i];
    return {categoryId,difficulty,variantId:categoryId+":"+difficulty,status:"offered"};
  }) };
}

test("round transaction rollback, retry, restart, skips, completion and reset without research", {skip}, async () => {
  const path = newDatabaseFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  const offer = await syntheticOffer();
  withRawDatabase(path, raw => raw.exec("CREATE TRIGGER broken BEFORE INSERT ON round_action WHEN NEW.position=1 BEGIN SELECT RAISE(ABORT,'broken action'); END;"));
  await assert.rejects(db.saveOffer(offer), /broken action/);
  withRawDatabase(path, raw => {
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM recommendation_round").get().n,0);
    raw.exec("DROP TRIGGER broken");
  });
  assert.deepEqual(await db.saveOffer(offer),[offer]);
  db = await launchApp(path);
  assert.deepEqual(await db.saveOffer(offer),[offer]);
  const [a,b,c] = offer.items;
  await db.skipAction(offer.day,b.categoryId);
  await assert.rejects(db.setActiveChallenge(b.categoryId,undefined,b.variantId),/no longer/);
  await db.setActiveChallenge(a.categoryId,undefined,a.variantId);
  await db.startChallenge(a.categoryId);
  db = await launchApp(path);
  const loaded = await db.loadPersistedAppData();
  assert.equal(loaded.challengeProgress[a.categoryId].variantId,a.variantId);
  const quest = challenge(a.categoryId);
  assert.equal((await db.recordChallengeActivity(quest)).logged,true);
  assert.equal((await db.recordChallengeActivity(quest)).logged,false);
  await db.setActiveChallenge(c.categoryId);
  const state = await db.loadPersistedAppData();
  assert.deepEqual(state.rounds[0].items.map(i=>i.status),["completed","skipped","offered"]);
  assert.equal(state.greenPoints,quest.greenPoints);
  await db.resetLocalData();
  assert.deepEqual((await db.loadPersistedAppData()).rounds,[]);
});

test("schema 7 upgrade preserves an active library challenge", {skip}, async () => {
  const path = newDatabaseFile();
  const db = await launchApp(path);
  const joined = await db.setActiveChallenge("energy-saver");
  withRawDatabase(path, raw => raw.exec("DROP TABLE round_action; DROP TABLE recommendation_round; PRAGMA user_version=7;"));
  const state = await (await launchApp(path)).loadPersistedAppData();
  assert.deepEqual(state.rounds,[]);
  assert.deepEqual(state.challengeProgress["energy-saver"],joined);
});

test("SQLite independently rejects reordered triples until local day 21", {skip}, async () => {
  const db = await launchApp(newDatabaseFile());
  await db.initializeDatabase();
  const { insertOffer, readRounds } = await import("./roundStorage.ts");
  const connection = await storage.openDatabaseAsync();
  const offer = await syntheticOffer();
  const save = day => connection.withTransactionAsync(() => insertOffer(connection, {
    ...offer, day, id:"round:"+day,
  }));
  await save("2026-10-10");
  offer.items.reverse();
  await assert.rejects(save("2026-10-30"), /Recently offered/);
  await save("2026-10-31");
  assert.deepEqual((await readRounds(connection)).map(r => r.day), ["2026-10-31","2026-10-10"]);
});

test("failed partial refresh restores the saved local round without changing completed work", {skip}, async () => {
  const { createHash } = await import("node:crypto");
  const { fixture, review } = await import("./__test-support__/mockInference.mjs");
  const { createOnlineSession } = await import("./onlineRecommendations.ts");
  const { recommendationsForToday } = await import("./recommendations.ts");
  const { createQuestionnaire } = await import("./questionnaireV2.ts");
  const { buildRuleBasedRecommendationInputs } = await import("./questionnaireAdapters.ts");
  review(fixture.approval);
  const path = newDatabaseFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const q = createQuestionnaire();
  const answered = value => ({state:"answered", value});
  q.answers.available_minutes_day = answered(30);
  q.answers.electricity_control = answered("full_control");
  q.answers.plant_based_capacity_week = answered(2);
  q.answers.device_maintenance_ability = answered("independent");
  await db.saveLifestyleQuestionnaire(q);
  const offer = await syntheticOffer();
  await db.saveOffer(offer);
  const [done, meal, device] = offer.items;
  await db.setActiveChallenge(done.categoryId, undefined, done.variantId);
  await db.startChallenge(done.categoryId);
  await db.recordChallengeActivity(challenge(done.categoryId));
  const before = await db.loadPersistedAppData();
  assert.equal(before.completedCount, 1);
  assert.equal(before.rounds[0].items[0].status, "completed");
  assert.ok(before.greenPoints > 0);

  const inputs = buildRuleBasedRecommendationInputs(q);
  const sent = [];
  let offline = true;
  const session = createOnlineSession({
    enabled:true, origin:fixture.approval.origin, model:fixture.approval.model,
    storage:{cache:db.predictionCache, digest:async key => createHash("sha256").update(key).digest("hex")},
    isOffline:async () => offline,
  }, async (_, {body}) => {
    const { candidates } = JSON.parse(body);
    sent.push(candidates.map(c => c.challenge_id));
    if (sent.length === 2) return {ok:false, status:422};
    return {ok:true, json:async () => candidates.map(c => ({
      challenge_id:c.challenge_id, schema_version:c.version, model_version:fixture.approval.model,
      probabilities:c.challenge_id === device.categoryId
        ? {Easy:1,Medium:0,Hard:0} : {Easy:0,Medium:0,Hard:1},
    }))};
  });
  const request = () => session.request(inputs, before.challengeProgress, offer.day);
  const deck = () => recommendationsForToday(inputs, before.challengeProgress, offer.day, [],
    session.state.getState().ranks, before.rounds);
  const variants = () => deck().map(r => r.challenge.variantId);
  const local = deck();
  assert.deepEqual(variants(), [meal.variantId, device.variantId]);
  await session.reset(true);
  await request();
  assert.deepEqual(deck(), local);
  assert.equal(sent.length, 0);
  offline = false;
  await request();
  assert.deepEqual(sent, [[meal.categoryId, device.categoryId]]);
  assert.deepEqual(variants(), [device.variantId, meal.variantId]);
  offline = true;
  await request();
  assert.equal(session.metrics().cacheHits, 2);
  assert.deepEqual(variants(), [device.variantId, meal.variantId]);
  withRawDatabase(path, raw => raw.prepare(
    "UPDATE prediction_cache SET expires=1 WHERE challenge_id=?").run(meal.categoryId));
  offline = false;
  await request();
  assert.equal(session.metrics().cacheHits, 3);
  assert.deepEqual(sent[1], [meal.categoryId]);
  assert.equal(session.state.getState().status, "fallback");
  assert.deepEqual(deck(), local);
  assert.equal(sent.length, 2);
  await session.reset(false);
  assert.deepEqual(await (await launchApp(path)).loadPersistedAppData(), before);
});
