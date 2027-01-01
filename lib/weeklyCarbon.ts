import registry from "../GQuest_EDA_UK_GHG/outputs/greenquest_emission_factors.json";
import type { CarbonEstimatorInputs } from "./questionnaireAdapters";
import type { Confirmation } from "./carbonContext";

const categories = [
  ["car_km_week", "Car", "de.car_average"],
  ["bus_km_week", "Local bus", "de.bus_local"],
  ["train_km_week", "Regional train", "de.rail_regional"],
  ["electricity_kwh_month", "Home electricity", "de.electricity_household"],
] as const;

/**
 * Single source of truth for every user-facing carbon footprint figure.
 *
 * The store computes `carbonEstimate` with this function from the saved V2
 * assessment; Insights, Completed, the carbon charts and the results view model
 * all display that one result, formatted by {@link weeklyLabel}. Factors come
 * only from the bundled German registry (greenquest_emission_factors.json).
 * Do not add a second calculation path for displayed figures.
 *
 * The older `calculateCarbonEstimate()` (lib/carbonCalculator.ts) and
 * `calculateQuestionnaireEstimate()` (lib/lifestyleQuestionnaire.ts) use
 * different prototype factors. They are deprecated, kept only for legacy
 * recommendation profiles, an unused legacy screen and their own tests, and
 * must not feed displayed figures.
 */
export function weeklyCarbon(
  inputs: CarbonEstimatorInputs | null,
  context: readonly Confirmation[] = [],
  source = registry,
) {
  const compatible = source.schema_version === "1.0.0" && source.dataset_version === "1.0.0-rc.1" &&
    source.geographical_coverage === "DE" && source.release_status === "technical_review";
  const multipleModes = inputs && categories.filter(([key]) =>
    key !== "electricity_kwh_month" && (inputs[key].value ?? 0) > 0).length > 1;

  // One fixed slot per activity. Never sum duplicate registry entries.
  const contributions = categories.map(([key, label, id]) => {
    const power = key === "electricity_kwh_month";
    const unit = power ? "kWh" : "passenger-km";
    const matches = source.records.filter(row => row.factor_id === id);
    const factor = matches.length === 1 ? matches[0] : null;
    const answer = inputs?.[key];
    const base = { key, label, id, factor, state: answer?.state ?? "untouched" };
    const exclude = (reason: string) => ({ ...base, kg: null, reason });
    if (!answer || answer.state === "untouched") return exclude("Not entered");
    if (answer.state !== "answered") return exclude(answer.state === "unknown" ? "Unknown" : "Skipped");
    const amount = answer.value;
    if (!Number.isFinite(amount) || amount < 0) return exclude("Invalid quantity");
    if (!compatible || !factor || factor.country_code !== "DE" ||
        factor.verification_status !== "verified_external" || factor.applicability_status !== "core_candidate" ||
        factor.input_unit !== unit || factor.factor_unit !== "kg CO2e/" + unit ||
        factor.factor_value === null || !Number.isFinite(factor.factor_value) || factor.factor_value <= 0)
      return exclude("Incompatible emission factor");

    let weekly = amount;
    if (amount > 0 && power) {
      const people = inputs?.household_size.value;
      if (!people || !Number.isSafeInteger(people) || people < 1) return exclude("Household size needed");
      if (!context.includes("separatePower")) return exclude("Vehicle charging may overlap");
      weekly = amount * 12 / 52 / people;
    } else if (amount > 0) {
      if (key === "bus_km_week" && !context.includes("localBus")) return exclude("Local bus service unconfirmed");
      if (key === "train_km_week" && !context.includes("regionalRail")) return exclude("Regional service unconfirmed");
      if (multipleModes && !context.includes("separateTrips")) return exclude("Journey distances may overlap");
    }
    const kg = weekly * factor.factor_value;
    if (!Number.isFinite(kg) || (amount > 0 && kg === 0)) return exclude("Outside calculation range");
    return { ...base, kg, reason: null };
  });
  const included = contributions.filter(c => c.kg !== null);
  const excluded = contributions.filter(c => c.kg === null);
  const total = included.reduce((sum, c) => sum + c.kg, 0);
  const status = !included.length ? "unavailable" : excluded.length ? "partial" : "complete-in-scope";
  return {
    registryVersion: source.dataset_version, status, contributions, included, excluded,
    coverage: included.length / categories.length,
    total: included.length ? total : null,
  } as const;
}

export type WeeklyCarbon = ReturnType<typeof weeklyCarbon>;

export function weeklyLabel({ total }: Pick<WeeklyCarbon, "total">) {
  if (total === null) return "Insufficient information for a carbon estimate.";
  return (total > 0 && total < 0.005 ? "<0.01" : total.toFixed(2)) + " kg CO₂e / week";
}
