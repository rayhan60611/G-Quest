import test from "node:test";
import assert from "node:assert/strict";
import { reviewedInference } from "../../lib/inferenceApproval.ts";
import { applyResponse } from "./actual.mjs";
import { rules, progress, inputs, offer } from "./scenario.mjs";

const ids = deck => deck.map(row => row.challenge.id);
const fixture = rules.map(({ challenge: { id } }) => ({
  challenge_id: id,
  model_version: "exp01-rf-research-v1",
  schema_version: "gquest.difficulty.v1-draft",
  probabilities: { Easy: 0.1, Medium: 0.2, Hard: 0.7 },
}));

test("the academic path has no production approval or mock review", () => {
  assert.equal(reviewedInference(), null);
  const same = applyResponse(fixture);
  assert.deepEqual(ids(same.deck), ids(rules));
  assert.deepEqual(same.predictions.map(p => p.label), ["Hard", "Hard", "Hard"]);
  assert.equal(reviewedInference(), null);
});

test("only the tied, eligible pair can move, without changing saved offers or progress", () => {
  const before = structuredClone({ inputs, progress, offer });
  const rows = structuredClone(fixture);
  rows[2].probabilities = { Easy: 0.6, Medium: 0.2, Hard: 0.2 };
  const { deck } = applyResponse(rows.reverse());
  assert.deepEqual(ids(deck), ["plant-based-meal", "zero-food-waste", "energy-saver"]);
  for (const { challenge, round } of deck) {
    assert.deepEqual(challenge, rules.find(x => x.challenge.id === challenge.id).challenge);
    assert.deepEqual(round, before.offer);
  }
  assert.deepEqual({ inputs, progress, offer }, before);
});

test("invalid or incomplete sets cannot change the rules deck", () => {
  const replace = change => [{...fixture[0], ...change}, ...fixture.slice(1)];
  const bad = [
    null, {}, [], fixture.slice(1), [...fixture, fixture[0]], replace({ challenge_id: "device-longevity" }),
    replace({ challenge_id: fixture[1].challenge_id }), replace({ model_version: "other" }),
    replace({ schema_version: "other" }), replace({ probabilities: null }), replace({ extra: true }),
    ...[1.1, -0.1, NaN, "0.1", 0.4].map(Easy => replace({ probabilities: { Easy, Medium: 0.2, Hard: 0.7 } })),
    replace({ probabilities: { Easy: 1, Medium: 0, Other: 0 } }),
  ];
  for (const rows of bad) assert.deepEqual(applyResponse(rows), { deck: rules, predictions: [] });
});

test("eligibility and the exact scenario are checked again after transport", () => {
  const key = "energy-saver";
  progress[key] = { challengeId: key, participationDate: offer.day, status: "In Progress" };
  try {
    const result = applyResponse(fixture);
    assert.equal(result.predictions.length, 0);
    assert.deepEqual(ids(result.deck), ["plant-based-meal", "zero-food-waste"]);
  } finally {
    delete progress[key];
  }
});
