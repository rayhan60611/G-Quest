import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import { Directory } from "expo-file-system";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { approvedProtocol } from "@/lib/researchProtocol";
import { useAppStore } from "@/store/useAppStore";

const actions = {
  enable: "I agree to optional logging",
  withdraw: "Withdraw and delete research data",
  export: "Export research JSON",
  reset: "Delete all local app data",
};

export function PrivacyControls() {
  const enabled = useAppStore(s => s.researchEnabled);
  const [action, select] = useState<keyof typeof actions | null>(null);
  const [message, notify] = useState("");
  const busy = useRef(false);

  async function confirm() {
    if (!action || busy.current) return;
    busy.current = true;
    select(null);
    notify("Working…");
    const store = useAppStore.getState();
    try {
      if (action === "reset") {
        await store.resetDevice();
        if (router.canDismiss()) router.dismissAll();
        router.replace("/");
      } else if (action === "export") {
        const directory = await Directory.pickDirectoryAsync();
        const json = await store.exportEvents();
        const file = directory.createFile("greenquest-events-" + Date.now() + ".json", "application/json");
        file.write(json);
        notify("JSON saved. You control this copy.");
      } else {
        await store.setResearch(action === "enable");
        notify(action === "enable" ? "Logging enabled." : "Logging off. Local research data deleted.");
      }
    } catch {
      notify("Action cancelled or unsuccessful. Check your settings before retrying.");
    } finally {
      busy.current = false;
    }
  }

  function option(key: keyof typeof actions) {
    return <Button variant="outline" className="h-auto min-h-12" onPress={() => {
      if (!busy.current) { notify(""); select(key); }
    }}><Text className="shrink text-center">{actions[key]}</Text></Button>;
  }

  return <View className="mt-6 gap-3">
    <Text accessibilityRole="header" className="text-lg font-bold text-nova-night">Privacy and data</Text>
    <Text>Research logging is {enabled ? "on" : "off"}. Regular quests and points work without it.</Text>
    <Text>{approvedProtocol?.notice ?? "Collection is locked until a research protocol is approved."}</Text>
    {!action && <>
      {approvedProtocol && !enabled && option("enable")}
      {enabled && approvedProtocol?.allowExport && Platform.OS !== "web" && option("export")}
      {option("withdraw")}
      {option("reset")}
    </>}
    {action && <>
      <Text>{action === "reset" ? "Permanently remove this profile, photo, assessment, quests, points and local research history? Exported copies remain." :
        action === "withdraw" ? "Stop logging and permanently delete this device’s research records? Gameplay and exported copies remain." :
        action === "export" ? "Pseudonymous records can identify you. Choose a trusted local folder, never a shared or synced location." :
        "Participation is voluntary. Record visible suggestions, choices and challenge milestones on this device under the notice above?"}</Text>
      <Button className="h-auto min-h-12" onPress={confirm}><Text className="shrink text-center">{actions[action]}</Text></Button>
      <Button variant="ghost" onPress={() => select(null)}><Text>Cancel</Text></Button>
    </>}
    {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
  </View>;
}
