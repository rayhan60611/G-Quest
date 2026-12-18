/// <reference types="jest" />
import {
  answeredField,
  calculateQuestionnaireEstimate,
  createInitialLifestyleQuestionnaire,
  INSUFFICIENT_ESTIMATE_MESSAGE,
  isCarOccupantsVisible,
  isHouseholdSizeVisible,
  PARTIAL_COVERAGE_DISCLAIMER,
  skippedField,
  unknownField,
  updateQuestionnaireField,
  validateNumericFieldInput,
  type LifestyleQuestionnaire,
} from "../lib/lifestyleQuestionnaire";
import { toRecommenderCatalog } from "../lib/recommendations";
import { getRuleBasedRecommendations } from "../src/services/recommender";

const CATALOG = toRecommenderCatalog();

describe("GQUEST-23 Lifestyle Assessment Questionnaire", () => {
  it("User A: hides Q4 when car=0, includes 90 kWh/person electricity and excludes car substitutions", () => {
    const userA: LifestyleQuestionnaire = {
      car_km_week: answeredField(0),
      bus_km_week: answeredField(30),
      train_km_week: answeredField(60),
      car_occupants_avg: skippedField(),
      electricity_kwh_month: answeredField(180),
      household_size: answeredField(2),
      beef_meals_week: answeredField(1),
      chicken_meals_week: answeredField(3),
      vegetarian_meals_week: answeredField(10),
      clothing_items_month: answeredField(1),
      electronics_items_year: answeredField(0),
      preferred_focus: answeredField("Transport"),
      time_budget_band: answeredField("30-60 min"),
    };

    expect(isCarOccupantsVisible(userA)).toBe(false);
    expect(isHouseholdSizeVisible(userA)).toBe(true);

    const estimate = calculateQuestionnaireEstimate(userA);
    expect(estimate.hasEstimate).toBe(true);
    expect(estimate.transportKgCo2ePerWeek).toBeCloseTo(30 * 0.089 + 60 * 0.041, 2);
    expect(estimate.electricityKgCo2ePerWeek).toBeCloseTo((180 / 4.33 / 2) * 0.4, 2);
    expect(estimate.coverageDisclaimer).toBe(PARTIAL_COVERAGE_DISCLAIMER);

    const recs = getRuleBasedRecommendations({
      profile: { questionnaire: userA },
      catalog: CATALOG,
    });
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.map(r => r.challengeId)).not.toContain("public-transport-day");
    expect(recs.map(r => r.challengeId)).not.toContain("car-free-commute");
  });

  it("User B (Frequent Car): shows Q4=2, excludes unknown electricity, and targets Food within Under 30 min", () => {
    const userB: LifestyleQuestionnaire = {
      car_km_week: answeredField(150),
      bus_km_week: answeredField(0),
      train_km_week: answeredField(10),
      car_occupants_avg: answeredField(2),
      electricity_kwh_month: unknownField(),
      household_size: skippedField(),
      beef_meals_week: answeredField(4),
      chicken_meals_week: answeredField(5),
      vegetarian_meals_week: answeredField(5),
      clothing_items_month: answeredField(3),
      electronics_items_year: answeredField(1),
      preferred_focus: answeredField("Food"),
      time_budget_band: answeredField("Under 30 min"),
    };

    expect(isCarOccupantsVisible(userB)).toBe(true);
    expect(isHouseholdSizeVisible(userB)).toBe(false);

    const estimate = calculateQuestionnaireEstimate(userB);
    expect(estimate.hasEstimate).toBe(true);
    expect(estimate.electricityKgCo2ePerWeek).toBeNull();
    expect(estimate.transportKgCo2ePerWeek).toBeCloseTo((150 * 0.2) / 2 + 10 * 0.041, 2);

    const recs = getRuleBasedRecommendations({
      profile: { questionnaire: userB },
      catalog: CATALOG,
    });
    expect(recs[0].challengeId).toBe("plant-based-meal");
    // Under 30 min maps to 10 min/day max, so 15-min challenges are excluded
    expect(recs.map((r) => r.challengeId)).not.toContain("device-longevity");
  });

  it("Edge Case: rejects negative numbers and decimals on integer-only fields", () => {
    const neg = validateNumericFieldInput("car_km_week", "-5");
    expect(neg.valid).toBe(false);

    const nonNum = validateNumericFieldInput("bus_km_week", "abc");
    expect(nonNum.valid).toBe(false);

    const decHousehold = validateNumericFieldInput("household_size", "1.5");
    expect(decHousehold.valid).toBe(false);

    const decMeals = validateNumericFieldInput("beef_meals_week", "2.5");
    expect(decMeals.valid).toBe(false);

    const zeroOccupants = validateNumericFieldInput("car_occupants_avg", "0");
    expect(zeroOccupants.valid).toBe(false);
  });

  it("Edge Case: changing car_km_week from 150 to 0 hides and clears Q4 (car_occupants_avg)", () => {
    let q = createInitialLifestyleQuestionnaire();
    q = updateQuestionnaireField(q, "car_km_week", answeredField(150));
    q = updateQuestionnaireField(q, "car_occupants_avg", answeredField(2));
    expect(isCarOccupantsVisible(q)).toBe(true);
    expect(q.car_occupants_avg).toEqual({ state: "answered", value: 2 });

    q = updateQuestionnaireField(q, "car_km_week", answeredField(0));
    expect(isCarOccupantsVisible(q)).toBe(false);
    expect(q.car_occupants_avg).toEqual({ state: "skipped", value: null });
  });

  it("Edge Case: never silently assumes household_size = 1 when Q6 is unknown or skipped", () => {
    const q: LifestyleQuestionnaire = {
      ...createInitialLifestyleQuestionnaire(),
      electricity_kwh_month: answeredField(180),
      household_size: unknownField(),
    };

    const estimate = calculateQuestionnaireEstimate(q);
    expect(estimate.hasEstimate).toBe(false);
    expect(estimate.electricityKgCo2ePerWeek).toBeNull();
    expect(estimate.message).toBe(INSUFFICIENT_ESTIMATE_MESSAGE);
    expect(estimate.excludedReasons[0]).toMatch(/do not silently assume 1 person/i);
  });

  it("Edge Case: skipping all questions succeeds and shows Insufficient information message", () => {
    const allSkipped = createInitialLifestyleQuestionnaire();
    const estimate = calculateQuestionnaireEstimate(allSkipped);

    expect(estimate.hasEstimate).toBe(false);
    expect(estimate.totalKgCo2ePerWeek).toBeNull();
    expect(estimate.message).toBe("Insufficient information for a carbon estimate");

    const recs = getRuleBasedRecommendations({
      profile: { questionnaire: allSkipped },
      catalog: CATALOG,
    });
    expect(recs.length).toBeGreaterThan(0);
  });

  it("Edge Case: flags extreme outlier values with warning without clipping", () => {
    const extreme = validateNumericFieldInput("car_km_week", "5000");
    expect(extreme.valid).toBe(true);
    if (extreme.valid) {
      expect(extreme.value).toBe(5000);
      expect(extreme.outlierWarning).toBeTruthy();
    }
  });
});
