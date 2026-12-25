import { fixture, review } from "./__test-support__/mockInference.mjs";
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

test("draft suitability stays disabled in the application, including unknown objectives", async () => {
  const { approvedObjective } = await import("./onlineRecommendations.ts");
  assert.equal(createOnlineSession({...settings, objective:"suitability"}).enabled, false);
  for (const name of ["suitability", "unknown"]) {
    const objective = approvedObjective(name, settings.model);
    assert.equal(objective, null);
    const blocked = createOnlineSession({...settings, objective}, async () => { throw Error(); });
    blocked.reset(true);
    await request(blocked);
    assert.equal(blocked.metrics().requests, 0);
    assert.deepEqual(rank(blocked), recommendationsForToday(inputs, {}, day));
  }
});

test("mock binary scores use a separate endpoint, cache namespace and frozen local round", async () => {
  let rows = [], calls = 0;
  const config = {...settings, objective:"suitability", storage:{
    digest: async candidate => JSON.parse(candidate).challenge_id,
    cache:{ read:async()=>rows, write:async data=>{rows=data;}, clear:async()=>{rows=[];} },
  }};
  const send = async (url, options) => {
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(url, settings.origin + "/api/suitability");
    assert.equal(body.schema_version,"gquest.suitability.v1-draft");
    assert.equal(body.feature_version,"gquest.suitability.features.v1-draft");
    return ok(body.candidates.map(c => ({
      challenge_id:c.challenge_id, schema_version:body.schema_version,
      feature_version:body.feature_version, model_version:settings.model,
      probabilities:c.challenge_id === target ? {suitable:.9, unsuitable:.1} : {suitable:.2, unsuitable:.8},
    })));
  };
  const offline = recommendationsForToday(inputs,{},day);
  for (let i=0;i<2;i++) {
    const session = createOnlineSession(config,send);
    await request(session);
    assert.equal(session.metrics().requests,0);
    session.reset(true);
    await request(session);
    const ranks = session.state.getState().ranks;
    assert.ok(ranks.get(target) < .11);
    assert.equal(session.metrics().cacheHits, i*6);
    const next = recommendationsForToday(inputs,{},day,[],ranks,[offline[0].round]);
    const ids = deck => deck.map(m=>m.challenge.variantId).sort();
    assert.deepEqual(ids(next),ids(offline));
    const tomorrow = recommendationsForToday(inputs,{},"2026-12-21",[],ranks,[offline[0].round]);
    assert.notEqual(tomorrow[0].round.key,offline[0].round.key);
  }
  assert.equal(calls,1);
  rows[0].feature_version = "gquest.difficulty.features.v1-draft";
  const invalid = createOnlineSession(config,async (_,opts)=>ok(predictions(opts.body)));
  invalid.reset(true);
  await request(invalid);
  assert.equal(invalid.state.getState().status,"fallback");
  assert.deepEqual(rank(invalid),offline);
});

test("suitability fallback rejects incompatible scores and known-offline misses", async () => {
  for (const fault of ["offline","feature","model","scores"]) {
    const session = createOnlineSession({...settings, objective:"suitability", isOffline:async()=>fault==="offline"},
      async (_,options) => {
        const body = JSON.parse(options.body);
        return ok(body.candidates.map(c=>({
          challenge_id:c.challenge_id, schema_version:body.schema_version,
          feature_version:fault==="feature" ? "incompatible" : body.feature_version,
          model_version:fault==="model" ? "other" : settings.model,
          probabilities:{suitable:.8, unsuitable:fault==="scores" ? .8 : .2},
        })));
      });
    session.reset(true);
    await request(session);
    assert.equal(session.metrics().requests, fault==="offline" ? 0 : 1);
    assert.equal(session.state.getState().status,"fallback");
    assert.deepEqual(rank(session),recommendationsForToday(inputs,{},day));
  }
});

test("denied reviews cannot read cache, transmit or reuse ranks", async t => {
  const grant = fixture.approval;
  t.after(() => review(grant));
  let reads = 0, calls = 0;
  const storage = {cache:{read: async () => { reads++; return []; }}, digest: async () => "unused"};
  const local = recommendationsForToday(inputs, {}, day);
  for (const patch of [null, {revoked:true}, {expires:Date.now()}, {validFrom:Date.now()+60000},
    {expires:NaN}, {purpose:"research"}, {origin:"https://other.invalid"}, {objective:"suitability"},
    {schema:"old"}, {features:"old"}, {model:"other"}, {noticeVersion:"old"},
    {fields:grant.fields.slice(1)}, {fields:[...grant.fields,"identity"]}]) {
    review(patch && {...grant, ...patch});
    const session = createOnlineSession({...settings, storage, approval:grant}, async () => { calls++; });
    assert.equal(session.enabled,false);
    await session.reset(true);
    await request(session);
    assert.deepEqual(rank(session),local);
  }
  assert.equal(reads,0);
  assert.equal(calls,0);
});

