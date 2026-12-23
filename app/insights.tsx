import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { CarbonInsightScreen } from "@/components/nova/Screens";
import { useAppStore } from "@/store/useAppStore";

export default function InsightsRoute() {
  const estimate = useAppStore((state) => state.carbonEstimate);
  const assessment = useAppStore((state) => state.assessment);
  const answers = assessment.kind === "v2" ? assessment.answers.answers : null;

  return (
    <RouteLayout screen="insights" dark={false} showTabs>
      <CarbonInsightScreen
        estimate={estimate}
        answers={answers}
        onReview={() => router.push("/assessment")}
        onExplore={() => router.push("/recommendations")}
      />
    </RouteLayout>
  );
}
