// Research event ordering when one attempt spans several local days, with an isolated
// synthetic protocol (production collection stays locked: approvedProtocol is null).
import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { getLocalDateKey } from "./participation.ts";
import { CHALLENGES } from "./challenges.ts";

const DAY = 86_400_000;

test("events stay ordered across days; a retry opens its own journey after the failure", async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const policy = { version: "synthetic-multiday-v1", notice: "fixture", features: ["minutes"], allowExport: true };
  const root = mkdtempSync(join(tmpdir(), "gq-multiday-"));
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
  storage.useDatabaseFile(join(root, "local.db"));
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 10, 9, 0, 0).getTime() });
  t.after(() => { storage.closeAllDatabases(); hooks.deregister(); rmSync(root, { recursive: true, force: true }); });
  const db = await import("./database.ts?multiday-1");
  await db.initializeDatabase();
  await db.changeResearchConsent(true);
  const view = challenge => ({ day: getLocalDateKey(), challenge, source: "rules", minutes: 20, habit: true });
  const journeys = events => {
    const byOpportunity = new Map();
    for (const e of events) {
      if (!byOpportunity.has(e.opportunityId)) byOpportunity.set(e.opportunityId, { challenge: e.challengeId, types: [], times: [] });
      const j = byOpportunity.get(e.opportunityId);
      j.types.push(e.type);
      j.times.push(e.timestamp);
    }
    return [...byOpportunity.values()];
  };

  // Attempt 1 (thermostat-trim, three check-ins): accepted day 1, completed on day 3.
  const three = CHALLENGES.find(c => c.id === "thermostat-trim");
  await db.setActiveChallenge(three.id, await db.recordExposure(view(three.id)));
  let progress = await db.startChallenge(three.id);
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  // Attempt 2 (plant-based-meal): accepted and started on day 1, never finished.
  const meal = CHALLENGES.find(c => c.id === "plant-based-meal");
  await db.setActiveChallenge(meal.id, await db.recordExposure(view(meal.id)));
  await db.startChallenge(meal.id);

  t.mock.timers.tick(DAY);
  // A later exposure of the attempt already open adds no second acceptance.
  await db.setActiveChallenge(three.id, await db.recordExposure(view(three.id)));
  t.mock.timers.tick(DAY);
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  progress = (await db.recordChallengeActivity(three, progress)).progress;
  assert.equal(progress.status, "Completed");

  t.mock.timers.tick(5 * DAY); // day 8: attempt 2 is past its deadline
  assert.equal(await db.evaluateChallengeDeadlines(), 1);
  // Immediate retry with a fresh exposure, completed the same day.
  await db.setActiveChallenge(meal.id, await db.recordExposure(view(meal.id)));
  const retry = await db.startChallenge(meal.id);
  await db.recordChallengeActivity(meal, retry);

  const exported = JSON.parse(await db.exportResearch());
  const found = journeys(exported.events);
  const summary = found.map(j => `${j.challenge}:${j.types.join(">")}`).sort();
  assert.deepEqual(summary, [
    "plant-based-meal:exposure>acceptance>start>completion",   // the immediate retry
    "plant-based-meal:exposure>acceptance>start>failure",       // the failed first attempt
    "thermostat-trim:exposure",                                   // day-2 exposure of an open attempt
    "thermostat-trim:exposure>acceptance>start>completion",
  ]);
  for (const j of found) assert.deepEqual(j.times, [...j.times].sort()); // never runs backwards
  const finished = found.find(j => j.challenge === "thermostat-trim" && j.types.length === 4);
  // Completion happened two local days after acceptance, in order after the start.
  assert.equal(Date.parse(finished.times[3]) - Date.parse(finished.times[1]), 2 * DAY);
  // Only the unfinished attempt has a failure, and no journey has both failure and completion.
  assert.equal(found.filter(j => j.types.includes("failure")).length, 1);
  assert.ok(found.every(j => !(j.types.includes("failure") && j.types.includes("completion"))));
  assert.ok(found.every(j => !(j.types.includes("skip") && j.types.includes("failure"))));
});
