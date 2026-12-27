// Academic only. No app storage, approval substitution, transport or credential access.
import { eligibleToday, recommendationsForToday } from "../../lib/recommendations.ts";
import { day, inputs, progress, offer, rules, order } from "./scenario.mjs";

const model = "exp01-rf-research-v1";
const schema = "gquest.difficulty.v1-draft";
const labels = ["Easy", "Medium", "Hard"];
const habits = new Map([
  ["plant-based-meal", true], ["energy-saver", false], ["zero-food-waste", false],
]);

function matchesScenario() {
  const candidates = eligibleToday(inputs, progress, day);
  const known = inputs.existing_habits;
  return inputs.available_minutes_day.state === "answered" && inputs.available_minutes_day.value === 25 &&
    known.state === "answered" && candidates.length === habits.size &&
    new Set(candidates.map(x => x.challengeId)).size === habits.size &&
    candidates.every(({ challengeId, habit }) => habits.get(challengeId) === known.value.includes(habit));
}

export function applyResponse(rows) {
  const fallback = () => ({
    deck: recommendationsForToday(inputs, progress, day, [], undefined, [offer]), predictions: [],
  });
  if (!matchesScenario() || !Array.isArray(rows) || rows.length !== habits.size) return fallback();
  const ranks = new Map();
  const predictions = [];
  for (const row of rows) {
    const id = row?.challenge_id;
    const p = row?.probabilities;
    if (!habits.has(id) || ranks.has(id) || Object.keys(row).length !== 4 ||
        row.model_version !== model || row.schema_version !== schema ||
        !p || Object.keys(p).length !== 3) return fallback();
    const values = labels.map(key => p[key]);
    if (values.some(n => !Number.isFinite(n) || n < 0 || n > 1) ||
        Math.abs(values.reduce((a,b) => a+b, 0) - 1) > 1e-6) return fallback();
    const rank = values.indexOf(Math.max(...values));
    ranks.set(id, rank);
    predictions.push({ id, values, label: labels[rank] });
  }
  // The actual engine rechecks eligibility and restricts ranks to equal rule scores.
  const deck = recommendationsForToday(inputs, progress, day, [], ranks, [offer]);
  return { deck, predictions };
}

export function display(rows) {
  const { deck, predictions } = applyResponse(rows);
  console.log("Rules only  ", order(rules));
  if (!predictions.length) {
    console.log("Prediction unavailable. Rules-only fallback:", order(deck));
    return false;
  }
  console.log("EXP01 Random Forest |", model, "|", schema);
  console.log("Perceived difficulty       Easy       Medium     Hard       Prediction");
  for (const { id, values, label } of predictions) {
    console.log(id.padEnd(25), ...values.map(n => n.toFixed(8)), label);
  }
  console.log("Hybrid      ", order(deck));
  console.log(order(deck) === order(rules) ? "Order unchanged." : "Only tied rule scores reordered.");
  return true;
}
