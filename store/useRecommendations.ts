import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { getLocalDateKey } from "@/lib/participation";
import { recommendationsForToday } from "@/lib/recommendations";
import { useStore } from "zustand";
import { createOnlineSession } from "@/lib/onlineRecommendations";
import { useAppStore } from "./useAppStore";

const online = createOnlineSession({
  enabled: process.env.EXPO_PUBLIC_ONLINE_RECOMMENDATIONS === "true",
  origin: process.env.EXPO_PUBLIC_RECOMMENDATION_ORIGIN ?? "",
  model: process.env.EXPO_PUBLIC_RECOMMENDATION_MODEL ?? "",
});

// A new assessment or device reset needs a fresh opt-in. Participation changes
// invalidate any pending or cached ranking without triggering another request.
useAppStore.subscribe((next, prev) => {
  if (next.ruleBasedRecommendationInputs !== prev.ruleBasedRecommendationInputs) online.reset();
  else if (next.challengeProgress !== prev.challengeProgress || next.skipped !== prev.skipped) {
    online.reset(online.state.getState().consent);
  }
});

export function useOnlineControls() {
  const session = useStore(online.state);
  return {
    enabled: online.enabled,
    consent: session.consent,
    status: session.day === getLocalDateKey() ? session.status : "idle",
    setConsent: online.reset,
    request() {
      if (AppState.currentState !== "active") return;
      const { ruleBasedRecommendationInputs, challengeProgress, skipped } = useAppStore.getState();
      const day = getLocalDateKey();
      return online.request(ruleBasedRecommendationInputs, challengeProgress, day,
        skipped.day === day ? skipped.ids : []);
    },
  };
}

export function useRecommendations() {
  const session = useStore(online.state);
  const inputs = useAppStore(state => state.ruleBasedRecommendationInputs);
  const skipped = useAppStore(state => state.skipped);
  const progress = useAppStore(state => state.challengeProgress);
  const [today, setToday] = useState(() => getLocalDateKey());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const now = new Date();
      const day = getLocalDateKey(now);
      const session = online.state.getState();
      if (session.day && session.day !== day) online.reset(session.consent);
      setToday(day);
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight.getTime() - now.getTime());
    }
    refresh();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
      else if (online.state.getState().status === "loading") {
        online.reset(online.state.getState().consent);
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  return useMemo(() => recommendationsForToday(inputs, progress, today,
    skipped.day === today ? skipped.ids : [], session.day === today ? session.ranks : undefined),
    [inputs, progress, today, skipped, session]);
}
