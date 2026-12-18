/// <reference types="jest" />
import { createQuestionnaire, untouched } from "../lib/questionnaireV2";
import { buildRuleBasedRecommendationInputs, type RuleBasedRecommendationInputs as Inputs } from "../lib/questionnaireAdapters";
import { getChallengeRecommendations, getRecommendedChallengesForApp, recommendationsForToday, toRecommenderCatalog } from "../lib/recommendations";
import { getEligibleChallengeIds, getRecommendedChallenges, getRuleBasedRecommendations, type RecommenderInput } from "../src/services/recommender";
import type { ChallengeProgress } from "../lib/domain";

const yes = { state: "answered", value: "yes" } as const;
const no = { state: "answered", value: "no" } as const;
const unknown = { state: "unknown", value: null } as const;
const skipped = { state: "skipped", value: null } as const;
function answer<const T>(value: T) { return { state: "answered" as const, value }; }
const commute = "car-free-commute";
const transit = "public-transport-day";
const meal = "plant-based-meal";
const waste = "zero-food-waste";
const energy = "energy-saver";
const device = "device-longevity";
const blank = buildRuleBasedRecommendationInputs(createQuestionnaire());
const base: Inputs = { ...blank, available_minutes_day: answer(15) };
const all: Inputs = {
  ...base, car_km_week: answer(30), active_travel_feasibility: yes,
  public_transport_feasibility: yes, bicycle_access: answer("regular_access"),
  plant_based_capacity_week: answer(2), food_waste_incidents_30_days: answer(1),
  electricity_control: answer("full_control"), device_maintenance_ability: answer("independent"),
};
const catalog = toRecommenderCatalog();
function run(inputs: Partial<Inputs>, options: Partial<RecommenderInput> = {}) {
  return getRuleBasedRecommendations({
    profile: null, catalog, ruleBasedRecommendationInputs: { ...base, ...inputs }, ...options,
  });
}
function ids(inputs: Partial<Inputs>, options?: Partial<RecommenderInput>) {
  return run(inputs, options).map(r => r.challengeId);
}

test("all six missions require their own answers", () => {
  expect(ids({})).toEqual([]);
  expect(ids({ car_km_week: answer(4), active_travel_feasibility: yes })).toEqual([commute]);
  expect(ids({ car_km_week: answer(4), public_transport_feasibility: yes })).toEqual([transit]);
  expect(ids({ plant_based_capacity_week: answer(1) })).toEqual([meal]);
  expect(ids({ food_waste_incidents_30_days: answer(1) })).toEqual([waste]);
  expect(ids({ electricity_control: answer("full_control") })).toEqual([energy]);
  expect(ids({ device_maintenance_ability: answer("independent") })).toEqual([device]);
});

test.each([unknown, skipped, untouched, answer(0)])("unconfirmed or zero distance blocks both trips %p", car => {
  expect(ids({ car_km_week: car, public_transport_feasibility: yes, active_travel_feasibility: yes })).toEqual([]);
});

test("inconsistent no-car response vetoes travel, transit no does not exclude walking", () => {
  const trip = { car_km_week: answer(20), active_travel_feasibility: yes };
  expect(ids({ ...trip, public_transport_feasibility: answer("not_applicable_no_car") })).toEqual([]);
  expect(ids({ ...trip, public_transport_feasibility: no })).toEqual([commute]);
  expect(ids({ ...trip, active_travel_feasibility: no, bicycle_access: answer("regular_access") })).toEqual([]);
  expect(ids({ ...trip, active_travel_feasibility: answer("not_applicable_no_short_car_journeys") })).toEqual([]);
});

test.each([unknown, skipped, untouched, answer("unable_to_cycle"), answer("prefer_not_to_cycle"),
  answer("can_cycle_no_bicycle"), answer("prefer_not_to_answer")])("no cycling prescription with %p", access => {
  const [rec] = run({ car_km_week: answer(10), active_travel_feasibility: yes, bicycle_access: access });
  expect(rec.challengeId).toBe(commute);
  expect(rec.reason).toMatch(/walk/i);
  expect(rec.reason).not.toMatch(/cycl|bike/i);
});

