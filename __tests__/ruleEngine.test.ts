/// <reference types="jest" />
import { toRecommenderCatalog } from "../lib/recommendations";
import {
  getEligibleChallengeIds,
  getRecommendedChallenges,
  getRuleBasedRecommendations,
  type UserAssessmentProfile,
} from "../src/services/recommender";

const CATALOG = toRecommenderCatalog();

const PROFILES: Record<string, UserAssessmentProfile> = {
  S01: {
    respondentId: "S01",
    commuteMode: "car",
    commuteDistanceKm: 4,
    hasBicycle: true,
    housingType: "apartment",
    heatingHabit: "high",
    dietType: "omnivore_frequent_meat",
    singleUsePlasticFreq: "often",
    preferredDifficulty: "easy",
    feasibleTimePerDayMins: 15,
    estimatedWeeklyCo2eKg: {
      transport: 14.5,
      energy: 18.0,
      diet: 24.0,
      waste: 4.5,
    },
    topFootprintCategory: "diet",
  },
  S02: {
    respondentId: "S02",
    commuteMode: "car",
    commuteDistanceKm: 28,
    hasBicycle: false,
    housingType: "house",
    heatingHabit: "moderate",
    dietType: "omnivore_moderate_meat",
    singleUsePlasticFreq: "sometimes",
    preferredDifficulty: "medium",
    feasibleTimePerDayMins: 20,
    estimatedWeeklyCo2eKg: {
      transport: 47.6,
      energy: 22.0,
      diet: 18.5,
      waste: 3.0,
    },
    topFootprintCategory: "transport",
  },
  S03: {
    respondentId: "S03",
    commuteMode: "public_transit",
    commuteDistanceKm: 10,
    hasBicycle: false,
    housingType: "apartment",
    heatingHabit: "high",
    dietType: "omnivore_frequent_meat",
    singleUsePlasticFreq: "often",
    preferredDifficulty: "easy",
    feasibleTimePerDayMins: 10,
    estimatedWeeklyCo2eKg: {
      transport: 6.5,
      energy: 25.0,
      diet: 23.0,
      waste: 4.5,
    },
    topFootprintCategory: "energy",
  },
  S09: {
    respondentId: "S09",
    commuteMode: "bicycle",
    commuteDistanceKm: 6,
    hasBicycle: true,
    housingType: "shared_flat",
    heatingHabit: "moderate",
    dietType: "vegetarian",
    singleUsePlasticFreq: "always",
    preferredDifficulty: "easy",
    feasibleTimePerDayMins: 10,
    estimatedWeeklyCo2eKg: {
      transport: 0.0,
      energy: 14.0,
      diet: 11.0,
      waste: 6.5,
    },
    topFootprintCategory: "waste",
  },
  S10: {
    respondentId: "S10",
    commuteMode: null,
    commuteDistanceKm: null,
    hasBicycle: null,
    housingType: null,
    heatingHabit: null,
    dietType: null,
    singleUsePlasticFreq: null,
    preferredDifficulty: "easy",
    feasibleTimePerDayMins: null,
    estimatedWeeklyCo2eKg: null,
    topFootprintCategory: null,
  },
};

