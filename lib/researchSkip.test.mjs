// GQUEST-56: skip logging, duplicate prevention, consent and privacy checks.
// Uses an isolated synthetic protocol; production builds ship none (approvedProtocol is null).
import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getLocalDateKey } from "./participation.ts";
import { categorySet } from "./rounds.ts";

test("skip events are consent-bound, ordered, unique, private and removed on withdrawal", async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const policy = { version: "synthetic-skip-v1", notice: "fixture", features: ["minutes"], allowExport: true };
  const root = mkdtempSync(join(tmpdir(), "gq-skip-"));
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
  const db = await import("./database.ts?skip-tests");
  const count = table => raw.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
  const kinds = challenge => raw.prepare(`SELECT e.kind FROM research_event e
    JOIN research_opportunity o ON o.id=e.opportunity WHERE o.challenge=? ORDER BY e.rowid`).all(challenge).map(r => r.kind);

  const day = getLocalDateKey();
  const ids = ["energy-saver", "plant-based-meal", "device-longevity"];
  const offer = { id: "round:" + day, day, key: categorySet(ids), items: ids.map((categoryId, i) => {
    const difficulty = ["Easy", "Medium", "Hard"][i];
    return { categoryId, difficulty, variantId: categoryId + ":" + difficulty, status: "offered" };
  }) };
  const sample = challenge => ({ day, challenge, source: "rules", minutes: 20, habit: true });

  // Without consent: the round skip still persists, but nothing is logged.
  await db.initializeDatabase();
  await db.saveOffer(offer);
  await db.skipAction(day, "device-longevity");
  assert.equal(await db.recordExposure(sample("device-longevity"), true), null);
  assert.equal(count("research_opportunity") + count("research_event"), 0);
  assert.equal((await db.loadPersistedAppData()).rounds[0].items[2].status, "skipped");

  // With consent: exposure then skip exactly once, however often it is repeated.
  await db.changeResearchConsent(true);
  const id = await db.recordExposure(sample("energy-saver"), true);
  assert.ok(id);
  assert.equal(await db.recordExposure(sample("energy-saver"), true), id);
  assert.equal(await db.recordExposure(sample("energy-saver")), id);
  assert.deepEqual(kinds("energy-saver"), ["exposure", "skip"]);
  assert.deepEqual((await db.researchStatus()).skipped, ["energy-saver"]);

  // A skipped opportunity can never become an acceptance, start or completion.
  // Joining it from the skipped opportunity succeeds as ordinary gameplay, but the
  // research log refuses the acceptance and never links the participation.
  const joined = await db.setActiveChallenge("energy-saver", id);
  assert.equal(joined.status, "Joined");
  assert.deepEqual(kinds("energy-saver"), ["exposure", "skip"]);
  assert.equal(raw.prepare("SELECT participation FROM research_opportunity WHERE id=?").get(id).participation, null);
  await db.startChallenge("energy-saver");
  assert.deepEqual(kinds("energy-saver"), ["exposure", "skip"]);

  // A skip cannot be logged for a past day or an unknown challenge.
  assert.equal(await db.recordExposure({ ...sample("plant-based-meal"), day: "2020-01-01" }, true), null);
  assert.equal(await db.recordExposure(sample("not-a-challenge"), true), null);
  assert.deepEqual(kinds("plant-based-meal"), []);

  // Export: only allowed features, pseudonymous ids, no gameplay or profile data.
  await db.recordExposure({ ...sample("plant-based-meal"), habit: false });
  const json = await db.exportResearch();
  const { events } = JSON.parse(json);
  assert.deepEqual(events.map(e => e.type), ["exposure", "skip", "exposure"]);
  for (const event of events) {
    assert.deepEqual(event.features, { minutes: 20 });
    assert.match(event.participantId, /^[a-f0-9]{32}$/);
  }
  assert.doesNotMatch(json, /participation|habit|green_points|anonymous|answers/i);

  // A consent recorded for another protocol version disables collection and export.
  raw.exec("UPDATE research_consent SET protocol='older-version'");
  assert.equal((await db.researchStatus()).enabled, false);
  assert.equal(await db.recordExposure(sample("plant-based-meal")), null);
  await assert.rejects(db.exportResearch());
  raw.exec(`UPDATE research_consent SET protocol='${policy.version}'`);

  // Withdrawal removes every research row but keeps the round skip and gameplay data.
  await db.changeResearchConsent(false);
  for (const table of ["research_consent", "research_opportunity", "research_event"]) assert.equal(count(table), 0);
  assert.equal((await db.loadPersistedAppData()).rounds[0].items[2].status, "skipped");
  await assert.rejects(db.exportResearch());
});
