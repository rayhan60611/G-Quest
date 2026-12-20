import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { CarbonInsightScreen } from "@/components/nova/Screens";
import { useAppStore } from "@/store/useAppStore";

export default function InsightsRoute() {
  const estimate = useAppStore((state) => state.carbonEstimate);

  return (
    <RouteLayout screen="insights" dark={false} showTabs>
      <CarbonInsightScreen
        estimate={estimate}
        onReview={() => router.push("/assessment")}
        onExplore={() => router.push("/recommendations")}
      />
    </RouteLayout>
  );
}
