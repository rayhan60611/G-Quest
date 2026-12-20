import assert from "node:assert/strict";
import test from "node:test";
import { createQuestionnaire } from "./questionnaireV2.ts";
import { buildRuleBasedRecommendationInputs } from "./questionnaireAdapters.ts";
import { recommendationsForToday } from "./recommendations.ts";
import { createOnlineSession } from "./onlineRecommendations.ts";

const settings = { enabled: true, origin: "https://synthetic.invalid", model: "fixture-1" };
const day = "2026-12-20";
const answered = value => ({ state: "answered", value });
const questionnaire = createQuestionnaire();
const inputs = buildRuleBasedRecommendationInputs({ ...questionnaire, answers: {
  ...questionnaire.answers,
  available_minutes_day: answered(15), car_km_week: answered(20),
  active_travel_feasibility: answered("yes"), public_transport_feasibility: answered("yes"),
  bicycle_access: answered("regular_access"), plant_based_capacity_week: answered(2),
  food_waste_incidents_30_days: answered(1), electricity_control: answered("full_control"),
  device_maintenance_ability: answered("independent"),
}});
const target = "device-longevity";
const predictions = body => JSON.parse(body).candidates.map(c => ({
  challenge_id: c.challenge_id, schema_version: c.version, model_version: settings.model,
  probabilities: c.challenge_id === target
    ? { Easy: .8, Medium: .1, Hard: .1 } : { Easy: .1, Medium: .1, Hard: .8 },
})).reverse();
const ok = data => ({ ok: true, json: async () => data });
const request = (session, q = inputs) => session.request(q, {}, day);
const rank = (session, q = inputs) => recommendationsForToday(q, {}, day, [], session.state.getState().ranks);

test("explicit opt-in plus flag, trusted configuration and separate action required", async () => {
  let calls = 0;
  const send = async () => { calls++; throw Error(); };
  for (const patch of [{enabled:false}, {origin:"http://synthetic.invalid"}, {model:""}]) {
    const session = createOnlineSession({...settings, ...patch}, send);
    session.reset(true);
    await request(session);
  }
  const session = createOnlineSession(settings, send);
  await request(session);
  session.reset(true);
  await request(session, null);
  await request(session, {...inputs, preferred_challenges: answered(["none"])});
  await request(session, {...inputs, available_minutes_day: answered(0)});
  assert.equal(calls, 0);
});

test("V2 to one minimal batch, offline immediately, duplicate taps and local reranking", async () => {
  let calls = 0, finish;
  const session = createOnlineSession(settings, (url, init) => {
    calls++;
    assert.equal(url, settings.origin + "/api/recommendations");
    assert.equal(init.credentials, "omit");
    const { candidates } = JSON.parse(init.body);
    assert.equal(candidates.length, 6);
    assert.equal(new Set(candidates.map(c => c.challenge_id)).size, 6);
    for (const c of candidates) {
      assert.deepEqual(Object.keys(c).sort(), ["available_minutes_day","challenge_id","corresponding_habit","version"]);
      assert.equal(c.version, "gquest.difficulty.v1-draft");
      assert.deepEqual(c.available_minutes_day, answered(15));
      assert.deepEqual(c.corresponding_habit, {state:"untouched",value:null});
    }
    return new Promise(resolve => { finish = () => resolve(ok(predictions(init.body))); });
  });
  const offline = rank(session);
  session.reset(true);
  const pending = request(session);
  await request(session);
  assert.equal(calls, 1);
  assert.equal(session.state.getState().status, "loading");
  assert.deepEqual(rank(session), offline);
  finish();
  await pending;
  const matches = rank(session);
  assert.equal(matches.length, 3);
  assert.equal(matches[0].challenge.id, target);
  assert.ok(matches.every(m => m.source === "ml"));
  session.reset(false);
  assert.deepEqual(rank(session), offline);
});

test("preferences outrank difficulty and disclosed habits are candidate-specific", async () => {
  const q = { ...inputs, preferred_challenges: answered(["energy-saver"]),
    existing_habits: answered(["energy_saving"]) };
  let batch;
  const session = createOnlineSession(settings, async (_, {body}) => {
    batch = JSON.parse(body).candidates;
    return ok(predictions(body));
  });
  session.reset(true);
  await request(session, q);
  assert.equal(rank(session, q)[0].challenge.id, "energy-saver");
  for (const c of batch) assert.deepEqual(c.corresponding_habit, answered(c.challenge_id === "energy-saver"));
  for (const state of ["unknown", "skipped", "withheld"]) {
    const habits = state === "withheld" ? answered(["prefer_not_to_answer"]) : {state,value:null};
    await request(session, {...q, existing_habits: habits});
    assert.deepEqual(batch[0].corresponding_habit, {state,value:null});
  }
});

