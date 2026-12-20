import { router } from "expo-router";
import { View } from "react-native";
import { RouteLayout } from "@/components/nova/RouteLayout";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export default function QuestNotFound() {
  return (
    <RouteLayout screen="details" dark={false}>
      <View className="flex-1 justify-center gap-4 p-5">
        <Text accessibilityRole="header" className="text-2xl font-bold text-nova-night">Quest not found</Text>
        <Button onPress={() => router.replace("/library")}><Text>Browse All Quests</Text></Button>
        {router.canGoBack() && (
          <Button variant="ghost" onPress={() => router.back()}><Text>Back</Text></Button>
        )}
      </View>
    </RouteLayout>
  );
}
