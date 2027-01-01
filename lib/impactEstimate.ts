// GQUEST-57: historical carbon estimates.
//
// Data model: GQUEST-48 ImpactEstimate / ImpactEstimateItem (snake_case tables
// impact_estimate / impact_estimate_item), with the smallest extensions needed to
// make a stored result explainable after the emission-factor registry changes:
//   impact_estimate: + result_status, coverage, registry_version, calculation_context;
//                    total_value may be NULL when no category could be calculated.
//   impact_estimate_item: + answer_state, factor_id, factor_reference_year,
//                    factor_snapshot, item_status, exclusion_reason; quantity,
//                    coefficient and calculated_value may be NULL for excluded items.
// profile_id references app_profile(id) because this app has a single local profile.
// Rows are append-only once finalised: a recalculation inserts a new estimate.
import registry from "../GQuest_EDA_UK_GHG/outputs/greenquest_emission_factors.json";
import type { LifestyleQuestionnaireV2 } from "./questionnaireV2";
import { buildCarbonEstimatorInputs } from "./questionnaireAdapters";
import { monthlyKg, weeklyCarbon } from "./weeklyCarbon";

export const CALCULATION_VERSION = "gquest24-monthly-1";
export const ESTIMATE_TYPE = "carbon_footprint";
export const ESTIMATE_UNIT = "kg CO2e/month";

export const ACTIVITY_TYPES = [
  "car_km_week", "bus_km_week", "train_km_week", "electricity_kwh_month",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
const INPUT_UNITS: Record<ActivityType, string> = {
  car_km_week: "km/week", bus_km_week: "km/week", train_km_week: "km/week",
  electricity_kwh_month: "kWh/month",
};

export type EstimateItemRecord = {
  activityType: ActivityType;
  quantity: number | null;
  inputUnit: string;
  answerState: "answered" | "unknown" | "skipped" | "untouched";
  coefficient: number | null;
  coefficientUnit: string | null;
  factorId: string | null;
  factorReferenceYear: number | null;
  factorSnapshot: string | null;
  calculatedValue: number | null;
  itemStatus: "included" | "excluded";
  exclusionReason: string | null;
};

export type EstimateRecord = {
  totalValue: number | null;
  resultStatus: "complete-in-scope" | "partial" | "unavailable";
  coverage: number;
  registryVersion: string;
  calculationVersion: string;
  calculatedAt: string;
  context: string;
  items: EstimateItemRecord[];
};

export type StoredEstimate = Omit<EstimateRecord, "context"> & {
  estimateId: string;
  estimateType: string;
  unit: string;
  context: unknown;
};

type Registry = typeof registry;
type Db = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<{ changes: number }>;
  getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]>;
};

/** Pure: derive the historical record from a confirmed questionnaire. */
export function buildEstimateRecord(
  questionnaire: LifestyleQuestionnaireV2,
  calculatedAt: string,
  source: Registry = registry,
): EstimateRecord {
  const inputs = buildCarbonEstimatorInputs(questionnaire);
  const confirmations = questionnaire.carbonContext ?? [];
  const estimate = weeklyCarbon(inputs, confirmations, source);
  const items = estimate.contributions.map((row): EstimateItemRecord => {
    const key = row.key as ActivityType;
    const quantity = inputs[key].value;
    return {
      activityType: key,
      quantity: typeof quantity === "number" && Number.isFinite(quantity) ? quantity : null,
      inputUnit: INPUT_UNITS[key],
      answerState: row.state as EstimateItemRecord["answerState"],
      coefficient: row.factor?.factor_value ?? null,
      coefficientUnit: row.factor?.factor_unit ?? null,
      factorId: row.factor ? row.id : null,
      factorReferenceYear: row.factor?.reference_year ?? null,
      factorSnapshot: row.factor ? JSON.stringify(row.factor) : null,
      calculatedValue: row.kg === null ? null : monthlyKg(row.kg),
      itemStatus: row.kg === null ? "excluded" : "included",
      exclusionReason: row.kg === null ? row.reason : null,
    };
  });
  // Calculation context needed to reproduce the result, apart from per-item inputs.
  const context = JSON.stringify({
    contextVersion: 1,
    method: "weeklyCarbon engine (kg CO2e/week) converted to kg CO2e/month",
    periodConversion: "52/12",
    householdSize: { state: inputs.household_size.state, value: inputs.household_size.value },
    confirmations,
    registry: {
      schemaVersion: source.schema_version,
      datasetVersion: source.dataset_version,
      geography: source.geographical_coverage,
      releaseStatus: source.release_status,
    },
    factorsApprovedForProduction: false,
  });
  return {
    totalValue: estimate.total === null ? null : monthlyKg(estimate.total),
    resultStatus: estimate.status,
    coverage: estimate.coverage,
    registryVersion: source.dataset_version,
    calculationVersion: CALCULATION_VERSION,
    calculatedAt,
    context,
    items,
  };
}

