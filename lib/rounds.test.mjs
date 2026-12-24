import assert from "node:assert/strict";
import test from "node:test";
import { createQuestionnaire } from "./questionnaireV2.ts";
import { buildRuleBasedRecommendationInputs } from "./questionnaireAdapters.ts";
import { recommendationsForToday } from "./recommendations.ts";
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
import { CHALLENGES } from "./challenges.ts";
import { categorySet, selectRound, variant } from "./rounds.ts";

const ids = ["energy-saver","plant-based-meal","zero-food-waste","device-longevity","car-free-commute","public-transport-day"];
const levels = ["Easy","Medium","Hard"];
const base = recommendationsForToday(inputs, {}, day);
const efforts = rows => rows.map(r => r.challenge.difficulty);

test("all 18 actions have distinct criteria, original rewards and one check-in", () => {
  const criteria = new Set();
  for (const id of ids) {
    const original = CHALLENGES.find(c => c.id === id);
    for (const d of levels) {
      const action = variant(original, id + ":" + d);
      assert.equal(action.greenPoints, original.greenPoints);
      assert.equal(action.targetCount, 1);
      assert.equal(action.difficulty, d);
      assert.equal(original.variantId, undefined);
      criteria.add(action.mission);
    }
  }
  assert.equal(criteria.size, 18);
});

test("inactivity cannot activate adaptation, explicit outcome can", () => {
  assert.deepEqual(efforts(base), levels);
  assert.deepEqual(efforts(selectRound(base,inputs,day,[],"documented-unsuccessful")), ["Easy","Medium","Medium"]);
  assert.deepEqual(selectRound(base,{...inputs,available_minutes_day:answered(0)},day,[]), []);
  assert.equal(selectRound(base.slice(0,1),inputs,day,[]).length,1);
});

test("permutations blocked across DST through day 20 and released on day 21", () => {
  const round = base[0].round;
  const reversed = [...base].reverse();
  assert.equal(categorySet(reversed.map(r => r.challenge.id)), round.key);
  assert.throws(() => categorySet([ids[0],ids[0],ids[1]]));
  const history = [{...round,day:"2026-03-20"}];
  assert.equal(selectRound(reversed,inputs,"2026-04-09",history).length,2);
  assert.deepEqual(efforts(selectRound(reversed,inputs,"2026-04-10",history)),levels);
});

test("20 different triples, then a smaller deck without inventing failure", () => {
  const history = [];
  for (let i=1;i<=21;i++) {
    const date = "2026-05-" + String(i).padStart(2,"0");
    const deck = recommendationsForToday(inputs,{},date,[],undefined,history);
    if (i===21) {
      assert.equal(deck.length,2);
      assert.equal(deck[0].round.key,null);
    } else {
      assert.deepEqual(efforts(deck),levels);
      history.push(deck[0].round);
    }
  }
  assert.equal(new Set(history.map(r => r.key)).size,20);
});

test("online and cached ranks preserve offers, eligibility and active participations", () => {
  const ranks = new Map(ids.map((id,i)=>[id,i]));
  const history = [base[0].round];
  const online = recommendationsForToday(inputs,{},day,[],ranks,history);
  assert.ok(online.every(r => r.source === "ml"));
  const keys = deck => deck.map(r => r.challenge.variantId).sort();
  assert.deepEqual(keys(online),keys(base));
  const active = base[0].challenge.id;
  const progress = {[active]:{challengeId:active,participationDate:day,status:"In Progress"}};
  const remaining = recommendationsForToday(inputs,progress,day,[base[1].challenge.id],ranks,history);
  assert.deepEqual(keys(remaining),keys(base.slice(2)));
  assert.equal(recommendationsForToday({...inputs,available_minutes_day:answered(0)}, {},day,[],ranks,history).length,0);
});
