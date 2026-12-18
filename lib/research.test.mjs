// Isolated synthetic protocol. No runtime override exists in the application.
import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getLocalDateKey } from "./participation.ts";
import { CHALLENGES } from "./challenges.ts";
import { isExposed } from "./researchVisibility.ts";

test("offscreen and clipped cards are excluded until half visible", () => {
  const view = { x:0, y:50, width:320, height:400 };
  const card = y => ({ x:0, y, width:300, height:100 });
  assert.equal(isExposed(view, card(500)),false);
  assert.equal(isExposed(view, card(401)),false);
  assert.equal(isExposed(view, card(400)),true);
  assert.equal(isExposed(view, card(-1)),false);
  assert.equal(isExposed(view, {...card(100),width:0}),false);
});

test("synthetic protocol exercises consent, events, export, restart, withdrawal and reset", async t => {
  const stub = new URL("./__test-support__/nodeSqliteStorage.mjs", import.meta.url).href;
  const policy = { version:"synthetic-v1", notice:"fixture", features:["minutes"], allowExport:true };
  const root = mkdtempSync(join(tmpdir(),"gq-synthetic-"));
  const filePolicy = join(root,"policy.mjs");
  writeFileSync(filePolicy,"export const approvedProtocol=" + JSON.stringify(policy));
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (/researchProtocol(\.ts)?$/.test(name))
        return { url:pathToFileURL(filePolicy).href, format:"module", shortCircuit:true };
      if (["expo-sqlite","@react-native-async-storage/async-storage"].includes(name))
        return { url:stub, format:"module", shortCircuit:true };
      return next(name,context);
    },
  });
  const storage = await import(stub);
  const file = join(root,"local.db");
  storage.useDatabaseFile(file);
  const raw = new DatabaseSync(file);
  t.after(() => {
    raw.close();
    storage.closeAllDatabases();
    hooks.deregister();
    rmSync(root,{recursive:true,force:true});
  });
  const db = await import("./database.ts?research-initial");
  const count = table => raw.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
  const meal = CHALLENGES.find(c => c.id === "plant-based-meal");
  const sample = { day:getLocalDateKey(), challenge:meal.id, source:"rules", minutes:15, habit:true,
    name:"fixture-name", email:"test@example.invalid", photo:"synthetic-photo", credentials:"fixture-secret" };
  assert.equal(await db.recordExposure(sample),null);
  assert.equal(count("research_consent"),0);
  await db.changeResearchConsent(true);
  assert.equal((await db.researchStatus()).enabled,true);
  await assert.rejects(db.recordExposure({...sample,minutes:-1}), /Invalid feature/);
  assert.equal(await db.recordExposure({...sample,challenge:"unknown"}),null);
  const opportunity = await db.recordExposure(sample);
  assert.ok(opportunity);
  assert.equal(await db.recordExposure({...sample,minutes:60}),opportunity);
  await db.changeResearchConsent(true);
  assert.equal(count("research_event"),1);
  const skip = {...sample,challenge:"energy-saver"};
  await db.recordExposure(skip,true);
  await db.recordExposure(skip,true);
  assert.deepEqual((await db.researchStatus()).skipped,[skip.challenge]);
  const pending = await db.recordExposure({...sample,challenge:"device-longevity"});
  assert.equal(count("research_event"),4);
  await db.setActiveChallenge(meal.id,opportunity);
  await db.setActiveChallenge(meal.id,opportunity);
  await db.startChallenge(meal.id);
  await db.startChallenge(meal.id);
  raw.exec("CREATE TRIGGER stop_award BEFORE INSERT ON green_points_transaction BEGIN SELECT RAISE(ABORT, 'retry'); END;");
  await assert.rejects(db.recordChallengeActivity(meal),/retry/);
  assert.equal(count("research_event"),6);
  raw.exec("DROP TRIGGER stop_award");
  await db.recordChallengeActivity(meal);
  await db.recordChallengeActivity(meal);
  await db.recordExposure(sample,true);
  await db.setActiveChallenge(skip.challenge,await db.recordExposure(skip));
  await db.startChallenge(skip.challenge);
  await db.setActiveChallenge("device-longevity");
  await db.startChallenge("device-longevity");
  const json = await db.exportResearch();
  const {events,schemaVersion,protocolVersion} = JSON.parse(json);
  assert.equal(schemaVersion,1);
  assert.equal(protocolVersion,policy.version);
  assert.equal(events.length,7);
  assert.equal(new Set(events.map(e=>e.eventId)).size,7);
  assert.equal(new Set(events.map(e=>e.participantId)).size,1);
  assert.deepEqual(events.filter(e=>e.opportunityId===opportunity).map(e=>e.type),
    ["exposure","acceptance","start","completion"]);
  assert.deepEqual(events.filter(e=>e.challengeId===skip.challenge).map(e=>e.type),["exposure","skip"]);
  assert.deepEqual(events.filter(e=>e.opportunityId===pending).map(e=>e.type),["exposure"]);
  for (const event of events) {
    assert.deepEqual(event.features,{minutes:15});
    assert.deepEqual(Object.keys(event).sort(), ["challengeId","eventId","features","opportunityId","participantId","source","timestamp","type"]);
    assert.ok(Number.isFinite(Date.parse(event.timestamp)));
  }
  assert.doesNotMatch(json,/fixture-name|example.invalid|synthetic-photo|fixture-secret|participation_id/);
  storage.closeAllDatabases();
  const reopened = await import("./database.ts?research-restart");
  assert.equal(await reopened.exportResearch(),json);
  raw.exec("UPDATE research_opportunity SET challenge='unknown-field' WHERE challenge='plant-based-meal'");
  await assert.rejects(reopened.exportResearch(), /Invalid interaction/);
  await reopened.changeResearchConsent(false);
  for (const table of ["research_consent","research_opportunity","research_event"]) assert.equal(count(table),0);
  assert.equal(await reopened.recordExposure(sample),null);
  await assert.rejects(reopened.exportResearch());
  assert.equal((await reopened.loadPersistedAppData()).greenPoints,meal.greenPoints);
  await reopened.changeResearchConsent(true);
  await reopened.recordExposure(sample);
  assert.notEqual(JSON.parse(await reopened.exportResearch()).events[0].participantId,events[0].participantId);
  await reopened.resetLocalData();
  for (const table of ["research_consent","research_opportunity","research_event","participation"]) assert.equal(count(table),0);

  // The actual app store must use the same consent and serialization boundary.
  const { useAppStore } = await import("../store/useAppStore.ts");
  const { createQuestionnaire } = await import("./questionnaireV2.ts");
  const { recommendationsForToday } = await import("./recommendations.ts");
  const state = useAppStore.getState;
  await state().hydrate();
  const q = createQuestionnaire();
  q.answers.available_minutes_day = {state:"answered",value:20};
  q.answers.plant_based_capacity_week = {state:"answered",value:1};
  await state().saveLifestyleQuestionnaire(q);
  const [match] = recommendationsForToday(state().ruleBasedRecommendationInputs,{},getLocalDateKey());
  assert.equal(await state().displayed(match),null);
  await state().setResearch(true);
  const [id,again] = await Promise.all([state().displayed(match),state().displayed(match)]);
  assert.ok(id);
  assert.equal(again,id);
  await state().joinChallenge(meal.id,id);
  await state().startChallenge(meal.id);
  await Promise.all([state().logActivity(),state().logActivity()]);
  const eventsFromStore = JSON.parse(await state().exportEvents()).events;
  assert.deepEqual(eventsFromStore.map(e=>e.type),["exposure","acceptance","start","completion"]);
  assert.deepEqual(eventsFromStore[0].features,{minutes:20});
  await state().setResearch(false);
  assert.equal(state().researchEnabled,false);
  assert.equal(count("research_event"),0);
  assert.equal(state().greenPoints,meal.greenPoints);
  await state().resetDevice();
  assert.equal(state().greenPoints,0);
  assert.equal(state().assessment.kind,"empty");
  assert.equal(state().carbonEstimate.total,null);
  assert.equal(count("research_consent"),0);
});
