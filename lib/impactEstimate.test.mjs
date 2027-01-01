// GQUEST-57: historical carbon estimates. Runs the real lib/database.ts under Node with
// node:sqlite standing in for expo-sqlite (same harness as database.test.mjs). These are
// Node/SQLite tests, not Android tests.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { readFileSync } from "node:fs";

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
const { createQuestionnaire } = await import("./questionnaireV2.ts");
const { buildEstimateRecord, insertEstimate, readEstimates } = await import("./impactEstimate.ts");
const registry = JSON.parse(readFileSync("GQuest_EDA_UK_GHG/outputs/greenquest_emission_factors.json", "utf8"));

const root = mkdtempSync(join(tmpdir(), "greenquest-estimates-"));
let launches = 0, files = 0;
after(() => { storage?.closeAllDatabases(); rmSync(root, { recursive: true, force: true }); });
const newFile = () => join(root, `gq-${++files}.db`);
async function launchApp(path) {
  storage.closeAllDatabases();
  storage.useDatabaseFile(path);
  return import(`./database.ts?estimates=${++launches}`);
}
function raw(path, task) {
  const db = new sqlite.DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  try { return task(db); } finally { db.close(); }
}
const count = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const answered = value => ({ state: "answered", value });
const flags = ["localBus", "regionalRail", "separateTrips", "separatePower"];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

function questionnaire(answers, carbonContext = flags) {
  const q = createQuestionnaire();
  Object.assign(q.answers, answers);
  return { ...q, carbonContext };
}
const testA = () => questionnaire({
  car_km_week: answered(0), bus_km_week: answered(30), train_km_week: answered(60),
  electricity_kwh_month: answered(180), household_size: answered(2),
});
const testB = () => questionnaire({
  car_km_week: answered(150), bus_km_week: answered(0), train_km_week: answered(10),
  electricity_kwh_month: { state: "unknown", value: null }, household_size: { state: "unknown", value: null },
}, ["regionalRail", "separateTrips"]);

/** Async facade over a raw node:sqlite handle for insertEstimate/readEstimates. */
function facade(db) {
  return {
    async execAsync(sql) { db.exec(sql); },
    async runAsync(sql, ...p) { return { changes: Number(db.prepare(sql).run(...p).changes) }; },
    async getFirstAsync(sql, ...p) { return db.prepare(sql).get(...p) ?? null; },
    async getAllAsync(sql, ...p) { return db.prepare(sql).all(...p); },
  };
}

test("a complete estimate (GQUEST-24 Test A) is saved with its full calculation context", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  const [estimate] = await db.loadCarbonEstimateHistory();
  assert.equal(estimate.estimateType, "carbon_footprint");
  assert.equal(estimate.unit, "kg CO2e/month");
  assert.equal(estimate.resultStatus, "complete-in-scope");
  assert.equal(estimate.coverage, 1);
  assert.equal(estimate.totalValue.toFixed(2), "59.68");
  assert.equal(estimate.registryVersion, "1.0.0-rc.1");
  assert.equal(estimate.calculationVersion, "gquest24-monthly-1");
  assert.ok(!Number.isNaN(Date.parse(estimate.calculatedAt)));
  assert.equal(estimate.context.periodConversion, "52/12");
  assert.deepEqual(estimate.context.householdSize, { state: "answered", value: 2 });
  assert.deepEqual(estimate.context.confirmations, flags);
  assert.equal(estimate.context.factorsApprovedForProduction, false);
  assert.deepEqual(estimate.items.map(i => i.activityType),
    ["car_km_week", "bus_km_week", "train_km_week", "electricity_kwh_month"]);
  const byType = Object.fromEntries(estimate.items.map(i => [i.activityType, i]));
  assert.equal(byType.bus_km_week.calculatedValue.toFixed(2), "11.70");
  assert.equal(byType.train_km_week.calculatedValue.toFixed(2), "11.44");
  assert.equal(byType.electricity_kwh_month.calculatedValue.toFixed(2), "36.54");
  assert.equal(byType.car_km_week.calculatedValue, 0); // explicit zero stays zero
  assert.equal(byType.car_km_week.answerState, "answered");
  assert.equal(byType.electricity_kwh_month.coefficient, 0.406);
  assert.equal(byType.electricity_kwh_month.factorId, "de.electricity_household");
  assert.equal(byType.electricity_kwh_month.factorReferenceYear, 2025);
  assert.equal(byType.electricity_kwh_month.inputUnit, "kWh/month");
  assert.equal(JSON.parse(byType.bus_km_week.factorSnapshot).factor_value, 0.09);
  near(estimate.items.reduce((sum, i) => sum + (i.calculatedValue ?? 0), 0), estimate.totalValue);
});