/**
 * Schema 10. Finalisation is enforced by the database: a finalised estimate needs
 * exactly one item per activity, matching its total, coverage and result status,
 * and is immutable afterwards (its items cannot be added, changed or removed).
 * Deleting the estimate (or its profile) cascades; the delete guard only blocks
 * removing an item while its finalised parent still exists.
 */
export const impactEstimateSchema = `
  CREATE TABLE IF NOT EXISTS impact_estimate (
    estimate_id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    profile_id INTEGER NOT NULL REFERENCES app_profile(id) ON DELETE CASCADE,
    estimate_type TEXT NOT NULL CHECK(estimate_type = 'carbon_footprint'),
    total_value REAL CHECK(total_value IS NULL OR total_value >= 0),
    unit TEXT NOT NULL CHECK(unit = 'kg CO2e/month'),
    calculation_version TEXT NOT NULL CHECK(length(calculation_version) > 0),
    calculated_at TEXT NOT NULL CHECK(length(calculated_at) > 0),
    estimate_status TEXT NOT NULL CHECK(estimate_status IN ('calculating','final')),
    result_status TEXT NOT NULL CHECK(result_status IN ('complete-in-scope','partial','unavailable')),
    coverage REAL NOT NULL CHECK(coverage >= 0 AND coverage <= 1),
    registry_version TEXT NOT NULL CHECK(length(registry_version) > 0),
    calculation_context TEXT NOT NULL CHECK(json_valid(calculation_context)),
    CHECK((result_status = 'unavailable') = (total_value IS NULL))
  );
  CREATE INDEX IF NOT EXISTS impact_estimate_history ON impact_estimate(profile_id, calculated_at);

  CREATE TABLE IF NOT EXISTS impact_estimate_item (
    item_id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    estimate_id TEXT NOT NULL REFERENCES impact_estimate(estimate_id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL CHECK(activity_type IN
      ('car_km_week','bus_km_week','train_km_week','electricity_kwh_month')),
    quantity REAL CHECK(quantity IS NULL OR quantity >= 0),
    input_unit TEXT NOT NULL CHECK(length(input_unit) > 0),
    answer_state TEXT NOT NULL CHECK(answer_state IN ('answered','unknown','skipped','untouched')),
    coefficient REAL CHECK(coefficient IS NULL OR coefficient > 0),
    coefficient_unit TEXT,
    factor_id TEXT,
    factor_reference_year INTEGER,
    factor_snapshot TEXT CHECK(factor_snapshot IS NULL OR json_valid(factor_snapshot)),
    calculated_value REAL CHECK(calculated_value IS NULL OR calculated_value >= 0),
    item_status TEXT NOT NULL CHECK(item_status IN ('included','excluded')),
    exclusion_reason TEXT,
    UNIQUE(estimate_id, activity_type),
    CHECK(item_status <> 'included' OR
      (calculated_value IS NOT NULL AND quantity IS NOT NULL AND coefficient IS NOT NULL
       AND factor_id IS NOT NULL AND answer_state = 'answered')),
    CHECK(item_status <> 'excluded' OR (calculated_value IS NULL AND exclusion_reason IS NOT NULL))
  );

  CREATE TRIGGER IF NOT EXISTS impact_estimate_no_final_insert BEFORE INSERT ON impact_estimate
  WHEN NEW.estimate_status = 'final'
  BEGIN SELECT RAISE(ABORT, 'An estimate must be created as calculating, then finalised after its items exist.'); END;

  CREATE TRIGGER IF NOT EXISTS impact_estimate_finalise BEFORE UPDATE ON impact_estimate
  WHEN OLD.estimate_status = 'calculating' AND NEW.estimate_status = 'final'
  BEGIN
    SELECT RAISE(ABORT, 'A finalised estimate needs one calculation item for every activity.')
    WHERE (SELECT COUNT(*) FROM impact_estimate_item WHERE estimate_id = NEW.estimate_id) <> 4;
    SELECT RAISE(ABORT, 'Estimate total, coverage or result status does not match its items.')
    WHERE NEW.coverage <> (SELECT COUNT(*) FROM impact_estimate_item
        WHERE estimate_id = NEW.estimate_id AND item_status = 'included') / 4.0
      OR NEW.result_status <> CASE
        WHEN (SELECT COUNT(*) FROM impact_estimate_item WHERE estimate_id = NEW.estimate_id AND item_status = 'included') = 0 THEN 'unavailable'
        WHEN (SELECT COUNT(*) FROM impact_estimate_item WHERE estimate_id = NEW.estimate_id AND item_status = 'included') = 4 THEN 'complete-in-scope'
        ELSE 'partial' END
      OR (NEW.total_value IS NOT NULL AND ABS(NEW.total_value - (SELECT SUM(calculated_value)
        FROM impact_estimate_item WHERE estimate_id = NEW.estimate_id AND item_status = 'included')) > 1e-9);
  END;

  CREATE TRIGGER IF NOT EXISTS impact_estimate_final_is_immutable BEFORE UPDATE ON impact_estimate
  WHEN OLD.estimate_status = 'final'
  BEGIN SELECT RAISE(ABORT, 'A finalised estimate cannot be changed. Create a new estimate instead.'); END;

  CREATE TRIGGER IF NOT EXISTS impact_estimate_item_no_insert_when_final BEFORE INSERT ON impact_estimate_item
  WHEN EXISTS (SELECT 1 FROM impact_estimate WHERE estimate_id = NEW.estimate_id AND estimate_status = 'final')
  BEGIN SELECT RAISE(ABORT, 'Items of a finalised estimate cannot be added.'); END;

  CREATE TRIGGER IF NOT EXISTS impact_estimate_item_no_update_when_final BEFORE UPDATE ON impact_estimate_item
  WHEN EXISTS (SELECT 1 FROM impact_estimate WHERE estimate_id IN (OLD.estimate_id, NEW.estimate_id) AND estimate_status = 'final')
  BEGIN SELECT RAISE(ABORT, 'Items of a finalised estimate cannot be changed.'); END;

  CREATE TRIGGER IF NOT EXISTS impact_estimate_item_no_delete_when_final BEFORE DELETE ON impact_estimate_item
  WHEN EXISTS (SELECT 1 FROM impact_estimate WHERE estimate_id = OLD.estimate_id AND estimate_status = 'final')
  BEGIN SELECT RAISE(ABORT, 'Items of a finalised estimate cannot be removed.'); END;
`;

