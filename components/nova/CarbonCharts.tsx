import { View } from "react-native";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { Text } from "@/components/ui/text";
import { carbonChartData, germanyTrend, shareLabel } from "@/lib/carbonCharts";
import type { ComparisonBarItem } from "@/lib/carbonResultsViewModel";
import { monthlyLabel } from "@/lib/weeklyCarbon";

type Rows = ReturnType<typeof carbonChartData>["rows"];
const circumference = 2 * Math.PI * 64;

export function CarbonDonut({ rows }: { rows: Rows }) {
  const segments = rows.filter(row => row.share !== null && row.share > 0);
  if (!segments.length) return null;
  return (
    <View className="mt-4 items-center" accessible accessibilityRole="image"
      accessibilityLabel={"Shares of covered emissions. " + segments.map(row =>
        row.label + " " + shareLabel(row.share!)).join(", ")}>
      <Svg width={164} height={164} viewBox="0 0 164 164">
        {segments.map(row => (
          <Circle key={row.id} cx={82} cy={82} r={64} fill="none" stroke={row.color}
            strokeWidth={22} strokeDasharray={[row.share! * circumference, circumference]}
            transform={`rotate(${row.offset * 360 - 90} 82 82)`} />
        ))}
        <SvgText x={82} y={79} textAnchor="middle" fill="white" fontSize={14} fontWeight="bold">Monthly</SvgText>
        <SvgText x={82} y={97} textAnchor="middle" fill="white" fontSize={14}>shares</SvgText>
      </Svg>
    </View>
  );
}

export function CategoryBars({ rows }: { rows: Rows }) {
  return (
    <>
      {rows.map(row => (
        <View key={row.id} accessible className="gap-1">
          <View className="flex-row items-center gap-2">
            {row.kg !== null && <View className="size-3 rounded-full" style={{ backgroundColor: row.color }} />}
            <Text className="flex-1 font-bold text-nova-night">{row.label}</Text>
            {row.share !== null && <Text className="font-bold text-nova-night">{shareLabel(row.share)}</Text>}
          </View>
          <Text className="text-sm text-nova-night/80">
            {row.kg === null ? "Excluded · " + row.reason :
              monthlyLabel({ total: row.kg }) + " · factor year " + row.factor?.reference_year}
          </Text>
          {row.share !== null && (
            <Svg width="100%" height={9}>
              <Rect width="100%" height={9} rx={4} fill="#ECE9F6" />
              {row.share > 0 && <Rect width={`${row.share * 100}%`} height={9} rx={4} fill={row.color} />}
            </Svg>
          )}
        </View>
      ))}
    </>
  );
}

const trend = germanyTrend();

export function TransportElectricityComparisonChart({
  bars,
}: {
  bars: ComparisonBarItem[];
}) {
  const accessibilitySummary = bars
    .map((bar) => `${bar.label}: ${bar.formattedValue}`)
    .join(". ");

  return (
    <View
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`Transport versus Household Electricity comparison. ${accessibilitySummary}`}
      className="gap-3"
    >
      {bars.map((bar) => (
        <View key={bar.id} className="gap-1.5">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2">
              <View
                className="size-3 rounded-full"
                style={{
                  backgroundColor: bar.available ? bar.color : "#C8C4DC",
                }}
              />
              <Text className="text-sm font-bold text-nova-night">
                {bar.label}
              </Text>
            </View>
            <Text className="text-xs font-bold text-nova-night">
              {bar.formattedValue}
            </Text>
          </View>
          <Svg width="100%" height={12}>
            <Rect width="100%" height={12} rx={6} fill="#ECE9F6" />
            {bar.available && bar.sharePct > 0 ? (
              <Rect
                width={`${bar.sharePct}%`}
                height={12}
                rx={6}
                fill={bar.color}
              />
            ) : null}
          </Svg>
        </View>
      ))}
    </View>
  );
}

export function GermanyTrend() {
  const first = trend?.[0];
  const last = trend?.[trend.length - 1];
  if (!trend || !first || !last) return <Text>Germany’s historical CO₂ series is unavailable.</Text>;
  const top = Math.max(200, Math.ceil(Math.max(...trend.map(r => r.co2)) / 200) * 200);
  const x = (year: number) => 46 + (year - first.year) * 250 / (last.year - first.year);
  const y = (value: number) => 136 - value * 120 / top;
  return (
    <View className="mt-6 gap-2 rounded-[24px] bg-white p-5">
      <Text accessibilityRole="header" className="text-xl font-bold text-nova-night">Germany’s national CO₂</Text>
      <Text className="text-sm text-nova-night/80">Annual emissions · million tonnes of CO₂</Text>
      <View accessible accessibilityRole="image" accessibilityLabel={"German annual CO₂ in million tonnes. " +
        trend.map(r => r.year + ", " + r.co2.toFixed(1)).join(". ")}>
        <Svg width="100%" height={172} viewBox="0 0 320 166">
          {[0, top / 2, top].map(value => (
            <Line key={value} x1={46} x2={296} y1={y(value)} y2={y(value)} stroke="#DED9EE" />
          ))}
          {[0, top / 2, top].map(value => (
            <SvgText key={value} x={39} y={y(value) + 4} fontSize={12} textAnchor="end" fill="#514E68">{value}</SvgText>
          ))}
          {[1990, 2000, 2010, 2025].map(year => (
            <SvgText key={year} x={x(year)} y={157} fontSize={12} textAnchor="middle" fill="#514E68">{year}</SvgText>
          ))}
          <Polyline points={trend.map(r => x(r.year) + "," + y(r.co2)).join(" ")}
            fill="none" stroke="#6742CC" strokeWidth={3} strokeLinejoin="round" />
          {[first, last].map(r => (
            <Circle key={r.year} cx={x(r.year)} cy={y(r.co2)} r={4} fill="#6742CC" />
          ))}
        </Svg>
      </View>
      <Text className="font-semibold text-nova-night">
        {first.co2.toFixed(1)} million tonnes in {first.year} · {last.co2.toFixed(1)} in {last.year}
      </Text>
      <Text className="text-xs leading-5 text-nova-night/80">
        Source: Our World in Data · Global Carbon Budget (2026). Territorial CO₂ excludes land-use change.
        National totals and personal CO₂e estimates cover different gases and activities.
      </Text>
    </View>
  );
}