test("recheck review after async work and retire stale ranks without touching progress", async t => {
  const grant = fixture.approval;
  t.after(() => review(grant));
  const revoke = () => review({...grant, revoked:true});
  let calls = 0, writes = 0;
  const progress = Object.freeze({[target]:Object.freeze({
    challengeId:target, participationDate:day, status:"Joined",
  })});
  const session = createOnlineSession(settings, async (_, {body}) => {
    calls++;
    return ok(predictions(body));
  });
  await session.reset(true);
  await session.request(inputs,progress,day);
  assert.ok(session.state.getState().ranks);
  revoke();
  await session.request(inputs,progress,day);
  assert.equal(session.state.getState().ranks,undefined);
  assert.equal(session.state.getState().consent,false);
  assert.equal(progress[target].status,"Joined");
  assert.equal(calls,1);
  for (const step of ["read","network","response"]) {
    review(grant);
    const storage = {cache:{
      read:async () => { if (step === "read") revoke(); return []; },
      write:async () => { writes++; },
    }, digest:async () => "key"};
    const trial = createOnlineSession({...settings, storage, isOffline:async () => {
      if (step === "network") revoke();
      return false;
    }}, async (_, {body}) => {
      calls++;
      revoke();
      return ok(predictions(body));
    });
    await trial.reset(true);
    await request(trial);
    assert.equal(trial.state.getState().ranks,undefined);
    assert.equal(calls,step === "response" ? 2 : 1);
  }
  assert.equal(writes,0);
});

test("invented V2 answers serialize to the shared six-category contract", async () => {
  const sent = [];
  const session = createOnlineSession(settings, async (_, {body}) => {
    sent.push(JSON.parse(body));
    return ok(predictions(body));
  });
  await session.reset(true);
  const missing = state => ({state,value:null});
  const habits = [
    ...fixture.pairs.map(([,habit]) => [answered([habit]), h => answered(h === habit)]),
    [answered(["none"]), () => answered(false)],
    [answered(["prefer_not_to_answer"]), () => missing("withheld")],
    ...fixture.missing.map(state => [missing(state), () => missing(state)]),
  ];
  for (const minutes of fixture.times) {
    for (const [answer, expected] of habits) {
      await request(session,{...inputs,available_minutes_day:answered(minutes),existing_habits:answer});
      const batch = sent.shift();
      assert.deepEqual(batch,{candidates:fixture.pairs.map(([id,habit]) => ({
        version:fixture.approval.schema, challenge_id:id,
        available_minutes_day:answered(minutes), corresponding_habit:expected(habit),
      }))});
      assert.equal(session.state.getState().status,"ready");
    }
  }
  for (const time of [answered(0),...fixture.invalidTimes.map(answered),...fixture.missing.map(missing)])
    await request(session,{...inputs,available_minutes_day:time});
  for (const value of [["invalid"],["none","energy_saving"],["prefer_not_to_answer","energy_saving"]])
    await request(session,{...inputs,existing_habits:answered(value)});
  assert.equal(sent.length,0);
});

test("mobile class order is independent of JSON key order, including ties", async () => {
  const values = [
    {Hard:0,Medium:.5,Easy:.5}, {Hard:.5,Medium:.5,Easy:0}, {Hard:1,Medium:0,Easy:0},
  ];
  const session = createOnlineSession(settings,async (_, {body}) =>
    ok(predictions(body).map(row => ({
      ...row, probabilities:values[fixture.pairs.findIndex(([id]) => row.challenge_id === id) % 3],
    }))));
  await session.reset(true);
  await request(session);
  const ranks = session.state.getState().ranks;
  assert.deepEqual(fixture.labels,["Easy","Medium","Hard"]);
  assert.deepEqual(fixture.pairs.map(([id]) => ranks.get(id)),[0,1,2,0,1,2]);
});

test("a replacement review cannot reuse earlier cache entries or session consent", async t => {
  const grant = fixture.approval;
  t.after(() => review(grant));
  let rows = [], calls = 0;
  const storage = {cache:{read:async () => rows, write:async fresh => { rows = fresh; }},
    digest:async key => key};
  const open = () => createOnlineSession({...settings,storage},async (_, {body}) => {
    calls++;
    return ok(predictions(body));
  });
  const first = open();
  await first.reset(true);
  await request(first);
  assert.equal(rows.length,6);
  review({...grant,validFrom:grant.validFrom+1});
  await request(first);
  assert.equal(first.state.getState().consent,false);
  const next = open();
  await request(next);
  assert.equal(calls,1);
  await next.reset(true);
  await request(next);
  assert.equal(next.metrics().cacheHits,0);
  assert.equal(calls,2);
});
