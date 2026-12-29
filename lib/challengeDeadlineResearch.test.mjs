// Research logging of the seven-day rule, with an isolated synthetic protocol.
// Failure is its own event: it follows acceptance (or start) after the deadline, is
// logged once, never follows completion or skip, and is removed on withdrawal.
import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getLocalDateKey } from "./participation.ts";
import { CHALLENGES } from "./challenges.ts";

const schema = JSON.parse(readFileSync(new URL("../docs/research-export.schema.json", import.meta.url), "utf8"));
const DAY = 86_400_000;

test("failure events: once, after acceptance, never with skip or completion, gone on withdrawal", async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const policy = { version: "synthetic-deadline-v1", notice: "fixture", features: ["minutes"], allowExport: true };
  const root = mkdtempSync(join(tmpdir(), "gq-failure-"));
  const filePolicy = join(root, "policy.mjs");
  writeFileSync(filePolicy, "export const approvedProtocol=" + JSON.stringify(policy));
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (/researchProtocol(\.ts)?$/.test(name))
        return { url: pathToFileURL(filePolicy).href, format: "module", shortCircuit: true };
      if (["expo-sqlite", "@react-native-async-storage/async-storage"].includes(name))
        return { url: stub, format: "module", shortCircuit: true };
      return next(name, context);
    },
  });
  const storage = await import(stub);
  const file = join(root, "local.db");
  storage.useDatabaseFile(file);
  const raw = new DatabaseSync(file);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 10, 9, 0, 0).getTime() });
  t.after(() => { raw.close(); storage.closeAllDatabases(); hooks.deregister(); rmSync(root, { recursive: true, force: true }); });
  const count = table => raw.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
  let db = await import("./database.ts?failure-1");
  await db.initializeDatabase();
  const view = challenge => ({ day: getLocalDateKey(), challenge, source: "rules", minutes: 20, habit: true });
  const byChallenge = events => {
    const out = {};
    for (const e of events) (out[e.challengeId] ??= []).push(e.type);
    return out;
  };

  await db.changeResearchConsent(true);
  const finished = CHALLENGES.find(c => c.id === "zero-food-waste");
  // Completed within the period.
  await db.setActiveChallenge(finished.id, await db.recordExposure(view(finished.id)));
  const started = await db.startChallenge(finished.id);
  await db.recordChallengeActivity(finished, started);
  // Accepted and started, never completed.
  await db.setActiveChallenge("plant-based-meal", await db.recordExposure(view("plant-based-meal")));
  await db.startChallenge("plant-based-meal");
  // Accepted only.
  await db.setActiveChallenge("energy-saver", await db.recordExposure(view("energy-saver")));
  // Explicitly skipped, never accepted.
  await db.recordExposure(view("device-longevity"), true);

  t.mock.timers.tick(7 * DAY - 1000);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  assert.equal(count("research_event"), 4 + 3 + 2 + 2);
  t.mock.timers.tick(1000);
  await db.loadPersistedAppData();

  const exported = JSON.parse(await db.exportResearch());
  assert.deepEqual(byChallenge(exported.events), {
    "zero-food-waste": ["exposure", "acceptance", "start", "completion"],
    "plant-based-meal": ["exposure", "acceptance", "start", "failure"],
    "energy-saver": ["exposure", "acceptance", "failure"],
    "device-longevity": ["exposure", "skip"],
  });
  const allowed = schema.properties.events.items.properties.type.enum;
  assert.ok(allowed.includes("failure"));
  for (const e of exported.events) assert.ok(allowed.includes(e.type));
  // Timestamps never run backwards within a journey, and failure is the last event.
  for (const id of new Set(exported.events.map(e => e.opportunityId))) {
    const journey = exported.events.filter(e => e.opportunityId === id);
    assert.deepEqual(journey.map(e => e.timestamp), journey.map(e => e.timestamp).sort());
  }
  const outcomes = Object.fromEntries((await db.loadChallengeLifecycle()).map(l => [l.challengeId, l.outcome]));
  assert.deepEqual(outcomes, { "zero-food-waste": "completed", "plant-based-meal": "failed", "energy-saver": "failed" });

  // Repeated evaluation and restarts add no second failure.
  const first = JSON.stringify(exported);
  assert.equal(await db.evaluateChallengeDeadlines(), 0);
  storage.closeAllDatabases();
  db = await import("./database.ts?failure-2");
  await db.loadPersistedAppData();
  await db.loadPersistedAppData();
  assert.equal(JSON.stringify(JSON.parse(await db.exportResearch())), first);
  assert.equal(count("research_event"), 4 + 4 + 3 + 2);
  // A late completion cannot add a completion after the failure.
  await assert.rejects(db.recordChallengeActivity(CHALLENGES.find(c => c.id === "plant-based-meal")));
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM research_event WHERE kind='completion'").get().n, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM research_event WHERE kind='failure'").get().n, 2);

  // Withdrawal removes the research events, but the operational outcome stays.
  await db.changeResearchConsent(false);
  for (const table of ["research_consent", "research_opportunity", "research_event"]) assert.equal(count(table), 0);
  assert.equal((await db.loadChallengeLifecycle()).filter(l => l.outcome === "failed").length, 2);
  assert.equal((await db.loadPersistedAppData()).greenPoints, finished.greenPoints);
});

test("without research consent a failure is still persisted and nothing is logged", async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const root = mkdtempSync(join(tmpdir(), "gq-failure-off-"));
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (["expo-sqlite", "@react-native-async-storage/async-storage"].includes(name))
        return { url: stub, format: "module", shortCircuit: true };
      return next(name, context);
    },
  });
  const storage = await import(stub);
  const file = join(root, "local.db");
  storage.useDatabaseFile(file);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 10, 9, 0, 0).getTime() });
  let raw = null;
  t.after(() => { raw?.close(); storage.closeAllDatabases(); hooks.deregister(); rmSync(root, { recursive: true, force: true }); });
  const db = await import("./database.ts?failure-off");
  await db.initializeDatabase();
  await db.setActiveChallenge("energy-saver");
  t.mock.timers.tick(8 * DAY);
  assert.equal(await db.evaluateChallengeDeadlines(), 1);
  assert.equal((await db.loadChallengeLifecycle())[0].outcome, "failed");
  raw = new DatabaseSync(file);
  for (const table of ["research_consent", "research_opportunity", "research_event"]) {
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM " + table).get().n, 0);
  }
});
