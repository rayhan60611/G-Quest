import type { LifestyleQuestionnaireV2 } from "./questionnaireV2";
import { monthlyKg, monthlyLabel, type WeeklyCarbon } from "./weeklyCarbon";

export type CategoryResultSummary = {
  id: "transport" | "electricity";
  label: string;
  available: boolean;
  kgPerMonth: number | null;
  formattedValue: string;
  statusBadge: "Included" | "Partial" | "Skipped" | "Not calculated — missing data";
  detailText: string;
};

export type ComparisonBarItem = {
  id: "transport" | "electricity";
  label: string;
  available: boolean;
  kgPerMonth: number | null;
  formattedValue: string;
  sharePct: number;
  color: string;
};

export type QualitativeHabitItem = {
  id: "food" | "purchases";
  title: string;
  summary: string;
  guidance: string;
};

export type CarbonResultsViewModel = {
  bannerTitle: string;
  isInsufficient: boolean;
  insufficientMessage: string;
  showCombinedTotal: boolean;
  combinedTotalLabel: string | null;
  annualizedLabel: string | null;
  partialCoverageNote: string;
  transport: CategoryResultSummary;
  electricity: CategoryResultSummary;
  comparisonBars: ComparisonBarItem[];
  methodology: {
    title: string;
    registryVersion: string;
    geography: string;
    factorsNote: string;
    disclaimer: string;
  };
  qualitativeGuidance: QualitativeHabitItem[];
};

const TRANSPORT_KEYS = new Set(["car_km_week", "bus_km_week", "train_km_week"]);

// Estimate values are weekly; the view model reports kg CO₂e per average month (GQUEST-24, 52/12).
function formatMonthlyKg(weeklyKg: number): string {
  return monthlyLabel({ total: weeklyKg });
}

function deriveTransportSummary(estimate: WeeklyCarbon): CategoryResultSummary {
  const rows = estimate.contributions.filter((c) => TRANSPORT_KEYS.has(c.key));
  const included = rows.filter((c) => c.kg !== null);

  if (included.length > 0) {
    const sum = included.reduce((acc, row) => acc + (row.kg ?? 0), 0);
    const excludedCount = rows.length - included.length;
    const includedNames = included.map((r) => r.label).join(", ");
    return {
      id: "transport",
      label: "Transport",
      available: true,
      kgPerMonth: monthlyKg(sum),
      formattedValue: formatMonthlyKg(sum),
      statusBadge: excludedCount > 0 ? "Partial" : "Included",
      detailText:
        excludedCount > 0
          ? `Includes ${includedNames}. Other transport modes are excluded (not zeroed).`
          : `Includes ${includedNames}.`,
    };
  }

  const allSkipped = rows.length > 0 && rows.every((r) => r.state === "skipped");
  const reasons = Array.from(
    new Set(rows.map((r) => r.reason).filter((r): r is string => Boolean(r))),
  );
  return {
    id: "transport",
    label: "Transport",
    available: false,
    kgPerMonth: null,
    formattedValue: allSkipped ? "Skipped" : "Not calculated — missing data",
    statusBadge: allSkipped ? "Skipped" : "Not calculated — missing data",
    detailText:
      reasons.length > 0
        ? `Excluded (${reasons.join("; ")}). Not counted as 0 kg CO₂e.`
        : "No calculable transport inputs provided.",
  };
}

function deriveElectricitySummary(estimate: WeeklyCarbon): CategoryResultSummary {
  const row = estimate.contributions.find(
    (c) => c.key === "electricity_kwh_month",
  );

  if (row && row.kg !== null) {
    return {
      id: "electricity",
      label: "Household Electricity",
      available: true,
      kgPerMonth: monthlyKg(row.kg),
      formattedValue: formatMonthlyKg(row.kg),
      statusBadge: "Included",
      detailText: "Per-person share of your monthly household kWh.",
    };
  }

  const isSkipped = row?.state === "skipped";
  return {
    id: "electricity",
    label: "Household Electricity",
    available: false,
    kgPerMonth: null,
    formattedValue: isSkipped ? "Skipped" : "Not calculated — missing data",
    statusBadge: isSkipped ? "Skipped" : "Not calculated — missing data",
    detailText: row?.reason
      ? `Excluded (${row.reason}). Not counted as 0 kg CO₂e.`
      : "No calculable electricity inputs provided.",
  };
}