test("never transmit or reintroduce active, completed, skipped or infeasible candidates", async () => {
  const progress = Object.fromEntries([target,"plant-based-meal","energy-saver"].map((id,i) =>
    [id, Object.freeze({challengeId:id,participationDate:day,status:["In Progress","Completed","Joined"][i]})]));
  const q = {...inputs,car_km_week:answered(0)};
  const skipped = ["public-transport-day"];
  let sent;
  const session = createOnlineSession(settings, async (_, {body}) => {
    sent = JSON.parse(body).candidates.map(c => c.challenge_id);
    return ok(predictions(body));
  });
  session.reset(true);
  await session.request(q, progress, day, skipped);
  assert.deepEqual(sent, ["zero-food-waste"]);
  await session.request(inputs, progress, day, skipped);
  assert.deepEqual(sent.sort(), ["car-free-commute","zero-food-waste"]);
  const updated = recommendationsForToday(inputs,progress,day,[...skipped,"zero-food-waste"],session.state.getState().ranks);
  assert.deepEqual(updated.map(m => m.challenge.id), ["car-free-commute"]);
  assert.equal(updated[0].source, "rules");
});

test("all invalid batches, HTTP errors, offline and timeout revert to rules", async () => {
  const cases = [
    async () => { throw Error("offline"); }, async () => ({ok:false,status:503}),
    async () => new Promise(() => {}), async () => ok(null),
    ...[p => p.slice(1), p => [p[1],...p.slice(1)], p => [...p,p[0]],
      ...[{challenge_id:"other"}, {model_version:"unexpected"}, {schema_version:"old"},
        ...[NaN, Infinity, -1, 1.1, "0.8", .2].map(Easy => ({probabilities:{Easy,Medium:.1,Hard:.1}}))
      ].map(patch => p => [{...p[0],...patch},...p.slice(1)])
    ].map(change => async (_, {body}) => ok(change(predictions(body)))),
  ];
  for (const send of cases) {
    const session = createOnlineSession(settings, send, 15);
    session.reset(true);
    await request(session);
    assert.equal(session.state.getState().status, "fallback");
    assert.deepEqual(rank(session), recommendationsForToday(inputs,{},day));
  }
});

test("withdrawal aborts and discards late results", async () => {
  let signal, finish;
  const session = createOnlineSession(settings, (_, init) => {
    signal = init.signal;
    return new Promise(resolve => { finish = () => resolve(ok(predictions(init.body))); });
  });
  session.reset(true);
  const pending = request(session);
  session.reset(false);
  assert.ok(signal.aborted);
  finish();
  await pending;
  assert.equal(session.state.getState().ranks, undefined);
});

test("known offline, delay, request metrics, timeout and stale background response", async () => {
  let offline = true, calls = 0, bytes = 0;
  const session = createOnlineSession({...settings, isOffline: async () => offline}, async (_, init) => {
    calls++;
    bytes += Buffer.byteLength(init.body);
    await new Promise(done => setTimeout(done, 20));
    return ok(predictions(init.body));
  }, 1000);
  session.reset(true);
  await request(session);
  assert.equal(calls,0);
  assert.equal(session.metrics().fallbacks,1);
  offline = false;
  const pending = request(session);
  await request(session);
  assert.ok(rank(session).every(m => m.source === "rules"));
  await pending;
  assert.equal(calls,1);
  assert.equal(session.metrics().requestBytes, bytes);
  assert.ok(session.metrics().totalLatencyMs >= 10);
  assert.equal(session.state.getState().status,"ready");
  const stale = request(session);
  await Promise.resolve();
  session.invalidate(true);
  await stale;
  await new Promise(done => setTimeout(done, 35));
  assert.equal(session.state.getState().consent,true);
  assert.equal(session.state.getState().status,"idle");
  assert.equal(session.state.getState().ranks,undefined);
  let signal;
  const timed = createOnlineSession(settings, (_, init) => {
    signal = init.signal;
    return new Promise(() => {});
  },10);
  timed.reset(true);
  await request(timed);
  assert.equal(signal.aborted,true);
  assert.equal(timed.metrics().fallbacks,1);
  assert.equal(timed.metrics().requests,1);
  assert.equal(timed.state.getState().status,"fallback");
});

test("no navigation traffic and no fetch after cancellation during local lookup", async () => {
  let reads = 0, sends = 0, finish;
  const cache = {
    read: () => { reads++; return new Promise(resolve => { finish = resolve; }); },
    clear: async () => {},
  };
  const session = createOnlineSession({...settings, storage:{cache,digest:async () => "synthetic"}},
    async () => { sends++; throw Error(); });
  await session.reset(true);
  for (let i=0; i<10; i++) {
    rank(session);
    session.invalidate(true);
  }
  assert.equal(reads,0);
  assert.equal(sends,0);
  const pending = request(session);
  await Promise.resolve();
  assert.equal(reads,1);
  session.invalidate(false);
  finish([]);
  await pending;
  assert.equal(sends,0);
  assert.equal(session.metrics().requests,0);
});
