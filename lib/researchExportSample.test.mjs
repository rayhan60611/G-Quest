// GQUEST-56: a genuine export from the real module (synthetic protocol and data),
// validated against the proposed schema, plus consent-change and file-writing checks.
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
import { saveResearchExport } from "./saveResearchExport.ts";

const schema = JSON.parse(readFileSync(new URL("../docs/research-export.schema.json", import.meta.url), "utf8"));
const sampleUrl = new URL("../docs/samples/research-export-sample.json", import.meta.url);

// Minimal validator for the keywords the schema uses (no new dependency).
function check(rule, value, path = "$") {
  const types = rule.type === undefined ? null : [].concat(rule.type);
  const kind = value === null ? "null" : Array.isArray(value) ? "array"
    : Number.isInteger(value) ? "integer" : typeof value;
  const ok = !types || types.includes(kind) || (kind === "integer" && types.includes("number"));
  assert.ok(ok, `${path}: expected ${types}, got ${kind}`);
  if ("const" in rule) assert.equal(value, rule.const, path);
  if (rule.enum) assert.ok(rule.enum.includes(value), `${path}: ${value} not allowed`);
  if (typeof value === "string") {
    if (rule.pattern) assert.match(value, new RegExp(rule.pattern), path);
    if (rule.minLength) assert.ok(value.length >= rule.minLength, path);
    if (rule.format === "date-time") assert.equal(new Date(value).toISOString(), value, path);
  }
  if (typeof value === "number") {
    if (rule.minimum !== undefined) assert.ok(value >= rule.minimum, path);
    if (rule.maximum !== undefined) assert.ok(value <= rule.maximum, path);
  }
  if (kind === "array" && rule.items) value.forEach((v, i) => check(rule.items, v, `${path}[${i}]`));
  if (kind === "object" && rule.properties) {
    for (const key of rule.required ?? []) assert.ok(key in value, `${path}.${key} missing`);
    for (const [key, v] of Object.entries(value)) {
      if (rule.properties[key]) check(rule.properties[key], v, `${path}.${key}`);
      else assert.notEqual(rule.additionalProperties, false, `${path}.${key} is not in the schema`);
    }
  }
}

test("generated sample export matches the proposed schema and the committed sample", async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const policy = { version: "synthetic-sample-v1", notice: "fixture", features: ["minutes", "habit"], allowExport: true };
  const root = mkdtempSync(join(tmpdir(), "gq-sample-"));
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
  t.after(() => { raw.close(); storage.closeAllDatabases(); hooks.deregister(); rmSync(root, { recursive: true, force: true }); });
  const db = await import("./database.ts?sample");
  const count = table => raw.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
  const day = getLocalDateKey();
  const view = (challenge, habit) => ({ day, challenge, source: "rules", minutes: 20, habit });
  const meal = CHALLENGES.find(c => c.id === "plant-based-meal");

  await db.changeResearchConsent(true);
  // Journey 1 completes, journey 2 is skipped, journey 3 stays an unknown outcome.
  const done = await db.recordExposure(view("plant-based-meal", true));
  await db.setActiveChallenge("plant-based-meal", done);
  await db.startChallenge("plant-based-meal");
  await db.recordChallengeActivity(meal);
  await db.recordExposure(view("energy-saver", false), true);
  await db.recordExposure(view("device-longevity", null));

  const json = await db.exportResearch();
  const exported = JSON.parse(json);
  check(schema, exported);
  assert.deepEqual(exported.events.map(e => e.type),
    ["exposure", "acceptance", "start", "completion", "exposure", "skip", "exposure"]);
  assert.deepEqual(exported.events.at(-1).features, { minutes: 20, habit: null });
  assert.equal(new Set(exported.events.map(e => e.eventId)).size, exported.events.length);
  // Timestamps never run backwards inside one journey.
  for (const id of new Set(exported.events.map(e => e.opportunityId))) {
    const times = exported.events.filter(e => e.opportunityId === id).map(e => e.timestamp);
    assert.deepEqual(times, [...times].sort());
  }
  if (process.env.GQ_SAMPLE_OUT) writeFileSync(process.env.GQ_SAMPLE_OUT, JSON.stringify(exported, null, 2) + "\n");

  // The committed sample was produced by this module, and has the same shape.
  const sample = JSON.parse(readFileSync(sampleUrl, "utf8"));
  check(schema, sample);
  assert.deepEqual(sample.events.map(e => e.type), exported.events.map(e => e.type));
  assert.deepEqual(sample.events.map(e => Object.keys(e)), exported.events.map(e => Object.keys(e)));
  assert.deepEqual(sample.events.map(e => e.challengeId), exported.events.map(e => e.challengeId));
  assert.equal(sample.protocolVersion, policy.version);

  // A schema violation is detected, so the validator is not vacuous.
  assert.throws(() => check(schema, { ...exported, extra: 1 }));
  assert.throws(() => check(schema, { ...exported, events: [{ ...exported.events[0], participantId: "A" }] }));

  // Consent given for another protocol version: collection and export are off, and
  // consenting again to the current version starts over with a new pseudonym and no events.
  const before = exported.events[0].participantId;
  raw.exec("UPDATE research_consent SET protocol='older-version'");
  assert.equal((await db.researchStatus()).enabled, false);
  await assert.rejects(db.exportResearch());
  await db.changeResearchConsent(true);
  assert.equal(count("research_event") + count("research_opportunity"), 0);
  assert.equal((await db.researchStatus()).enabled, true);
  await db.recordExposure(view("plant-based-meal", true));
  assert.notEqual(JSON.parse(await db.exportResearch()).events[0].participantId, before);
  assert.equal((await db.loadPersistedAppData()).greenPoints, meal.greenPoints);
});

test("export file writing: folder chosen first, nothing written when cancelled or locked", async () => {
  const created = [];
  const directory = { createFile: (name, mime) => ({ write: content => created.push({ name, mime, content }) }) };
  const name = await saveResearchExport(async () => directory, async () => '{"ok":true}', 123);
  assert.equal(name, "greenquest-events-123.json");
  assert.deepEqual(created, [{ name, mime: "application/json", content: '{"ok":true}' }]);

  let exported = false;
  await assert.rejects(saveResearchExport(async () => { throw new Error("cancelled"); },
    async () => { exported = true; return "{}"; }), /cancelled/);
  assert.equal(exported, false);

  created.length = 0;
  await assert.rejects(saveResearchExport(async () => directory, async () => { throw new Error("Export unavailable."); }), /unavailable/);
  assert.equal(created.length, 0);
});
