/// <reference types="jest" />
import { buildCarbonResultsViewModel } from "../lib/carbonResultsViewModel";
import { CHALLENGES } from "../lib/challenges";
import {
  applyCheckIn,
  canTransition,
  getLocalDateKey,
  planJoin,
} from "../lib/participation";
import { getPendingReward, validateRewardCatalog } from "../lib/points";
import {
  buildCarbonEstimatorInputs,
  buildRuleBasedRecommendationInputs,
} from "../lib/questionnaireAdapters";
import {
  createQuestionnaire,
  type LifestyleQuestionnaireV2,
} from "../lib/questionnaireV2";
import {
  recommendationsForToday,
  toRecommenderCatalog,
} from "../lib/recommendations";
import { weeklyCarbon } from "../lib/weeklyCarbon";
import { getRecommendedChallenges } from "../src/services/recommender";

describe("End-to-End Integration: Assessment -> Footprint -> Recommendations -> Challenge Progress -> Points", () => {
  it("completes the full user journey with representative V2 assessment data", async () => {
    const base = createQuestionnaire();
    const q: LifestyleQuestionnaireV2 = {
      ...base,
      answers: {
        ...base.answers,
        available_minutes_day: { state: "answered", value: 20 },
        car_km_week: { state: "answered", value: 60 },
        bus_km_week: { state: "answered", value: 0 },
        train_km_week: { state: "answered", value: 15 },
        electricity_kwh_month: { state: "answered", value: 180 },
        household_size: { state: "answered", value: 2 },
        beef_meals_week: { state: "answered", value: 4 },
        chicken_meals_week: { state: "answered", value: 3 },
        vegetarian_meals_week: { state: "answered", value: 7 },
        clothing_items_month: { state: "answered", value: 2 },
        electronics_items_year: { state: "answered", value: 1 },
        plant_based_capacity_week: { state: "answered", value: 2 },
        electricity_control: { state: "answered", value: "full_control" },
        public_transport_feasibility: { state: "answered", value: "yes" },
        preferred_challenges: { state: "answered", value: ["plant-based-meal"] },
      },
      carbonContext: ["regionalRail", "separateTrips", "separatePower"],
    };

    // 1. Carbon calculation (GQUEST-25) & Results View-Model (04 Carbon Insight)
    const carbonInputs = buildCarbonEstimatorInputs(q);
    const estimate = weeklyCarbon(carbonInputs, q.carbonContext);
    const resultsVm = buildCarbonResultsViewModel(estimate, q.answers);

    expect(estimate.status).toBe("complete-in-scope");
    expect(resultsVm.isInsufficient).toBe(false);
    expect(resultsVm.showCombinedTotal).toBe(true);
    expect(resultsVm.transport.available).toBe(true);
    expect(resultsVm.electricity.available).toBe(true);
    expect(resultsVm.qualitativeGuidance).toHaveLength(2);

    // 2. Eligible Recommendations (05 Smart Recommendations + ML fallback)
    const recommenderCatalog = toRecommenderCatalog(CHALLENGES);
    const recInputs = buildRuleBasedRecommendationInputs(q);
    const recs = await getRecommendedChallenges(
      {
        profile: null,
        ruleBasedRecommendationInputs: recInputs,
        catalog: recommenderCatalog,
        history: { activeChallengeIds: [], completedChallengeIds: [] },
      },
      async () => {
        throw new Error("On-device ML model unavailable");
      },
    );

    expect(recs.length).toBeGreaterThan(0);
    expect(recs[0].source).toBe("rules");
    expect(CHALLENGES.some(item => item.id === recs[0].challengeId)).toBe(true);

    // Check in against the actual daily variant selected by the app.
    expect(() => validateRewardCatalog(CHALLENGES)).not.toThrow();
    const today = getLocalDateKey(new Date("2026-12-22T10:00:00"));
    const daily = recommendationsForToday(recInputs, {}, today);
    expect(daily.length).toBeGreaterThan(0);
    const chosenChallenge = daily[0].challenge;
    expect(chosenChallenge.variantId).toBeTruthy();
    expect(recommendationsForToday(recInputs, {}, today)).toEqual(daily);
    expect(planJoin(null)).toBe("create");
    expect(canTransition("Joined", "In Progress")).toBe(true);

    let status: "In Progress" | "Completed" = "In Progress";
    let progressCount = 0;
    let totalAwarded = 0;

    for (let step = 0; step < chosenChallenge.targetCount; step++) {
      const pending = getPendingReward(chosenChallenge, progressCount);
      const outcome = applyCheckIn(
        { status, progressCount },
        chosenChallenge.targetCount,
        chosenChallenge.greenPoints,
      );
      expect(outcome.accepted).toBe(true);
      if (outcome.accepted) {
        status = outcome.status === "Completed" ? "Completed" : "In Progress";
        progressCount = outcome.progressCount;
        if (outcome.completed) {
          totalAwarded += pending;
        }
      }
    }

    expect(status).toBe("Completed");
    expect(totalAwarded).toBe(chosenChallenge.greenPoints);

    // Duplicate check-in after completion is rejected and pending reward is 0
    expect(getPendingReward(chosenChallenge, progressCount)).toBe(0);
    const duplicateOutcome = applyCheckIn(
      { status, progressCount },
      chosenChallenge.targetCount,
      chosenChallenge.greenPoints,
    );
    expect(duplicateOutcome).toEqual({
      accepted: false,
      reason: "already-completed",
    });

    // 4. Completed challenge is excluded from today's next-quest recommendations
    const nextRecs = recommendationsForToday(
      recInputs,
      {
        [chosenChallenge.id]: {
          participationId: "p-1",
          challengeId: chosenChallenge.id,
          status: "Completed",
          participationDate: today,
          progressCount,
          pointsAwarded: totalAwarded,
          startedAt: "2026-12-22T10:00:00.000Z",
          completedAt: "2026-12-22T10:05:00.000Z",
        },
      },
      today,
    );
    expect(nextRecs.map((r) => r.challenge.id)).not.toContain(chosenChallenge.id);
  });

  it("handles missing/skipped assessment data without crashing or showing 0 kg CO2e", async () => {
    const empty = createQuestionnaire();
    const estimate = weeklyCarbon(buildCarbonEstimatorInputs(empty), []);
    const resultsVm = buildCarbonResultsViewModel(estimate, empty.answers);

    expect(estimate.status).toBe("unavailable");
    expect(resultsVm.isInsufficient).toBe(true);
    expect(resultsVm.insufficientMessage).toBe(
      "Insufficient information for a carbon estimate",
    );
    expect(resultsVm.showCombinedTotal).toBe(false);

    const recs = await getRecommendedChallenges(
      {
        profile: null,
        ruleBasedRecommendationInputs: buildRuleBasedRecommendationInputs(empty),
        catalog: toRecommenderCatalog(CHALLENGES),
      },
      async () => {
        throw new Error("ML unavailable");
      },
    );
    expect(Array.isArray(recs)).toBe(true);
    expect(recs).toHaveLength(0);
  });

  it("handles partial data (e.g., electricity without household size) honestly", () => {
    const base = createQuestionnaire();
    const partial: LifestyleQuestionnaireV2 = {
      ...base,
      answers: {
        ...base.answers,
        car_km_week: { state: "answered", value: 40 },
        electricity_kwh_month: { state: "answered", value: 180 },
        household_size: { state: "unknown", value: null },
      },
      carbonContext: ["separatePower"],
    };

    const estimate = weeklyCarbon(
      buildCarbonEstimatorInputs(partial),
      partial.carbonContext,
    );
    const resultsVm = buildCarbonResultsViewModel(estimate, partial.answers);

    expect(estimate.status).toBe("partial");
    expect(resultsVm.transport.available).toBe(true);
    expect(resultsVm.electricity.available).toBe(false);
    expect(resultsVm.electricity.statusBadge).toBe(
      "Not calculated — missing data",
    );
    expect(resultsVm.showCombinedTotal).toBe(false);
  });
});
