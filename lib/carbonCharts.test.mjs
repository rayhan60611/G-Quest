import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { carbonChartData, germanyTrend, shareLabel } from "./carbonCharts.ts";
import { weeklyCarbon } from "./weeklyCarbon.ts";
import { createQuestionnaire } from "./questionnaireV2.ts";
import { buildCarbonEstimatorInputs } from "./questionnaireAdapters.ts";
import { updateAnswer } from "./questionnaireValidation.ts";

const answered = value => ({ state: "answered", value });
const chart = q => carbonChartData(weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext));

test("four shares and cumulative donut offsets use the unrounded covered total", () => {
  const q = createQuestionnaire();
  Object.assign(q.answers, {
    car_km_week: answered(100), bus_km_week: answered(30), train_km_week: answered(60),
    electricity_kwh_month: answered(240), household_size: answered(2),
  });
  const { rows, annual } = chart({ ...q, carbonContext: ["separateTrips","localBus","regionalRail","separatePower"] });
  const weekly = 16.4 + 2.7 + 2.64 + 240 * 12 / 52 / 2 * 0.406;
  assert.ok(Math.abs(annual - weekly * 52) < 1e-10);
  let offset = 0;
  for (const row of rows) {
    assert.equal(row.offset, offset);
    assert.ok(Math.abs(row.share - row.kg / weekly) < 1e-12);
    offset += row.share;
  }
  assert.ok(Math.abs(offset - 1) < 1e-12);
  assert.equal(shareLabel(rows[0].share), "49.7%");
  assert.equal(shareLabel(0.00001), "<0.1%");
});

test("unknown, skipped and absent assessments have no shares or annual estimate", () => {
  const q = createQuestionnaire();
  q.answers.bus_km_week = {state:"skipped", value:null};
  q.answers.car_km_week = {state:"unknown", value:null};
  for (const data of [chart(q), carbonChartData(weeklyCarbon(null))]) {
    assert.equal(data.annual, null);
    assert.ok(data.rows.every(row => row.share === null && row.kg === null && row.reason));
  }
});

test("answered zero has an annual value and no division by zero", () => {
  const q = createQuestionnaire();
  q.answers.car_km_week = answered(0);
  const { rows, annual } = chart(q);
  assert.equal(annual, 0);
  assert.equal(rows[0].kg, 0);
  assert.equal(rows[1].kg, null);
  assert.ok(rows.every(row => row.share === null && row.offset === 0));
});

test("partial chart follows assessment edits and revoked travel confirmations", () => {
  const q = createQuestionnaire();
  q.answers.car_km_week = answered(100);
  q.answers.bus_km_week = answered(30);
  q.answers.train_km_week = answered(0);
  const initial = {...q, carbonContext:["separateTrips","localBus"]};
  assert.ok(chart(initial).rows[0].share < 1);
  const edited = updateAnswer(initial,"bus_km_week",answered(0)).questionnaire;
  assert.deepEqual(chart(edited).rows.map(r => r.share),[1,0,0,null]);
  const ambiguous = updateAnswer(initial,"bus_km_week",answered(40)).questionnaire;
  assert.equal(chart(ambiguous).rows[1].share, null);
  assert.match(chart(ambiguous).rows[1].reason,/unconfirmed/);
});

test("Germany series uses annual territorial CO2 in million tonnes throughout 1990–2025", () => {
  const rows = germanyTrend();
  assert.equal(rows.length, 36);
  assert.deepEqual(rows[0], {year:1990,co2:1054.796});
  assert.deepEqual(rows.at(-1), {year:2025,co2:573.466});
  const data = JSON.parse(readFileSync("GQuest_EDA_OWID/outputs/owid_environmental_statistics.json","utf8"));
  assert.equal(germanyTrend({...data,units:{co2:"tonnes per capita"}}),null);
  assert.equal(germanyTrend({...data,records:data.records.slice(1)}),null);
  data.records[5].co2 = null;
  assert.equal(germanyTrend(data),null);
});
