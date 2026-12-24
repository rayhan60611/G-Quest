import type { Challenge } from "./challenges";
import type { RuleBasedRecommendationInputs as Inputs } from "./questionnaireAdapters";
import type { ChallengeRecommendation } from "./recommendations";

type Level = Challenge["difficulty"];
type Action = readonly [minutes: number, criterion: string];
const actions: Record<string, Record<Level, Action>> = {
  "car-free-commute": {
    Easy: [15, "Walk or cycle safely instead of driving one short trip."],
    Medium: [15, "Plan a safe route, then walk or cycle it instead of driving one short trip."],
    Hard: [25, "Compare two safe routes, replace one short car trip on foot or by bike and note the time taken."],
  },
  "public-transport-day": {
    Easy: [10, "Use public transport instead of driving for one regular journey."],
    Medium: [12, "Check the timetable and replace one car journey with public transport."],
    Hard: [15, "Plan a connection and a backup departure, take transit instead of driving and check the actual travel time."],
  },
  "plant-based-meal": {
    Easy: [10, "Choose and eat one fully plant-based main meal."],
    Medium: [15, "Plan and assemble one fully plant-based main meal using available ingredients."],
    Hard: [25, "Plan, prepare and eat one fully plant-based main meal and plan how to reuse any excess ingredients."],
  },
  "zero-food-waste": {
    Easy: [10, "Check edible food on hand and finish today without discarding edible food."],
    Medium: [12, "Plan portions before a meal and finish today without discarding edible food."],
    Hard: [15, "Inventory food, plan portions and safe storage, then finish today without discarding edible food."],
  },
  "energy-saver": {
    Easy: [5, "Switch off an unnecessary light or device you control when safe."],
    Medium: [10, "Check one room twice today and switch off unnecessary lights or devices safely."],
    Hard: [15, "Audit two areas you control, switch off unnecessary devices safely and repeat the check this evening."],
  },
  "device-longevity": {
    Easy: [15, "Perform one safe maintenance task on your device, such as cleaning the exterior."],
    Medium: [15, "Check the care instructions, perform one recommended task and verify the device works."],
    Hard: [15, "Plan a care routine, perform one safe maintenance task, verify operation and schedule the next check."],
  },
};

export type Decision = {
  categoryId: string;
  variantId: string;
  difficulty: Level;
  status: "offered" | "skipped" | "joined" | "completed";
};

export type Round = {
  id: string;
  day: string;
  key: string | null;
  items: Decision[];
};

export function categorySet(ids: string[]) {
  if (new Set(ids).size !== ids.length || ids.some(id => !Object.prototype.hasOwnProperty.call(actions, id))) {
    throw Error("Invalid round categories");
  }
  return ids.length === 3 ? [...ids].sort().join("|") : null;
}

// UTC midnight represents the local calendar fields, independent of DST.
export function calendarDay(day: string) {
  const ms = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) throw Error("Invalid round date");
  return ms / 86400000;
}

export function variant(base: Challenge, id?: string | null): Challenge {
  if (!id) return base;
  const difficulty = (["Easy", "Medium", "Hard"] as const).find(d => id === base.id + ":" + d);
  if (!difficulty || !actions[base.id]) throw Error("Unknown challenge variant");
  const [minutes, mission] = actions[base.id][difficulty];
  return { ...base, variantId: id, difficulty, mission, description: mission,
    requiredTimePerDayMins: minutes, durationDays: 1, targetUnit: "check-in" };
}

function suitable(base: Challenge, level: Level, q: Inputs) {
  const id = base.id;
  return !!actions[id] && actions[id][level][0] <= (q.available_minutes_day.value ?? 0)
    && !(id === "energy-saver" && level === "Hard" && q.electricity_control.value !== "full_control");
}

function assignment(pool: ChallengeRecommendation[], levels: Level[], q: Inputs,
  blocked: Set<string>, chosen: Decision[] = []): Decision[] | undefined {
  if (!levels.length) {
    const key = categorySet(chosen.map(d => d.categoryId));
    return key && blocked.has(key) ? undefined : chosen;
  }
  const [difficulty, ...rest] = levels;
  for (const { challenge } of pool) {
    const categoryId = challenge.id;
    if (chosen.some(d => d.categoryId === categoryId) || !suitable(challenge, difficulty, q)) continue;
    const match = assignment(pool, rest, q, blocked, [...chosen, {
      categoryId, variantId: categoryId + ":" + difficulty, difficulty, status: "offered",
    }]);
    if (match) return match;
  }
}

// Callers must already have applied lifestyle eligibility and participation exclusions.
// The live app never supplies an unsuccessful outcome pending protocol approval.
export function selectRound(ranked: ChallengeRecommendation[], q: Inputs, day: string,
  history: Round[], outcome?: "documented-unsuccessful"): ChallengeRecommendation[] {
  const today = calendarDay(day);
  const existing = history.find(r => r.day === day);
  const blocked = new Set<string>();
  for (const round of history) {
    const age = today - calendarDay(round.day);
    if (round.key && age > 0 && age < 21) blocked.add(round.key);
  }

  let offer = existing;
  if (!offer) {
    // Enumerate category combinations in ranking order before assigning effort.
    // Avoid losing a preferred item merely because it fits only the Easy slot.
    const target: Level[] = ["Easy", "Medium", outcome === "documented-unsuccessful" ? "Medium" : "Hard"];
    let items: Decision[] | undefined;
    for (let i = 0; i < ranked.length && !items; i++) {
      for (let j = i + 1; j < ranked.length && !items; j++) {
        for (let k = j + 1; k < ranked.length && !items; k++) {
          items = assignment([ranked[i], ranked[j], ranked[k]], target, q, blocked);
        }
      }
    }
    items ??= assignment(ranked, ["Easy", "Medium"], q, blocked)
      ?? assignment(ranked, ["Easy", "Easy"], q, blocked)
      ?? assignment(ranked, ["Easy"], q, blocked);
    if (!items) return [];
    offer = { id: "round:" + day, day, key: categorySet(items.map(d => d.categoryId)), items };
  }

  const result: ChallengeRecommendation[] = [];
  for (const item of offer.items) {
    const match = ranked.find(r => r.challenge.id === item.categoryId);
    if (!match || item.status !== "offered" || !suitable(match.challenge, item.difficulty, q)) continue;
    result.push({ ...match, challenge: variant(match.challenge, item.variantId), round: offer });
  }
  return result;
}
