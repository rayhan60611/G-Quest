import { router } from "expo-router";
import { LifestyleAssessmentFlow } from "@/components/nova/LifestyleAssessmentFlow";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { useAppStore } from "@/store/useAppStore";

export default function AssessmentRoute() {
  const lifestyleQuestionnaire = useAppStore(
    (state) => state.lifestyleQuestionnaire,
  );
  const saveLifestyleQuestionnaire = useAppStore(
    (state) => state.saveLifestyleQuestionnaire,
  );

  return (
    <RouteLayout screen="assessment" dark={false}>
      <LifestyleAssessmentFlow
        initialQuestionnaire={lifestyleQuestionnaire}
        onExitBack={() => router.back()}
        onSubmitComplete={saveLifestyleQuestionnaire}
        onNavigateHome={() => router.replace("/home")}
        onNavigateRecommendations={() => router.replace("/recommendations")}
      />
    </RouteLayout>
  );
}
