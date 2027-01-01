import test from "node:test";
import assert from "node:assert/strict";
import { createQuestionnaire } from "./questionnaireV2.ts";
import { buildCarbonEstimatorInputs } from "./questionnaireAdapters.ts";
import { buildCarbonResultsViewModel } from "./carbonResultsViewModel.ts";
import { carbonChartData } from "./carbonCharts.ts";
import { weeklyCarbon, monthlyKg, monthlyLabel, weeklyLabel } from "./weeklyCarbon.ts";

// GQUEST-24 section 6 worked examples (kg CO2e per average month, 52/12 weeks per month).
// Factors are the hypothetical/provisional demonstration set, not approved production factors.
const EF = { car: 0.164, bus: 0.090, rail: 0.044, power: 0.406 };
const MONTH = 52 / 12;
const answered = value => ({ state: "answered", value });
const unknown = () => ({ state: "unknown", value: null });
const flags = ["localBus", "regionalRail", "separateTrips", "separatePower"];

function run(answers) {
  const q = createQuestionnaire();
  Object.assign(q.answers, answers);
  const estimate = weeklyCarbon(buildCarbonEstimatorInputs(q), flags);
  const byId = Object.fromEntries(estimate.contributions.map(c => [c.id, c]));
  return { q, estimate, byId, vm: buildCarbonResultsViewModel(estimate, q.answers) };
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " != " + expected);

test("GQUEST-24 Test A: local public transport and shared electricity = 59.68 kg CO2e/month", () => {
  const { estimate, byId, vm } = run({
    car_km_week: answered(0), bus_km_week: answered(30), train_km_week: answered(60),
    electricity_kwh_month: answered(180), household_size: answered(2),
  });
  // Components computed independently from the specification formulas.
  near(monthlyKg(byId["de.car_average"].kg), 0 * EF.car * MONTH);
  near(monthlyKg(byId["de.bus_local"].kg), 30 * EF.bus * MONTH);
  near(monthlyKg(byId["de.rail_regional"].kg), 60 * EF.rail * MONTH);
  near(monthlyKg(byId["de.electricity_household"].kg), (180 / 2) * EF.power);
  assert.equal(monthlyKg(byId["de.bus_local"].kg).toFixed(2), "11.70");
  assert.equal(monthlyKg(byId["de.rail_regional"].kg).toFixed(2), "11.44");
  assert.equal(monthlyKg(byId["de.electricity_household"].kg).toFixed(2), "36.54");
  assert.equal(estimate.status, "complete-in-scope");
  assert.equal(monthlyLabel(estimate), "59.68 kg CO₂e / month");
  assert.equal(vm.electricity.formattedValue, "36.54 kg CO₂e / month");
  assert.equal(vm.combinedTotalLabel, "59.68 kg CO₂e / month");
  assert.equal(vm.annualizedLabel, (estimate.total * 52).toFixed(2) + " kg CO₂e / year");
  assert.ok(Math.abs(estimate.total * 52 - 59.68 * 12) < 0.05); // displayed monthly total x 12, within rounding
});

test("GQUEST-24 Test B: car-heavy travel, electricity unknown = 108.51 kg CO2e/month, partial", () => {
  const { estimate, byId, vm } = run({
    car_km_week: answered(150), bus_km_week: answered(0), train_km_week: answered(10),
    electricity_kwh_month: unknown(), household_size: unknown(),
  });
  near(monthlyKg(byId["de.car_average"].kg), 150 * EF.car * MONTH);
  near(monthlyKg(byId["de.rail_regional"].kg), 10 * EF.rail * MONTH);
  assert.equal(monthlyKg(byId["de.car_average"].kg).toFixed(2), "106.60");
  assert.equal(monthlyKg(byId["de.rail_regional"].kg).toFixed(2), "1.91");
  // Unknown electricity stays unavailable: not zero, not substituted.
  assert.equal(byId["de.electricity_household"].kg, null);
  assert.equal(byId["de.electricity_household"].state, "unknown");
  assert.equal(estimate.status, "partial");
  assert.equal(estimate.coverage, 0.75);
  assert.equal(monthlyLabel(estimate), "108.51 kg CO₂e / month");
  assert.equal(vm.showCombinedTotal, false);
  assert.equal(vm.annualizedLabel, null);
  assert.equal(vm.transport.formattedValue, "108.51 kg CO₂e / month");
  assert.equal(vm.electricity.available, false);
});

test("GQUEST-24 Test C: zero travel and shared electricity = 32.48 kg CO2e/month", () => {
  const { estimate, byId, vm } = run({
    car_km_week: answered(0), bus_km_week: answered(0), train_km_week: answered(0),
    electricity_kwh_month: answered(240), household_size: answered(3),
  });
  for (const id of ["de.car_average", "de.bus_local", "de.rail_regional"]) assert.equal(byId[id].kg, 0);
  near(monthlyKg(byId["de.electricity_household"].kg), (240 / 3) * EF.power);
  assert.equal(estimate.status, "complete-in-scope");
  assert.equal(monthlyLabel(estimate), "32.48 kg CO₂e / month");
  assert.equal(vm.electricity.formattedValue, "32.48 kg CO₂e / month");
});

test("registry factors still equal the specification's demonstration factors", () => {
  const { byId } = run({ car_km_week: answered(1), bus_km_week: answered(0), train_km_week: answered(0),
    electricity_kwh_month: answered(1), household_size: answered(1) });
  assert.equal(byId["de.car_average"].factor.factor_value, EF.car);
  assert.equal(byId["de.bus_local"].factor.factor_value, EF.bus);
  assert.equal(byId["de.rail_regional"].factor.factor_value, EF.rail);
  assert.equal(byId["de.electricity_household"].factor.factor_value, EF.power);
});

test("weekly calculation unchanged; annual figure is consistent (monthly x 12 = weekly x 52)", () => {
  const { estimate } = run({
    car_km_week: answered(0), bus_km_week: answered(30), train_km_week: answered(60),
    electricity_kwh_month: answered(180), household_size: answered(2),
  });
  near(estimate.total, 30 * EF.bus + 60 * EF.rail + (180 * 12 / 52 / 2) * EF.power);
  assert.match(weeklyLabel(estimate), /kg CO₂e \/ week$/);
  near(monthlyKg(estimate.total) * 12, estimate.total * 52);
  near(carbonChartData(estimate).annual, monthlyKg(estimate.total) * 12);
});

test("withheld categories stay unavailable without confirmations (not silently zero)", () => {
  const q = createQuestionnaire();
  Object.assign(q.answers, {
    car_km_week: answered(0), bus_km_week: answered(30), train_km_week: answered(60),
    electricity_kwh_month: answered(180), household_size: answered(2),
  });
  const estimate = weeklyCarbon(buildCarbonEstimatorInputs(q), []);
  assert.equal(estimate.status, "partial");
  assert.equal(monthlyLabel(estimate), "0.00 kg CO₂e / month"); // only the explicit-zero car is covered
  assert.deepEqual(estimate.excluded.map(c => c.id), ["de.bus_local", "de.rail_regional", "de.electricity_household"]);
});
