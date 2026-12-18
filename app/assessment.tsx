import { router } from "expo-router";
import { View } from "react-native";
import { LifestyleAssessmentFlowV2 } from "@/components/nova/LifestyleAssessmentFlowV2";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useAppStore } from "@/store/useAppStore";

export default function AssessmentRoute() {
  const hydrated = useAppStore(state => state.hydrated);
  const assessment = useAppStore(state => state.assessment);
  const save = useAppStore(state => state.saveLifestyleQuestionnaire);
  if (!hydrated) return null;

  function exit() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <RouteLayout screen="assessment" dark={false}>
      {assessment.kind === "unsupported" ? (
        <View className="flex-1 justify-center gap-5 p-6">
          <Text accessibilityRole="alert" className="text-nova-night">
            This version of GreenQuest cannot read your saved assessment.
            Your answers are unchanged. Use a compatible app version to edit them.
          </Text>
          <Button onPress={exit}><Text>Back</Text></Button>
        </View>
      ) : (
        <LifestyleAssessmentFlowV2
          initial={assessment}
          onConfirm={save}
          onExit={exit}
          onHome={() => router.replace("/home")}
        />
      )}
    </RouteLayout>
  );
}