test("travel suggestions keep each mode conditional even with bicycle access", () => {
  const trip = { car_km_week: answer(10), active_travel_feasibility: yes };
  expect(run(trip)[0].reason).toMatch(/only if walking/i);
  const [withBike] = run({ ...trip, bicycle_access: answer("regular_access") });
  expect(withBike.reason).toMatch(/walk only if/i);
  expect(withBike.reason).toMatch(/cycle if/i);
});

test("undisclosed habits do not create a claim about the user's routine", () => {
  const partial = { electricity_control: answer("partial_control") };
  for (const existing_habits of [unknown, untouched, skipped, answer(["prefer_not_to_answer"])]) {
    const [result] = run({ ...partial, existing_habits });
    expect(result.reason).toMatch(/partial control/i);
    expect(result.reason).not.toMatch(/share|already|new habit/i);
  }
});

test("capacity is separate from zero-waste maintenance", () => {
  const results = run({ plant_based_capacity_week: answer(0), food_waste_incidents_30_days: answer(0) });
  expect(results.map(r => r.challengeId)).toEqual([waste]);
  expect(results[0].reason).toMatch(/keep that habit/i);
});

test("no control, inability or unconfirmed assistance cannot be overridden", () => {
  for (const ability of ["currently_unable", "with_assistance"] as const) {
    expect(ids({ electricity_control: answer("no_control"), device_maintenance_ability: answer(ability),
      preferred_challenges: answer([energy, device]) })).toEqual([]);
  }
  expect(run({ electricity_control: answer("partial_control") })[0].reason).toMatch(/you control/);
});

test("time budget and stable order, independent of catalogue order and duplicates", () => {
  for (const budget of [unknown, skipped, untouched, answer(0), answer(4)]) {
    expect(ids({ ...all, available_minutes_day: budget })).toEqual([]);
  }
  expect(ids({ ...all, available_minutes_day: answer(5) })).toEqual([energy]);
  expect(ids({ ...all, available_minutes_day: answer(10), preferred_challenges: answer([device, commute]) }))
    .toEqual([energy, meal, transit]);
  expect(ids(all, { catalog: [...catalog, ...catalog].reverse() })).toEqual([energy, meal, transit]);
  expect(run(all)).toEqual(run(all));
});

test("preferences outrank novelty, maintenance stays possible and none means none", () => {
  expect(ids({ ...all, preferred_challenges: answer(["none"]) })).toEqual([]);
  for (const selection of [answer(["undecided"]), unknown, skipped, untouched]) {
    expect(ids({ ...all, preferred_challenges: selection })).toEqual(ids(all));
  }
  const habits = answer(["energy_saving","device_maintenance"]);
  expect(ids({ ...all, existing_habits: habits })).toEqual([meal, transit, waste]);
  expect(ids({ ...all, existing_habits: habits, preferred_challenges: answer([device]) }))
    .toEqual([device, meal, transit]);
});

test("no fallback reintroduces exclusions, even via the optional provider path", async () => {
  const history = { activeChallengeIds: [energy, transit], completedChallengeIds: [meal, device],
    skippedChallengeIds: [waste, commute] };
  expect(run(all, { history })).toEqual([]);
  const provider = jest.fn();
  expect(await getRecommendedChallenges({ catalog, profile: null, history, ruleBasedRecommendationInputs: all }, provider))
    .toEqual([]);
  expect(provider).not.toHaveBeenCalled();
  expect(await getRecommendedChallenges({ catalog, profile: null, history: { skippedChallengeIds: catalog.map(c => c.id) } },
    () => [{ challengeId: meal, reason: "excluded", score: 1, source: "ml" }])).toEqual([]);
});

test("V2 edits override legacy hints in both application interfaces", async () => {
  const legacy = { answers: { 0: "Public transport" }, activeChallengeId: null, completedChallengeIds: [] };
  const options = { ...legacy, ruleBasedRecommendationInputs: { ...base, electricity_control: answer("partial_control") } };
  expect(getChallengeRecommendations(legacy)[0].challenge.id).toBe(transit);
  expect(getChallengeRecommendations({ ...legacy, ruleBasedRecommendationInputs: null })).toEqual([]);
  expect(getChallengeRecommendations(options)[0].challenge.id).toBe(energy);
  expect(await getRecommendedChallengesForApp(options)).toEqual(getChallengeRecommendations(options));
  expect(getChallengeRecommendations({ ...options, ruleBasedRecommendationInputs: base })).toEqual([]);
});

