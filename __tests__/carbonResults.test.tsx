/// <reference types="jest" />
import { buildCarbonResultsViewModel } from "../lib/carbonResultsViewModel";
import { buildCarbonEstimatorInputs } from "../lib/questionnaireAdapters";
import {
  createQuestionnaire,
  type LifestyleQuestionnaireV2,
} from "../lib/questionnaireV2";
import { weeklyCarbon } from "../lib/weeklyCarbon";

function answeredNum(value: number) {
  return { state: "answered" as const, value };
}

function unknownVal() {
  return { state: "unknown" as const, value: null };
}

function skippedVal() {
  return { state: "skipped" as const, value: null };
}

describe("04 Carbon Insight (Carbon Footprint Results Screen)", () => {
  it("1. Both Available (User A — Public Transport): shows Transport, Electricity, Combined Total, and qualitative Food/Purchases", () => {
    const base = createQuestionnaire();
    const q: LifestyleQuestionnaireV2 = {
      ...base,
      answers: {
        ...base.answers,
        car_km_week: answeredNum(0),
        bus_km_week: answeredNum(30),
        train_km_week: answeredNum(60),
        electricity_kwh_month: answeredNum(180),
        household_size: answeredNum(2),
        beef_meals_week: answeredNum(1),
        chicken_meals_week: answeredNum(3),
        vegetarian_meals_week: answeredNum(10),
        clothing_items_month: answeredNum(1),
        electronics_items_year: answeredNum(0),
      },
      carbonContext: ["localBus", "regionalRail", "separateTrips", "separatePower"],
    };

    const estimate = weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext);
    const vm = buildCarbonResultsViewModel(estimate, q.answers);

    expect(vm.bannerTitle).toBe("Partial Estimated Footprint");
    expect(vm.isInsufficient).toBe(false);
    expect(vm.showCombinedTotal).toBe(true);
    expect(vm.transport.available).toBe(true);
    expect(vm.electricity.available).toBe(true);
    expect(vm.transport.formattedValue).toMatch(/kg CO₂e \/ month$/);
    expect(vm.electricity.formattedValue).toMatch(/kg CO₂e \/ month$/);
    expect(vm.combinedTotalLabel).toMatch(/kg CO₂e \/ month$/);

    expect(vm.qualitativeGuidance).toHaveLength(2);
    for (const item of vm.qualitativeGuidance) {
      expect(item.summary).not.toMatch(/kg\s*CO[₂2]e/i);
      expect(item.guidance).not.toMatch(/kg\s*CO[₂2]e/i);
    }
  });

  it("2. One Category Missing (User B — Frequent Car, Unknown Electricity): shows Transport, labels Electricity missing, hides Combined Total", () => {
    const base = createQuestionnaire();
    const q: LifestyleQuestionnaireV2 = {
      ...base,
      answers: {
        ...base.answers,
        car_km_week: answeredNum(150),
        bus_km_week: answeredNum(0),
        train_km_week: answeredNum(10),
        electricity_kwh_month: unknownVal(),
        household_size: skippedVal(),
        beef_meals_week: answeredNum(4),
        chicken_meals_week: answeredNum(5),
        vegetarian_meals_week: answeredNum(5),
        clothing_items_month: answeredNum(3),
        electronics_items_year: answeredNum(1),
      },
      carbonContext: ["regionalRail", "separateTrips"],
    };

    const estimate = weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext);
    const vm = buildCarbonResultsViewModel(estimate, q.answers);

    expect(vm.isInsufficient).toBe(false);
    expect(vm.transport.available).toBe(true);
    expect(vm.electricity.available).toBe(false);
    expect(vm.electricity.statusBadge).toBe("Not calculated — missing data");
    expect(vm.electricity.formattedValue).not.toMatch(/^0(\.00)?\s*kg/i);
    expect(vm.showCombinedTotal).toBe(false);
    expect(vm.combinedTotalLabel).toBeNull();
    expect(vm.transport.kgPerMonth).toBeCloseTo(estimate.total! * 52 / 12);
    expect(vm.annualizedLabel).toBeNull();
    expect(vm.comparisonBars.find(bar => bar.id === "electricity")?.kgPerMonth).toBeNull();
    expect(vm.partialCoverageNote).toMatch(/only Transport is included/i);
  });

  it("3. All Missing / Skipped: displays Insufficient information message instead of 0 kg CO2e", () => {
    const base = createQuestionnaire();
    const q: LifestyleQuestionnaireV2 = {
      ...base,
      answers: {
        ...base.answers,
        car_km_week: skippedVal(),
        bus_km_week: skippedVal(),
        train_km_week: skippedVal(),
        electricity_kwh_month: unknownVal(),
        household_size: skippedVal(),
      },
    };

    const estimate = weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext);
    const vm = buildCarbonResultsViewModel(estimate, q.answers);

    expect(vm.isInsufficient).toBe(true);
    expect(vm.insufficientMessage).toBe(
      "Insufficient information for a carbon estimate",
    );
    expect(vm.showCombinedTotal).toBe(false);
    expect(vm.transport.available).toBe(false);
    expect(vm.electricity.available).toBe(false);
    expect(vm.transport.formattedValue).toBe("Skipped");
    expect(vm.electricity.formattedValue).toBe("Not calculated — missing data");
  });

  it("4. Source Notes & Period Consistency: includes UBA registry metadata and consistent kg CO2e / month units", () => {
    const base = createQuestionnaire();
    const q: LifestyleQuestionnaireV2 = {
      ...base,
      answers: {
        ...base.answers,
        car_km_week: answeredNum(40),
        electricity_kwh_month: answeredNum(120),
        household_size: answeredNum(2),
      },
      carbonContext: ["separatePower"],
    };

    const estimate = weeklyCarbon(buildCarbonEstimatorInputs(q), q.carbonContext);
    const vm = buildCarbonResultsViewModel(estimate, q.answers);

    expect(vm.methodology.title).toBe("Methodology & Sources");
    expect(vm.methodology.geography).toBe("Germany (DE)");
    expect(vm.methodology.registryVersion).toBe("1.0.0-rc.1");
    expect(vm.methodology.factorsNote).toMatch(/Umweltbundesamt/i);
    expect(vm.methodology.disclaimer).toMatch(/Indicative partial estimate/i);

    for (const bar of vm.comparisonBars) {
      expect(bar.formattedValue).toMatch(/kg CO₂e \/ month$/);
    }
  });
});
