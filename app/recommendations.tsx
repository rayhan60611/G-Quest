import { router } from "expo-router";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { RecommendationsScreen } from "@/components/nova/Screens";
import { useOfferedDeck } from "@/store/useOfferedDeck";
import { useAppStore } from "@/store/useAppStore";

export default function RecommendationsRoute() {
  const selectChallenge = useAppStore((state) => state.selectChallenge);
  const { recommendations, message } = useOfferedDeck();

  const displayed = useAppStore(state => state.displayed);
  async function openDetails(id: string) {
    const match = recommendations.find(item => item.challenge.id === id);
    const opportunity = match ? await displayed(match).catch(() => null) : null;
    selectChallenge(id, opportunity);
    router.push({ pathname: "/details/[id]", params: match ? { id, recommended: "1", variant: match.challenge.variantId } : { id } });
  }

  return (
    <RouteLayout screen="recommendations" dark showTabs>
      <RecommendationsScreen
        roundMessage={message}
        recommendations={recommendations}
        onOpenDetails={openDetails}
        onReview={() => router.push("/assessment")}
        onLibrary={() => router.push("/library")}
      />
    </RouteLayout>
  );
}
