import { digestStringAsync, CryptoDigestAlgorithm } from "expo-crypto";
import { getNetworkStateAsync } from "expo-network";
import { predictionCache } from "@/lib/database";
import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { getLocalDateKey } from "@/lib/participation";
import { recommendationsForToday } from "@/lib/recommendations";
import { useStore } from "zustand";
import { approvedObjective, createOnlineSession } from "@/lib/onlineRecommendations";
import { useAppStore } from "./useAppStore";

const model = process.env.EXPO_PUBLIC_RECOMMENDATION_MODEL ?? "";
const online = createOnlineSession({
  objective: approvedObjective(process.env.EXPO_PUBLIC_RECOMMENDATION_OBJECTIVE, model),
  enabled: process.env.EXPO_PUBLIC_ONLINE_RECOMMENDATIONS === "true",
  origin: process.env.EXPO_PUBLIC_RECOMMENDATION_ORIGIN ?? "",
  model,
  ttlMs: Number(process.env.EXPO_PUBLIC_PREDICTION_CACHE_TTL_MS),
  storage: {
    cache: predictionCache,
    digest: text => digestStringAsync(CryptoDigestAlgorithm.SHA256, text),
  },
  isOffline: async () => {
    const network = await getNetworkStateAsync();
    return network.isConnected === false || network.isInternetReachable === false ||
      AppState.currentState !== "active";
  },
}, fetch, Number(process.env.EXPO_PUBLIC_PREDICTION_TIMEOUT_MS));

export const getOnlineEfficiency = online.metrics;
let pendingListener: { remove(): void } | undefined;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
online.state.subscribe(session => {
  // A request can outlive the Explore screen. Cancel even if all decks unmount.
  pendingListener?.remove();
  pendingListener = undefined;
  if (session.status === "loading") {
    pendingListener = AppState.addEventListener("change", status => {
      if (status !== "active") online.invalidate(session.consent);
    });
  }
  clearTimeout(expiryTimer);
  if (session.expires) {
    expiryTimer = setTimeout(() => online.invalidate(session.consent),
      Math.max(0, session.expires - Date.now()));
  }
});

// A new assessment or device reset needs a fresh opt-in. Participation changes
// invalidate any pending or cached ranking without triggering another request.
useAppStore.subscribe((next, prev) => {
  if (next.ruleBasedRecommendationInputs !== prev.ruleBasedRecommendationInputs) {
    if (!next.ruleBasedRecommendationInputs) {
      online.clearMetrics();
      void online.reset(false);
    } else online.invalidate();
  } else if (next.challengeProgress !== prev.challengeProgress || next.skipped !== prev.skipped) {
    online.invalidate(online.state.getState().consent);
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
  const rounds = useAppStore(state => state.rounds);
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
      if ((session.day && session.day !== day) || (session.expires && session.expires <= Date.now())) {
        online.invalidate(session.consent);
      }
      setToday(day);
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight.getTime() - now.getTime());
    }
    refresh();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  const authorized = online.enabled;
  return useMemo(() => recommendationsForToday(inputs, progress, today,
    skipped.day === today ? skipped.ids : [], authorized && session.day === today ? session.ranks : undefined, rounds),
    [inputs, progress, today, skipped, session, rounds, authorized]);
}
