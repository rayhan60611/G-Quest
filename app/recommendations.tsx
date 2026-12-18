import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { RecommendationsScreen } from "@/components/nova/Screens";
import { useRecommendations } from "@/store/useRecommendations";
import { useAppStore } from "@/store/useAppStore";

export default function RecommendationsRoute() {
  const selectChallenge = useAppStore((state) => state.selectChallenge);
  const recommendations = useRecommendations();

  function openDetails(id: string) {
    selectChallenge(id);
    router.push({ pathname: "/details/[id]", params: { id } });
  }

  return (
    <RouteLayout screen="recommendations" dark showTabs>
      <RecommendationsScreen
        recommendations={recommendations}
        onOpenDetails={openDetails}
        onReview={() => router.push("/assessment")}
        onLibrary={() => router.push("/library")}
      />
    </RouteLayout>
  );
}
