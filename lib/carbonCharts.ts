import owid from "../GQuest_EDA_OWID/outputs/owid_environmental_statistics.json";
import type { WeeklyCarbon } from "./weeklyCarbon";

const colors = {
  car_km_week: "#9474F8",
  bus_km_week: "#22B8AC",
  train_km_week: "#EF876C",
  electricity_kwh_month: "#E5AF36",
};

export function carbonChartData({ total, contributions }: WeeklyCarbon) {
  let offset = 0;
  const rows = contributions.map(row => {
    const share = total !== null && total > 0 && row.kg !== null ? row.kg / total : null;
    const segment = { ...row, color: colors[row.key], share, offset };
    if (share !== null) offset += share;
    return segment;
  });
  const annual = total === null ? null : total * 52;
  return { rows, annual: annual !== null && Number.isFinite(annual) ? annual : null };
}

export function shareLabel(share: number) {
  return share > 0 && share < 0.0005 ? "<0.1%" : (share * 100).toFixed(1) + "%";
}

// Require the complete national series. Do not interpolate absent years or use total_ghg.
export function germanyTrend(data = owid) {
  if (data.schema_version !== 1 || data.units.co2 !== "million tonnes CO2" ||
      data.records.length !== 36 || !data.records.every((r, i) =>
        r.year === 1990 + i && r.iso_code === "DEU" && Number.isFinite(r.co2) && r.co2 >= 0)) {
    return null;
  }
  return data.records.map(({ year, co2 }) => ({ year, co2 }));
}