test("a partial estimate (Test B) preserves the unavailable category and its answer state", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testB());
  const [estimate] = await db.loadCarbonEstimateHistory();
  assert.equal(estimate.resultStatus, "partial");
  assert.equal(estimate.coverage, 0.75);
  assert.equal(estimate.totalValue.toFixed(2), "108.51");
  const power = estimate.items.find(i => i.activityType === "electricity_kwh_month");
  assert.equal(power.itemStatus, "excluded");
  assert.equal(power.answerState, "unknown");
  assert.equal(power.quantity, null);
  assert.equal(power.calculatedValue, null); // never silently zero
  assert.equal(power.exclusionReason, "Unknown");
  assert.equal(power.factorId, "de.electricity_household"); // the factor in force is still recorded
  assert.deepEqual(estimate.context.householdSize, { state: "unknown", value: null });
});

test("zero, unknown, skipped and untouched stay distinct, and an unavailable estimate is kept", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(questionnaire({
    car_km_week: answered(0), bus_km_week: { state: "unknown", value: null },
    train_km_week: { state: "skipped", value: null },
  }, []));
  const [estimate] = await db.loadCarbonEstimateHistory();
  assert.deepEqual(estimate.items.map(i => i.answerState), ["answered", "unknown", "skipped", "untouched"]);
  assert.equal(estimate.items[0].calculatedValue, 0);
  assert.deepEqual(estimate.items.slice(1).map(i => i.calculatedValue), [null, null, null]);
  // Only the explicit zero is included: coverage 1/4, total 0 (partial, not unavailable).
  assert.equal(estimate.resultStatus, "partial");
  assert.equal(estimate.totalValue, 0);

  const none = await launchApp(newFile());
  await none.initializeDatabase();
  await none.saveLifestyleQuestionnaire(questionnaire({}, []));
  const [empty] = await none.loadCarbonEstimateHistory();
  assert.equal(empty.resultStatus, "unavailable");
  assert.equal(empty.totalValue, null);
  assert.equal(empty.coverage, 0);
  assert.equal(empty.items.length, 4);
  assert.ok(empty.items.every(i => i.itemStatus === "excluded" && i.answerState === "untouched"));
});

test("estimates survive closing and reopening the database", { skip }, async () => {
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  const before = await db.loadCarbonEstimateHistory();
  db = await launchApp(path);
  await db.initializeDatabase();
  assert.deepEqual(await db.loadCarbonEstimateHistory(), before);
  assert.equal(raw(path, r => r.prepare("PRAGMA user_version").get().user_version), 11);
});

test("saving an unchanged assessment adds nothing; an edit appends a new estimate and keeps the old one", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  await db.saveLifestyleQuestionnaire(testA());
  assert.equal((await db.loadCarbonEstimateHistory()).length, 1);
  const edited = testA();
  edited.answers.electricity_kwh_month = answered(240);
  await db.saveLifestyleQuestionnaire(edited);
  const history = await db.loadCarbonEstimateHistory();
  assert.equal(history.length, 2);
  assert.equal(history[0].totalValue.toFixed(2), "71.86"); // newest first (11.70 + 11.44 + 120 x 0.406)
  assert.equal(history[1].totalValue.toFixed(2), "59.68"); // original untouched
  assert.notEqual(history[0].estimateId, history[1].estimateId);
});

test("a registry update never changes stored estimates; the next calculation is a new row", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  const original = await db.loadCarbonEstimateHistory();
  // Simulate a registry edit: electricity factor 0.406 -> 0.5, reference year 2026.
  const updated = structuredClone(registry);
  const factor = updated.records.find(r => r.factor_id === "de.electricity_household");
  factor.factor_value = 0.5;
  factor.reference_year = 2026;
  const handle = new sqlite.DatabaseSync(path);
  try {
    handle.exec("PRAGMA foreign_keys = ON");
    const record = buildEstimateRecord(testA(), "2027-01-01T00:00:00.000Z", updated);
    assert.equal(record.items[3].coefficient, 0.5);
    handle.exec("BEGIN");
    assert.ok(await insertEstimate(facade(handle), record));
    handle.exec("COMMIT");
  } finally { handle.close(); }
  const history = await db.loadCarbonEstimateHistory();
  assert.equal(history.length, 2, "same inputs with a changed factor are a new estimate");
  assert.deepEqual(history[1], original[0]); // the original is byte-for-byte what was saved
  assert.equal(history[1].items[3].coefficient, 0.406);
  assert.equal(history[1].items[3].factorReferenceYear, 2025);
  assert.equal(history[0].items[3].coefficient, 0.5);
  assert.equal(history[0].items[3].factorReferenceYear, 2026);
});