/**
 * Append a finalised estimate. Returns its id, or null when the newest stored
 * estimate was produced from identical inputs, confirmations, registry and
 * method (so saving an unchanged assessment adds no duplicate history).
 * Must run inside the caller's transaction.
 */
export async function insertEstimate(db: Db, record: EstimateRecord): Promise<string | null> {
  const [latest] = await readEstimates(db, 1);
  if (latest && JSON.stringify(latest.context) === JSON.stringify(JSON.parse(record.context)) &&
      latest.registryVersion === record.registryVersion &&
      latest.calculationVersion === record.calculationVersion &&
      JSON.stringify(latest.items.map(i => [i.activityType, i.answerState, i.quantity,
        i.factorId, i.coefficient, i.factorReferenceYear])) ===
      JSON.stringify(record.items.map(i => [i.activityType, i.answerState, i.quantity,
        i.factorId, i.coefficient, i.factorReferenceYear]))) return null;

  const id = (await db.getFirstAsync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id"))!.id;
  await db.runAsync(
    `INSERT INTO impact_estimate (estimate_id, profile_id, estimate_type, total_value, unit,
       calculation_version, calculated_at, estimate_status, result_status, coverage,
       registry_version, calculation_context)
     VALUES (?, 1, ?, ?, ?, ?, ?, 'calculating', ?, ?, ?, ?)`,
    id, ESTIMATE_TYPE, record.totalValue, ESTIMATE_UNIT, record.calculationVersion,
    record.calculatedAt, record.resultStatus, record.coverage, record.registryVersion, record.context);
  for (const item of record.items) {
    await db.runAsync(
      `INSERT INTO impact_estimate_item (estimate_id, activity_type, quantity, input_unit, answer_state,
         coefficient, coefficient_unit, factor_id, factor_reference_year, factor_snapshot,
         calculated_value, item_status, exclusion_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, item.activityType, item.quantity, item.inputUnit, item.answerState, item.coefficient,
      item.coefficientUnit, item.factorId, item.factorReferenceYear, item.factorSnapshot,
      item.calculatedValue, item.itemStatus, item.exclusionReason);
  }
  const done = await db.runAsync(
    "UPDATE impact_estimate SET estimate_status = 'final' WHERE estimate_id = ?", id);
  if (done.changes !== 1) throw new Error("Estimate was not finalised.");
  return id;
}

type EstimateRow = {
  estimate_id: string; estimate_type: string; total_value: number | null; unit: string;
  calculation_version: string; calculated_at: string; result_status: StoredEstimate["resultStatus"];
  coverage: number; registry_version: string; calculation_context: string;
};
type ItemRow = {
  estimate_id: string; activity_type: ActivityType; quantity: number | null; input_unit: string;
  answer_state: EstimateItemRecord["answerState"]; coefficient: number | null;
  coefficient_unit: string | null; factor_id: string | null; factor_reference_year: number | null;
  factor_snapshot: string | null; calculated_value: number | null;
  item_status: EstimateItemRecord["itemStatus"]; exclusion_reason: string | null;
};

/** Finalised estimates, newest first, each with its items in activity order. */
export async function readEstimates(db: Db, limit = -1): Promise<StoredEstimate[]> {
  const rows = await db.getAllAsync<EstimateRow>(
    `SELECT estimate_id, estimate_type, total_value, unit, calculation_version, calculated_at,
            result_status, coverage, registry_version, calculation_context
       FROM impact_estimate WHERE estimate_status = 'final'
      ORDER BY calculated_at DESC, rowid DESC LIMIT ?`, limit);
  const items = await db.getAllAsync<ItemRow>(
    `SELECT i.* FROM impact_estimate_item i JOIN impact_estimate e USING (estimate_id)
      WHERE e.estimate_status = 'final' ORDER BY i.rowid`);
  return rows.map(row => ({
    estimateId: row.estimate_id, estimateType: row.estimate_type, unit: row.unit,
    totalValue: row.total_value, resultStatus: row.result_status, coverage: row.coverage,
    registryVersion: row.registry_version, calculationVersion: row.calculation_version,
    calculatedAt: row.calculated_at, context: JSON.parse(row.calculation_context),
    items: items.filter(item => item.estimate_id === row.estimate_id).map(item => ({
      activityType: item.activity_type, quantity: item.quantity, inputUnit: item.input_unit,
      answerState: item.answer_state, coefficient: item.coefficient,
      coefficientUnit: item.coefficient_unit, factorId: item.factor_id,
      factorReferenceYear: item.factor_reference_year, factorSnapshot: item.factor_snapshot,
      calculatedValue: item.calculated_value, itemStatus: item.item_status,
      exclusionReason: item.exclusion_reason,
    })),
  }));
}
