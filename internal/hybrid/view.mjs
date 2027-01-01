import { toRecommenderCatalog } from "../../lib/recommendations.ts";
import { applyResponse } from "./actual.mjs";
import { eligible, inputs, notes, priorities, rules } from "./scenario.mjs";

let data = "";
for await (const chunk of process.stdin) data += chunk;
const rows = JSON.parse(data);
const { deck, predictions } = applyResponse(rows);
const describe = ({ challenge: { id, title } }) => ({
  id, title, minutes: eligible.find(item => item.challengeId === id).minutes,
  score: priorities.find(item => item.challengeId === id).score,
});
const excluded = toRecommenderCatalog()
  .filter(({ id }) => !priorities.some(item => item.challengeId === id))
  .map(({ id, title }) => ({ title, reason: notes[id] ?? "Outside the V2 lifestyle rules" }));

console.log(JSON.stringify({
  minutes: inputs.available_minutes_day.value, excluded, rules: rules.map(describe),
  hybrid: deck.map(describe), predictions,
  model: predictions.length ? rows[0].model_version : null,
}));
