import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { eligibleV2 } from "../../src/services/recommender/ruleEngine.ts";
import { recommendationsForToday, toRecommenderCatalog } from "../../lib/recommendations.ts";
import { inputs, progress, eligible, priorities, rules, offer, simulate, mock } from "./demo.mjs";

const ids = deck => deck.map(row => row.challenge.id);
const meal = "plant-based-meal";
const waste = "zero-food-waste";
const energy = "energy-saver";
const uniform = p => Object.fromEntries(ids(rules).map(id => [id, p]));

test("the actual V2 engine excludes history, safety, infeasible and unsupported candidates", () => {
  const direct = eligibleV2({
    profile: null, catalog: toRecommenderCatalog(), ruleBasedRecommendationInputs: inputs,
    history: { completedChallengeIds: ["public-transport-day"] },
  });
  assert.deepEqual(eligible, direct);
  assert.deepEqual(priorities.map(r => [r.challengeId,r.score]), [[meal,2],[energy,1],[waste,1]]);
  assert.deepEqual(rules, recommendationsForToday(inputs, progress, "2026-12-27"));
  assert.deepEqual(ids(rules), [meal,energy,waste]);
});

test("only eligible candidates use the draft batch contract and one time budget", async () => {
  const { calls, status } = await simulate();
  assert.equal(status, "ready");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].map(c => c.challenge_id).sort(), ids(rules).sort());
  for (const candidate of calls[0]) {
    assert.deepEqual(candidate, {
      challenge_id: candidate.challenge_id, version: "gquest.difficulty.v1-draft",
      available_minutes_day: { state: "answered", value: 25 },
      corresponding_habit: { state: "answered", value: candidate.challenge_id === meal },
    });
  }
});

test("mock ranks resolve the tie without changing saved offers, rewards or progress", async () => {
  const before = structuredClone({ inputs, progress, offer, rules });
  const { deck, ranks } = await simulate();
  assert.deepEqual(ids(deck), [meal,waste,energy]);
  assert.deepEqual(ids(rules).map(id => ranks.get(id)), [1,1,0]);
  for (const { challenge, round } of deck) {
    assert.deepEqual(challenge, before.rules.find(r => r.challenge.id === challenge.id).challenge);
    assert.deepEqual(round, before.offer);
  }
  assert.deepEqual({ inputs, progress, offer, rules }, before);
});

test("equal predictions retain local order, even when every class probability ties", async () => {
  for (const p of [{ Easy: 0.1, Medium: 0.2, Hard: 0.7 }, { Easy: 1/3, Medium: 1/3, Hard: 1/3 }]) {
    const { deck, ranks } = await simulate("complete", uniform(p));
    assert.deepEqual(ids(deck), ids(rules));
    assert.deepEqual([...ranks.values()], Array(3).fill(p.Hard === 0.7 ? 2 : 0));
  }
});

test("conflicting predictions cannot override a higher rule score", async () => {
  const { deck } = await simulate("complete", {
    ...uniform({ Easy: 1, Medium: 0, Hard: 0 }),
    [meal]: { Easy: 0, Medium: 0, Hard: 1 },
  });
  assert.deepEqual(ids(deck), ids(rules));
});

test("offline, absent, malformed and partial responses restore the complete rules deck", async () => {
  for (const mode of ["offline", "missing", "invalid", "incomplete"]) {
    const { deck, status, calls, ranks } = await simulate(mode);
    assert.equal(status, "fallback");
    assert.equal(calls.length, mode === "offline" ? 0 : 1);
    assert.equal(ranks, undefined);
    assert.deepEqual(deck, rules);
  }
  const rejected = await simulate("complete", { ...mock, [energy]: undefined });
  assert.deepEqual(rejected.deck, rules);
});

test("fresh production modules deny inference even with fixture settings and consent", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { reviewedInference } from "./lib/inferenceApproval.ts";
    import { createOnlineSession } from "./lib/onlineRecommendations.ts";
    assert.equal(reviewedInference(), null);
    let calls = 0;
    const session = createOnlineSession({
      enabled: true, model: "fixture-1", origin: "https://synthetic.invalid",
    }, async () => { calls++; });
    await session.reset(true);
    assert.equal(session.enabled, false);
    assert.equal(session.state.getState().consent, false);
    assert.equal(calls, 0);
  `]);
});