test("the database rejects finalising an estimate without all calculation items", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const header = id => `INSERT INTO impact_estimate(estimate_id, profile_id, estimate_type, total_value, unit,
    calculation_version, calculated_at, estimate_status, result_status, coverage, registry_version, calculation_context)
    VALUES('${id}', 1, 'carbon_footprint', 1, 'kg CO2e/month', 'v', '2027-01-01T00:00:00Z', 'calculating',
      'partial', 0.25, 'r', '{}')`;
  const item = (id, type, status = "included") => `INSERT INTO impact_estimate_item(estimate_id, activity_type, quantity,
    input_unit, answer_state, coefficient, factor_id, calculated_value, item_status, exclusion_reason)
    VALUES('${id}', '${type}', ${status === "included" ? 1 : "NULL"}, 'km/week',
      '${status === "included" ? "answered" : "unknown"}', ${status === "included" ? 0.1 : "NULL"}, 'f',
      ${status === "included" ? 1 : "NULL"}, '${status}', ${status === "included" ? "NULL" : "'Unknown'"})`;
  raw(path, r => {
    // Inserting directly as final is refused.
    assert.throws(() => r.exec(header("a").replace("'calculating'", "'final'")), /created as calculating/);
    // Zero items.
    r.exec(header("b"));
    assert.throws(() => r.exec("UPDATE impact_estimate SET estimate_status='final' WHERE estimate_id='b'"), /every activity/);
    // Three of four items.
    r.exec(header("c"));
    for (const t of ["car_km_week", "bus_km_week", "train_km_week"]) r.exec(item("c", t, t === "car_km_week" ? "included" : "excluded"));
    assert.throws(() => r.exec("UPDATE impact_estimate SET estimate_status='final' WHERE estimate_id='c'"), /every activity/);
    // Four items, but the total/coverage do not match them.
    r.exec(item("c", "electricity_kwh_month", "excluded"));
    r.exec("UPDATE impact_estimate SET total_value = 5 WHERE estimate_id='c'");
    assert.throws(() => r.exec("UPDATE impact_estimate SET estimate_status='final' WHERE estimate_id='c'"), /does not match its items/);
    r.exec("UPDATE impact_estimate SET total_value = 1 WHERE estimate_id='c'");
    r.exec("UPDATE impact_estimate SET coverage = 0.5 WHERE estimate_id='c'");
    assert.throws(() => r.exec("UPDATE impact_estimate SET estimate_status='final' WHERE estimate_id='c'"), /does not match its items/);
    // A consistent estimate finalises, and is then immutable.
    r.exec("UPDATE impact_estimate SET coverage = 0.25 WHERE estimate_id='c'");
    r.exec("UPDATE impact_estimate SET estimate_status='final' WHERE estimate_id='c'");
    assert.throws(() => r.exec("UPDATE impact_estimate SET total_value = 2 WHERE estimate_id='c'"), /cannot be changed/);
    assert.throws(() => r.exec("UPDATE impact_estimate SET estimate_status='calculating' WHERE estimate_id='c'"), /cannot be changed/);
    assert.throws(() => r.exec("UPDATE impact_estimate_item SET quantity = 9 WHERE estimate_id='c'"), /cannot be changed/);
    assert.throws(() => r.exec("DELETE FROM impact_estimate_item WHERE estimate_id='c'"), /cannot be removed/);
    assert.throws(() => r.exec(item("c", "car_km_week")), /cannot be added|UNIQUE/);
    assert.equal(count(r, "impact_estimate_item WHERE estimate_id='c'"), 4);
    // Nothing unfinished is ever returned as history.
    assert.equal(count(r, "impact_estimate WHERE estimate_status='final'"), 1);
  });
  assert.equal((await db.loadCarbonEstimateHistory()).length, 1);
});

