import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createQuestionnaire } from "./questionnaireV2.ts";
import { validV2 } from "./questionnaireStorage.ts";
import { updateAnswer } from "./questionnaireValidation.ts";
import { buildCarbonEstimatorInputs, buildRuleBasedRecommendationInputs } from "./questionnaireAdapters.ts";
import { weeklyCarbon, weeklyLabel } from "./weeklyCarbon.ts";

const output = "GQuest_EDA_UK_GHG/outputs/";
const registry = JSON.parse(readFileSync(output + "greenquest_emission_factors.json", "utf8"));
const fixtures = readFileSync(output + "greenquest_calculation_test_cases.csv", "utf8").split("\n");
const answered = value => ({state: "answered", value});
const flags = ["localBus", "regionalRail", "separateTrips", "separatePower"];
function sample() {
  const q = createQuestionnaire();
  Object.assign(q.answers, {
    car_km_week: answered(100), bus_km_week: answered(30), train_km_week: answered(60),
    electricity_kwh_month: answered(240), household_size: answered(2),
  });
  return {...q, carbonContext: flags};
}
const estimate = q => weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext);
test("German registry matches R activity fixtures and monthly household allocation", () => {
  const result = estimate(sample());
  assert.equal(result.status, "complete-in-scope");
  assert.equal(result.coverage, 1);
  assert.equal(result.registryVersion, "1.0.0-rc.1");
  const names = ["100 personal car km","30 local bus km","60 regional rail km","240 monthly kWh shared by two"];
  result.contributions.forEach(({kg}, index) => {
    const row = fixtures.find(line => line.startsWith('"' + names[index] + '"'));
    assert.ok(Math.abs(kg - JSON.parse(row.split(",")[2])) < 1e-12);
  });
  assert.equal(weeklyLabel(result), "32.98 kg CO₂e / week");
  const q = sample();
  q.answers.electricity_kwh_month = answered(325 / 3);
  q.answers.household_size = answered(1);
  assert.ok(Math.abs(estimate(q).total - 31.89) < 1e-12);
});
test("missing states never imply zero, explicit zero needs no context", () => {
  const q = createQuestionnaire();
  q.answers.bus_km_week = {state:"skipped",value:null};
  q.answers.car_km_week = {state:"unknown",value:null};
  assert.deepEqual(estimate(q).excluded.map(c => c.state), ["unknown","skipped","untouched","untouched"]);
  assert.equal(weeklyLabel(estimate(q)), "Insufficient information for a carbon estimate.");
  assert.equal(weeklyCarbon(null).total, null);
  for (const key of ["car_km_week","bus_km_week","train_km_week","electricity_kwh_month"])
    q.answers[key] = answered(0);
  assert.equal(estimate(q).total, 0);
  assert.equal(estimate(q).coverage, 1);
});
test("ambiguous service, duplicate journeys and charging are withheld independently", () => {
  const q = sample();
  const inputs = buildCarbonEstimatorInputs(q);
  assert.equal(weeklyCarbon(inputs).total, null);
  const partial = weeklyCarbon(inputs, ["separateTrips"]);
  assert.equal(partial.status, "partial");
  assert.equal(partial.included.length, 1);
  assert.match(partial.excluded[0].reason, /Local/);
  assert.match(partial.excluded[1].reason, /Regional/);
  assert.match(partial.excluded[2].reason, /charging/);
  assert.equal(weeklyCarbon(inputs, ["localBus","regionalRail"]).total, null);
  assert.equal(weeklyCarbon({...inputs,household_size: {state:"unknown",value:null}}, flags).coverage, .75);
});
test("invalid inputs and context fail validation", () => {
  for (const [field, values] of [["household_size",[0,1.5,-1]],["car_km_week",[-1,NaN,Infinity]]]) {
    for (const value of values) {
      const q = sample();
      q.answers[field] = answered(value);
      assert.equal(validV2(q), false);
      assert.throws(() => estimate(q));
    }
  }
  for (const carbonContext of [["localBus","localBus"],["other"],null])
    assert.equal(validV2({...sample(),carbonContext}),false);
});
test("fail closed on changed registry, incompatible units or duplicate factors", () => {
  const inputs = buildCarbonEstimatorInputs(sample());
  for (const key of ["schema_version","dataset_version"])
    assert.equal(weeklyCarbon(inputs, flags, {...registry,[key]:"future"}).total,null);
  for (const change of [{input_unit:"km"},{factor_unit:"g CO2e/passenger-km"},{applicability_status:"optional_extension"}]) {
    const r = structuredClone(registry);
    Object.assign(r.records[0],change);
    assert.equal(weeklyCarbon(inputs,flags,r).excluded[0].id,"de.car_average");
  }
  const r = structuredClone(registry);
  r.records.push(r.records[0]);
  assert.equal(weeklyCarbon(inputs,flags,r).included.length,3);
});
test("edits invalidate related confirmations and leave ML projection unchanged", () => {
  const q = sample();
  assert.deepEqual(buildRuleBasedRecommendationInputs(q),buildRuleBasedRecommendationInputs({...q,carbonContext:[]}));
  const next = updateAnswer(q,"bus_km_week",answered(42)).questionnaire;
  assert.deepEqual(next.carbonContext, ["regionalRail", "separatePower"]);
  assert.equal(estimate(next).included.length,1);
});
test("both screens consume the shared store result and formatter", () => {
  for (const name of ["insights","completed"]) {
    const route = readFileSync("app/"+name+".tsx","utf8");
    assert.match(route,/state\.carbonEstimate/);
    assert.doesNotMatch(route,/activityInputs|calculateCarbonEstimate/);
  }
  assert.equal(readFileSync("components/nova/Screens.tsx","utf8").split("monthlyLabel(estimate)").length,3);
});