test("all today's participations are excluded and yesterday's are available again", () => {
  const today = "2026-12-14";
  const progress = (challengeId: string, status: ChallengeProgress["status"]): ChallengeProgress => ({
    challengeId, status, participationDate: today, participationId: challengeId, progressCount: 0,
    pointsAwarded: 0, startedAt: today, completedAt: null,
  });
  const history = { [meal]: progress(meal,"Joined"), [energy]: progress(energy,"Completed"),
    [transit]: progress(transit,"In Progress") };
  expect(recommendationsForToday(all,history,today).map(r => r.challenge.id)).toEqual([waste, commute, device]);
  expect(recommendationsForToday(all,history,"2026-12-15").map(r => r.challenge.id)).toEqual([energy, meal, transit]);
});

test.each([unknown, skipped, untouched, answer(["prefer_not_to_answer"])])(
  "missing or withheld habits earn no novelty points %p", existing_habits => {
    const input = { ...base, existing_habits, plant_based_capacity_week: answer(1) };
    expect(run(input)[0]).toMatchObject({ challengeId: meal, score: 0 });
    expect(run({ ...input, preferred_challenges: answer([meal]) })[0].score).toBe(2);
  },
);

test("only disclosed absence earns novelty and zero waste remains maintenance", () => {
  const input = { ...base, plant_based_capacity_week: answer(1), food_waste_incidents_30_days: answer(0) };
  expect(run({ ...input, existing_habits: answer(["none"]) }).map(r => [r.challengeId,r.score]))
    .toEqual([[meal,1],[waste,0]]);
  expect(run({ ...input, existing_habits: answer(["plant_based_meals"]) })[0].score).toBe(0);
  expect(run({ ...input, existing_habits: answer(["energy_saving"]),
    preferred_challenges: answer([meal]) })[0].score).toBe(3);
});

test("eligibility exposes six targets before ranking and honours exclusions before preferences", () => {
  const input = { profile: null, catalog: [...catalog, ...catalog], ruleBasedRecommendationInputs: all };
  expect(getEligibleChallengeIds(input)).toEqual(new Set([commute,transit,meal,waste,energy,device]));
  expect(getEligibleChallengeIds({ ...input, ruleBasedRecommendationInputs: null }).size).toBe(0);
  const restricted = { ...input, ruleBasedRecommendationInputs: {
    ...all, car_km_week: answer(0), available_minutes_day: answer(10),
    preferred_challenges: answer([commute, device, energy]),
  }, history: { activeChallengeIds: [energy], skippedChallengeIds: [meal], completedChallengeIds: [waste] } };
  expect(getEligibleChallengeIds(restricted).size).toBe(0);
  expect(getRuleBasedRecommendations(restricted)).toEqual([]);
});

test("V2 results remain unique and deterministic for reordered catalogues and limits", () => {
  const reversed = [...catalog, ...catalog].reverse();
  expect(ids(all, { catalog: reversed, limit: 50 })).toEqual([energy,meal,transit]);
  expect(ids(all, { limit: 1 })).toEqual([energy]);
  expect(ids(all, { limit: 0 })).toEqual([]);
  expect(run(all, { catalog: reversed })).toEqual(run(all));
});

test("optional provider cannot return excluded or duplicate choices", async () => {
  const input = { profile: null, catalog: [...catalog, ...catalog], history: { skippedChallengeIds: [meal] } };
  for (const choices of [[meal], [energy,energy]]) {
    let offered: string[] = [];
    const result = await getRecommendedChallenges(input, request => {
      offered = request.catalog.map(item => item.id);
      return choices.map(challengeId => ({ challengeId, score: 1, reason: "test", source: "ml" as const }));
    });
    expect(offered).toContain(energy);
    expect(offered).not.toContain(meal);
    expect(new Set(offered).size).toBe(offered.length);
    expect(result).toEqual(getRuleBasedRecommendations(input));
    expect(result.some(r => r.challengeId === meal)).toBe(false);
  }
});
