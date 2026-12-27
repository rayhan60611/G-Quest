// Node-only walkthrough. The existing test helper checks the real null approval
// before substituting the synthetic review in this process only.
import { fixture, review } from "../../lib/__test-support__/mockInference.mjs";
import { recommendationsForToday, toRecommenderCatalog } from "../../lib/recommendations.ts";
import { createOnlineSession } from "../../lib/onlineRecommendations.ts";
import { day, inputs, progress, priorities, rules, offer, order } from "./scenario.mjs";
export { inputs, progress, eligible, priorities, rules, offer, order } from "./scenario.mjs";

review(null);

// Invented probability distributions only. No rank or predicted label is supplied.
export const mock = {
  "plant-based-meal": { Easy: 0.32, Medium: 0.48, Hard: 0.20 },
  "energy-saver": { Easy: 0.28, Medium: 0.51, Hard: 0.21 },
  "zero-food-waste": { Easy: 0.55, Medium: 0.36, Hard: 0.09 },
};

export async function simulate(mode = "complete", probabilities = mock) {
  const { origin, model } = fixture.approval;
  const calls = [];
  async function send(url, { body }) {
    if (url !== origin + "/api/recommendations") throw Error("Unexpected destination");
    const { candidates } = JSON.parse(body);
    calls.push(candidates);
    const rows = candidates.map(({ challenge_id, version }) => ({
      challenge_id, schema_version: version, model_version: model,
      probabilities: probabilities[challenge_id],
    }));
    if (mode === "missing") return { ok: true, json: async () => [] };
    if (mode === "invalid") rows[0].probabilities = { Easy: 0.7, Medium: 0.6, Hard: 0.1 };
    if (mode === "incomplete") rows.pop();
    return { ok: true, json: async () => rows.reverse() };
  }

  review(fixture.approval);
  try {
    const session = createOnlineSession({
      enabled: true, origin, model, isOffline: async () => mode === "offline",
    }, send);
    await session.reset(true);
    await session.request(inputs, progress, day);
    const { status, ranks } = session.state.getState();
    const deck = recommendationsForToday(inputs, progress, day, [], ranks, [offer]);
    return { deck, status, ranks, calls };
  } finally {
    review(null);
  }
}

// Notes explain the fixed fixture. Only the engine determines eligibility.
const notes = {
  "car-free-commute": "Walking/cycling replacement is infeasible",
  "public-transport-day": "Already completed today",
  "device-longevity": "Assistance needed; independent care is required",
};

export async function present() {
  console.log("GreenQuest | Fictional profile | MOCK ML only | No network");
  console.log("25 min/day, 40 car km/week, transit possible, walking/cycling replacement infeasible.");
  console.log("Plant-based meals preferred and practiced (capacity 4/week), 2 food waste incidents/30 days.");
  console.log("Partial electricity control, assisted device care, Public Transport Day completed today.");
  console.log("\nCatalogue | Preference +2, novelty +1");
  for (const { id, title } of toRecommenderCatalog()) {
    const hit = priorities.find(row => row.challengeId === id);
    const detail = hit ? `eligible  ${hit.score}  ${hit.reason}`
      : "excluded     " + (notes[id] ?? "Outside the V2 lifestyle rules");
    console.log(title.padEnd(26), detail);
  }
  console.log("\nRules only   ", order(rules));
  const result = await simulate();
  if (result.status !== "ready") throw Error("Mock contract rejected");
  console.log("\nMOCK perceived difficulty    Easy   Medium   Hard   Prediction");
  for (const { challenge: { id, title } } of rules) {
    const values = fixture.labels.map(label => mock[id][label].toFixed(2).padStart(6));
    console.log(title.padEnd(26), ...values, " ", fixture.labels[result.ranks.get(id)]);
  }
  console.log("\nHybrid       ", order(result.deck));
  for (const score of new Set(rules.map(row => row.score))) {
    const tied = deck => deck.filter(row => row.score === score);
    if (tied(rules).length > 1) {
      console.log(`Score ${score} tie: ${order(tied(rules))} → ${order(tied(result.deck))}`);
    }
  }
  console.log("Saved actions and rewards (local effort is separate from the mock prediction)");
  for (const { challenge: c } of result.deck) {
    console.log(" ", c.title, "|", c.difficulty, "|", c.greenPoints, "points");
  }
  console.log("\nFallback checks | mock calls | displayed order");
  for (const mode of ["offline", "missing", "invalid", "incomplete"]) {
    const { deck, calls, status } = await simulate(mode);
    console.log(mode.padEnd(12), status, calls.length, "|", order(deck));
  }
}