describe("ruleEngine (getRuleBasedRecommendations)", () => {
  it("S01 (Short-Trip Car Commuter): prioritizes diet hotspot and excludes house-only challenges", () => {
    const results = getRuleBasedRecommendations({
      profile: PROFILES.S01,
      catalog: CATALOG,
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].challengeId).toBe("plant-based-meal");
    expect(results[0].source).toBe("rules");
    expect(results[0].reason).toMatch(/Diet is your largest estimated footprint/i);
    expect(results.some((r) => r.challengeId === "garden-composting")).toBe(false);
    const eligible = getEligibleChallengeIds({ profile: PROFILES.S01, catalog: CATALOG });
    expect(eligible.has("car-free-commute")).toBe(true);
    expect(eligible.has("garden-composting")).toBe(false);
    expect(results).toHaveLength(3);
    expect(results.every(r => eligible.has(r.challengeId))).toBe(true);
  });

  it("S02 (Long-Distance Car Commuter without Bike): excludes bicycle challenges and prioritizes transport", () => {
    const results = getRuleBasedRecommendations({
      profile: PROFILES.S02,
      catalog: CATALOG,
    });

    expect(results.some((r) => r.challengeId === "car-free-commute")).toBe(false);
    expect(results[0].challengeId).toBe("public-transport-day");
    expect(results[0].reason).toMatch(/Transport is your largest estimated footprint/i);
  });

  it("S03 (High-Energy Apartment Student): prioritizes energy, excludes house/bike/over-time challenges", () => {
    const results = getRuleBasedRecommendations({
      profile: PROFILES.S03,
      catalog: CATALOG,
    });

    const ids = results.map((r) => r.challengeId);
    expect(ids[0]).toBe("thermostat-trim");
    expect(ids).not.toContain("car-free-commute");
    expect(ids).not.toContain("garden-composting");
    expect(ids).not.toContain("device-longevity");
    expect(results[0].reason).toMatch(/Home energy is your largest estimated footprint/i);
  });

  it("S09 (Waste Hotspot in Shared Flat): prioritizes reusable kit and excludes garden composting", () => {
    const results = getRuleBasedRecommendations({
      profile: PROFILES.S09,
      catalog: CATALOG,
    });

    expect(results[0].challengeId).toBe("reusable-kit");
    expect(results.map((r) => r.challengeId)).not.toContain("garden-composting");
  });

  it("S10 (Cold-Start User with Missing Inputs): returns deterministic starter recommendations without crashing", () => {
    const results = getRuleBasedRecommendations({
      profile: PROFILES.S10,
      catalog: CATALOG,
    });

    expect(results.length).toBeGreaterThan(0);
    for (const item of results) {
      expect(item.source).toBe("rules");
      expect(item.reason.length).toBeGreaterThan(0);
      expect(item.reason).not.toMatch(/measured CO2 savings|verified savings/i);
    }
  });

  it("excludes active and completed challenges", () => {
    const results = getRuleBasedRecommendations({
      profile: PROFILES.S01,
      catalog: CATALOG,
      history: {
        activeChallengeIds: ["plant-based-meal"],
        completedChallengeIds: ["thermostat-trim", "reusable-kit"],
      },
    });

    const ids = results.map((r) => r.challengeId);
    expect(ids).not.toContain("plant-based-meal");
    expect(ids).not.toContain("thermostat-trim");
    expect(ids).not.toContain("reusable-kit");
  });

  it("returns no starters when even the shortest challenge exceeds the time budget", () => {
    const results = getRuleBasedRecommendations({
      profile: {
        ...PROFILES.S03,
        feasibleTimePerDayMins: 1,
      },
      catalog: CATALOG,
    });

    expect(results).toEqual([]);
  });
});

describe("getRecommendedChallenges (ML + rules fallback wrapper)", () => {
  it("falls back to ruleEngine when ML predictor throws an error", async () => {
    const results = await getRecommendedChallenges(
      { profile: PROFILES.S02, catalog: CATALOG },
      async () => {
        throw new Error("TFLite model failed to load");
      },
    );

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].challengeId).toBe("public-transport-day");
    expect(results[0].source).toBe("rules");
  });

  it("falls back to ruleEngine when ML predictor returns empty array", async () => {
    const results = await getRecommendedChallenges(
      { profile: PROFILES.S01, catalog: CATALOG },
      async () => [],
    );

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].challengeId).toBe("plant-based-meal");
    expect(results[0].source).toBe("rules");
  });

  it("uses ML output when ML predictor succeeds with valid recommendations", async () => {
    const results = await getRecommendedChallenges(
      { profile: PROFILES.S01, catalog: CATALOG, limit: 2 },
      async () => [
        {
          challengeId: "energy-saver",
          reason: "ML model prioritized quick energy wins.",
          score: 9.5,
          estimatedWeeklyCo2eReductionKg: 2.4,
          source: "ml",
        },
      ],
    );

    expect(results).toHaveLength(1);
    expect(results[0].challengeId).toBe("energy-saver");
    expect(results[0].source).toBe("ml");
  });
});