function buildQualitativeGuidance(
  answers?: LifestyleQuestionnaireV2["answers"] | null,
): QualitativeHabitItem[] {
  const beef =
    answers?.beef_meals_week?.state === "answered"
      ? answers.beef_meals_week.value
      : null;
  const chicken =
    answers?.chicken_meals_week?.state === "answered"
      ? answers.chicken_meals_week.value
      : null;
  const veg =
    answers?.vegetarian_meals_week?.state === "answered"
      ? answers.vegetarian_meals_week.value
      : null;

  let foodSummary = "No weekly meal counts entered yet.";
  let foodGuidance =
    "Trying even one plant-forward meal or preventing edible food waste is a practical, low-barrier habit.";

  if (beef !== null || chicken !== null || veg !== null) {
    const parts: string[] = [];
    if (beef !== null) parts.push(`${beef} beef`);
    if (chicken !== null) parts.push(`${chicken} chicken`);
    if (veg !== null) parts.push(`${veg} vegetarian`);
    foodSummary = `Weekly meals reported: ${parts.join(", ")}.`;

    if (beef !== null && beef >= 3) {
      foodGuidance =
        "Swapping 1–2 beef meals per week for plant-forward dishes can meaningfully lower food-related impact.";
    } else if (veg !== null && veg >= 7) {
      foodGuidance =
        "You already include many plant-forward meals—pairing that with zero-food-waste habits works well.";
    } else {
      foodGuidance =
        "Adding more plant-forward meals or planning leftovers helps build sustainable food routines.";
    }
  }

  const clothing =
    answers?.clothing_items_month?.state === "answered"
      ? answers.clothing_items_month.value
      : null;
  const electronics =
    answers?.electronics_items_year?.state === "answered"
      ? answers.electronics_items_year.value
      : null;

  let purchaseSummary = "No new clothing or electronics counts entered yet.";
  let purchaseGuidance =
    "Choosing second-hand items, repairing gear, and extending device lifespan reduce upstream consumption.";

  if (clothing !== null || electronics !== null) {
    const parts: string[] = [];
    if (clothing !== null) parts.push(`${clothing} new clothing items/month`);
    if (electronics !== null) parts.push(`${electronics} new electronics/year`);
    purchaseSummary = `Purchases reported: ${parts.join(", ")}.`;

    if (clothing !== null && clothing >= 3) {
      purchaseGuidance =
        "Consider a 30-day pause before buying new clothes or exploring second-hand swaps.";
    } else if (electronics !== null && electronics >= 1) {
      purchaseGuidance =
        "Device-care and battery-longevity habits help extend the useful life of your electronics.";
    }
  }

  return [
    {
      id: "food",
      title: "Food Habits (Qualitative Only)",
      summary: foodSummary,
      guidance: foodGuidance,
    },
    {
      id: "purchases",
      title: "Consumer Purchases (Qualitative Only)",
      summary: purchaseSummary,
      guidance: purchaseGuidance,
    },
  ];
}

export function buildCarbonResultsViewModel(
  estimate: WeeklyCarbon,
  answers?: LifestyleQuestionnaireV2["answers"] | null,
): CarbonResultsViewModel {
  const transport = deriveTransportSummary(estimate);
  const electricity = deriveElectricitySummary(estimate);
  const isInsufficient = !transport.available && !electricity.available;
  const showCombinedTotal = transport.available && electricity.available;

  const combinedTotal =
    showCombinedTotal && estimate.total !== null ? estimate.total : null;
  const combinedTotalLabel =
    combinedTotal !== null ? formatMonthlyKg(combinedTotal) : null;
  const annualized =
    combinedTotal !== null && Number.isFinite(monthlyKg(combinedTotal) * 12)
      ? monthlyKg(combinedTotal) * 12
      : null;
  const annualizedLabel =
    annualized !== null
      ? `${annualized > 0 && annualized < 0.005 ? "<0.01" : annualized.toFixed(2)} kg CO₂e / year`
      : null;

  let partialCoverageNote =
    "Both Transport and Household Electricity are included. Food and Consumer Purchases are qualitative only and not converted into numeric CO₂e.";
  if (isInsufficient) {
    partialCoverageNote =
      "Neither Transport nor Household Electricity has enough answered data to calculate an estimate.";
  } else if (!showCombinedTotal) {
    const includedLabel = transport.available
      ? "Transport"
      : "Household Electricity";
    const excludedLabel = transport.available
      ? "Household Electricity"
      : "Transport";
    partialCoverageNote = `Partial coverage: only ${includedLabel} is included. ${excludedLabel} is not calculated (${(transport.available ? electricity : transport).statusBadge.toLowerCase()}) and is not counted as 0.`;
  }

  const maxBarKg = Math.max(
    transport.kgPerMonth ?? 0,
    electricity.kgPerMonth ?? 0,
    0,
  );
  const comparisonBars: ComparisonBarItem[] = [
    {
      id: "transport",
      label: "Transport",
      available: transport.available,
      kgPerMonth: transport.kgPerMonth,
      formattedValue: transport.formattedValue,
      sharePct:
        transport.available && transport.kgPerMonth !== null && maxBarKg > 0
          ? Math.round((transport.kgPerMonth / maxBarKg) * 100)
          : 0,
      color: "#795BF3",
    },
    {
      id: "electricity",
      label: "Household Electricity",
      available: electricity.available,
      kgPerMonth: electricity.kgPerMonth,
      formattedValue: electricity.formattedValue,
      sharePct:
        electricity.available && electricity.kgPerMonth !== null && maxBarKg > 0
          ? Math.round((electricity.kgPerMonth / maxBarKg) * 100)
          : 0,
      color: "#E5AF36",
    },
  ];

  return {
    bannerTitle: "Partial Estimated Footprint",
    isInsufficient,
    insufficientMessage: "Insufficient information for a carbon estimate",
    showCombinedTotal,
    combinedTotalLabel,
    annualizedLabel,
    partialCoverageNote,
    transport,
    electricity,
    comparisonBars,
    methodology: {
      title: "Methodology & Sources",
      registryVersion: estimate.registryVersion,
      geography: "Germany (DE)",
      factorsNote:
        "German Environment Agency (Umweltbundesamt / UBA): average passenger car (0.164 kg CO₂e/pkm, 2024), local bus (0.090 kg CO₂e/pkm, 2024), regional rail (0.044 kg CO₂e/pkm, 2024), and household electricity (0.406 kg CO₂e/kWh, 2025 provisional national proxy).",
      disclaimer:
        "Indicative partial estimate only—not a complete personal carbon inventory or verified emissions savings. Food and consumer purchases are shown qualitatively only.",
    },
    qualitativeGuidance: buildQualitativeGuidance(answers),
  };
}
