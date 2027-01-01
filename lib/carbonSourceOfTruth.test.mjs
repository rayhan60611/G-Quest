import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createQuestionnaire } from "./questionnaireV2.ts";
import { buildCarbonEstimatorInputs, buildRuleBasedRecommendationInputs } from "./questionnaireAdapters.ts";
import { weeklyCarbon, weeklyLabel } from "./weeklyCarbon.ts";
import { eligibleToday, recommendationsForToday } from "./recommendations.ts";
import { rankLifestyleChallenges } from "../src/services/recommender/lifestyleRules.ts";

const answered = value => ({ state: "answered", value });

// Files that show or compute live carbon figures. The legacy callers
// (lib/recommendations.ts, src/services/recommender/ruleEngine.ts and
// components/nova/LifestyleAssessmentFlow.tsx) are deliberately not listed.
const liveFiles = [
  ...readdirSync("app").filter(name => name.endsWith(".tsx")).map(name => "app/" + name),
  ...readdirSync("store").filter(name => name.endsWith(".ts")).map(name => "store/" + name),
  "components/nova/Screens.tsx", "components/nova/CarbonCharts.tsx",
  "components/nova/LifestyleAssessmentFlowV2.tsx",
  "lib/carbonResultsViewModel.ts", "lib/carbonCharts.ts",
];

function knownCase() {
  const q = createQuestionnaire();
  Object.assign(q.answers, {
    car_km_week: answered(50), bus_km_week: { state: "skipped", value: null }, train_km_week: answered(0),
    electricity_kwh_month: answered(180), household_size: answered(2),
  });
  return { ...q, carbonContext: ["separatePower"] };
}
const estimate = q => weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext);

test("live screens, store and chart code never call the deprecated calculators", () => {
  assert.ok(liveFiles.some(file => file === "app/insights.tsx"));
  assert.ok(liveFiles.some(file => file === "store/useAppStore.ts"));
  for (const file of liveFiles) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /calculateCarbonEstimate/, file);
    assert.doesNotMatch(source, /calculateQuestionnaireEstimate/, file);
  }
});

test("known case: car, skipped bus, zero train and shared electricity", () => {
  const result = estimate(knownCase());
  assert.ok(Math.abs(result.total - 16.632) < 0.001);
  assert.equal(weeklyLabel(result), "16.63 kg CO₂e / week");
  assert.equal(result.status, "partial");
  assert.equal(result.coverage, 0.75);
  assert.deepEqual(result.excluded.map(c => [c.key, c.reason]), [["bus_km_week", "Skipped"]]);
});

test("no inputs yields no total and the insufficient-information label", () => {
  const result = weeklyCarbon(null);
  assert.equal(result.total, null);
  assert.equal(weeklyLabel(result), "Insufficient information for a carbon estimate.");
});

test("the estimate needs no network", () => {
  const online = estimate(knownCase());
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    calls += 1;
    throw new Error("network unavailable");
  };
  try {
    assert.deepEqual(estimate(knownCase()), online);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(globalThis.fetch, originalFetch);
});

test("without cloud difficulty ranks, recommendations follow the local rule ranking", () => {
  const day = "2026-12-20";
  const q = createQuestionnaire();
  const inputs = buildRuleBasedRecommendationInputs({ ...q, answers: {
    ...q.answers,
    available_minutes_day: answered(15), car_km_week: answered(20),
    active_travel_feasibility: answered("yes"), public_transport_feasibility: answered("yes"),
    bicycle_access: answered("regular_access"), plant_based_capacity_week: answered(2),
    food_waste_incidents_30_days: answered(1), electricity_control: answered("full_control"),
    device_maintenance_ability: answered("independent"),
  }});

  let deck;
  assert.doesNotThrow(() => {
    deck = recommendationsForToday(inputs, {}, day, [], undefined, []);
  });
  assert.ok(deck.length > 0);
  assert.ok(deck.every(r => r.source === "rules"));

  // The deck is one round drawn from the local ranking: its challenges keep
  // the ranking's relative order.
  const eligible = eligibleToday(inputs, {}, day);
  const ranking = rankLifestyleChallenges(eligible, inputs, eligible.length).map(r => r.challengeId);
  const positions = deck.map(r => ranking.indexOf(r.challenge.id));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));

  // Identical to the default offline call.
  assert.deepEqual(deck, recommendationsForToday(inputs, {}, day));
});