test("duplicate and invalid estimate writes are rejected and store nothing", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  const [{ estimateId }] = await db.loadCarbonEstimateHistory();
  raw(path, r => {
    const base = (over = {}) => ({ id: "x" + Math.random().toString(16).slice(2), type: "carbon_footprint",
      total: 1, unit: "kg CO2e/month", result: "partial", coverage: 0.25, ctx: "{}", profile: 1, ...over });
    const insert = v => r.prepare(`INSERT INTO impact_estimate(estimate_id, profile_id, estimate_type, total_value, unit,
      calculation_version, calculated_at, estimate_status, result_status, coverage, registry_version, calculation_context)
      VALUES(?,?,?,?,?,'v','2027-01-01T00:00:00Z','calculating',?,?,'r',?)`)
      .run(v.id, v.profile, v.type, v.total, v.unit, v.result, v.coverage, v.ctx);
    assert.throws(() => insert(base({ type: "other" })));
    assert.throws(() => insert(base({ unit: "kg CO2e/week" })));
    assert.throws(() => insert(base({ total: -1 })));
    assert.throws(() => insert(base({ total: null })));               // total needs a non-unavailable status
    assert.throws(() => insert(base({ result: "unavailable" })));     // unavailable needs a NULL total
    assert.throws(() => insert(base({ coverage: 1.5 })));
    assert.throws(() => insert(base({ ctx: "not json" })));
    assert.throws(() => insert(base({ profile: 999 })), /FOREIGN KEY/);
    assert.throws(() => insert({ ...base(), id: estimateId }), /UNIQUE|PRIMARY/);
    const item = (over = {}) => ({ est: estimateId, type: "car_km_week", qty: 1, unit: "km/week", state: "answered",
      coef: 0.1, factor: "f", value: 1, status: "included", reason: null, ...over });
    const insertItem = v => r.prepare(`INSERT INTO impact_estimate_item(estimate_id, activity_type, quantity, input_unit,
      answer_state, coefficient, factor_id, calculated_value, item_status, exclusion_reason)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(v.est, v.type, v.qty, v.unit, v.state, v.coef, v.factor, v.value, v.status, v.reason);
    r.exec("INSERT INTO impact_estimate(estimate_id, profile_id, estimate_type, total_value, unit, calculation_version,"
      + " calculated_at, estimate_status, result_status, coverage, registry_version, calculation_context)"
      + " VALUES('open',1,'carbon_footprint',0,'kg CO2e/month','v','t','calculating','partial',0.25,'r','{}')");
    assert.throws(() => insertItem(item({ est: "missing-parent" })), /FOREIGN KEY/);
    assert.throws(() => insertItem(item({ est: "open", type: "flights" })));
    assert.throws(() => insertItem(item({ est: "open", state: "maybe" })));
    assert.throws(() => insertItem(item({ est: "open", qty: -1 })));
    assert.throws(() => insertItem(item({ est: "open", coef: 0 })));
    assert.throws(() => insertItem(item({ est: "open", value: null })));           // included needs a value
    assert.throws(() => insertItem(item({ est: "open", state: "unknown" })));      // included needs an answer
    assert.throws(() => insertItem(item({ est: "open", status: "excluded", value: 1, reason: "x" })));
    assert.throws(() => insertItem(item({ est: "open", status: "excluded", value: null, reason: null })));
    insertItem(item({ est: "open" }));
    assert.throws(() => insertItem(item({ est: "open" })), /UNIQUE/);              // one item per activity
    assert.equal(count(r, "impact_estimate_item WHERE estimate_id='open'"), 1);
    assert.equal(count(r, "impact_estimate"), 2);
  });
  assert.equal((await db.loadCarbonEstimateHistory()).length, 1);
});

test("a failed estimate write rolls back the assessment save too", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  raw(path, r => r.exec(
    "CREATE TRIGGER block_estimates BEFORE INSERT ON impact_estimate BEGIN SELECT RAISE(ABORT,'blocked'); END"));
  await assert.rejects(db.saveLifestyleQuestionnaire(testA()), /blocked/);
  raw(path, r => {
    assert.equal(r.prepare("SELECT lifestyle_questionnaire_json AS j FROM app_profile WHERE id=1").get().j, null);
    assert.equal(count(r, "impact_estimate"), 0);
  });
});

/** Rebuild what a released schema 9 database looks like: no estimate tables. */
function rewindToVersion9(path) {
  raw(path, r => r.exec(`
    DROP TABLE impact_estimate_item;
    DROP TABLE impact_estimate;
    PRAGMA user_version = 9;`));
}

test("migration from schema 9 adds the estimate tables and keeps all user data", { skip }, async () => {
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveUserProfile({ name: "Test", age: 30, sex: "female", photoDataUri: null });
  await db.saveLifestyleQuestionnaire(testA());
  await db.setActiveChallenge("energy-saver");
  const snapshot = raw(path, r => ({
    profile: { ...r.prepare("SELECT * FROM app_profile").get() },
    participation: r.prepare("SELECT * FROM participation").all().map(x => ({ ...x })),
  }));
  rewindToVersion9(path);
  assert.equal(raw(path, r => r.prepare("SELECT name FROM sqlite_master WHERE name='impact_estimate'").get()), undefined);
  db = await launchApp(path);
  await db.initializeDatabase();
  raw(path, r => {
    assert.equal(r.prepare("PRAGMA user_version").get().user_version, 11);
    assert.deepEqual({ ...r.prepare("SELECT * FROM app_profile").get() }, snapshot.profile);
    assert.deepEqual(r.prepare("SELECT * FROM participation").all().map(x => ({ ...x })), snapshot.participation);
    assert.equal(count(r, "impact_estimate"), 0);   // no history is invented for old data
    assert.equal(r.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(r.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='trigger' AND name LIKE 'impact_estimate%'").get().n, 6);
  });
  // The upgraded database accepts new estimates, and a second launch changes nothing.
  await db.saveLifestyleQuestionnaire(testB());
  assert.equal((await db.loadCarbonEstimateHistory()).length, 1);
  db = await launchApp(path);
  await db.initializeDatabase();
  assert.equal((await db.loadCarbonEstimateHistory()).length, 1);
});

test("a failing migration rolls back completely and leaves the schema 9 data usable", { skip }, async () => {
  const path = newFile();
  let db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  const json = raw(path, r => r.prepare("SELECT lifestyle_questionnaire_json AS j FROM app_profile").get().j);
  rewindToVersion9(path);
  // A table already using an index name makes the migration fail after its first statements.
  raw(path, r => r.exec("CREATE TABLE impact_estimate_history(x)"));
  db = await launchApp(path);
  await assert.rejects(db.initializeDatabase());
  raw(path, r => {
    assert.equal(r.prepare("PRAGMA user_version").get().user_version, 9);
    assert.equal(r.prepare("SELECT name FROM sqlite_master WHERE name IN ('impact_estimate','impact_estimate_item')").all().length, 0);
    assert.equal(r.prepare("SELECT lifestyle_questionnaire_json AS j FROM app_profile").get().j, json);
  });
});

test("reset and deletion remove estimates and items without orphans", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  await db.saveLifestyleQuestionnaire(testB());
  raw(path, r => {
    assert.equal(count(r, "impact_estimate"), 2);
    assert.equal(count(r, "impact_estimate_item"), 8);
    assert.equal(r.prepare("PRAGMA foreign_key_check").all().length, 0);
  });
  // Deleting history keeps the saved assessment and removes items by cascade.
  await db.deleteCarbonEstimateHistory();
  raw(path, r => {
    assert.equal(count(r, "impact_estimate"), 0);
    assert.equal(count(r, "impact_estimate_item"), 0);
    assert.notEqual(r.prepare("SELECT lifestyle_questionnaire_json AS j FROM app_profile").get().j, null);
  });
  await db.saveLifestyleQuestionnaire(testA());
  assert.equal((await db.loadCarbonEstimateHistory()).length, 1);
  await db.resetLocalData();
  raw(path, r => {
    assert.equal(count(r, "impact_estimate"), 0);
    assert.equal(count(r, "impact_estimate_item"), 0);
    assert.equal(r.prepare("PRAGMA foreign_key_check").all().length, 0);
  });
  assert.deepEqual(await db.loadCarbonEstimateHistory(), []);
});

test("foreign keys cascade from the profile row and block orphan estimates", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  await db.saveLifestyleQuestionnaire(testA());
  raw(path, r => {
    r.exec("DELETE FROM app_profile");
    assert.equal(count(r, "impact_estimate"), 0);
    assert.equal(count(r, "impact_estimate_item"), 0);
    assert.equal(r.prepare("PRAGMA foreign_key_check").all().length, 0);
  });
});

test("readEstimates ignores unfinished rows", { skip }, async () => {
  const path = newFile();
  const db = await launchApp(path);
  await db.initializeDatabase();
  const handle = new sqlite.DatabaseSync(path);
  try {
    handle.exec("INSERT INTO impact_estimate(estimate_id, profile_id, estimate_type, total_value, unit, calculation_version,"
      + " calculated_at, estimate_status, result_status, coverage, registry_version, calculation_context)"
      + " VALUES('open',1,'carbon_footprint',0,'kg CO2e/month','v','t','calculating','partial',0.25,'r','{}')");
    assert.deepEqual(await readEstimates(facade(handle)), []);
  } finally { handle.close(); }
});
