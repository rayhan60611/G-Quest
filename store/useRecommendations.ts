import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { getLocalDateKey } from "@/lib/participation";
import { recommendationsForToday } from "@/lib/recommendations";
import { useAppStore } from "./useAppStore";

export function useRecommendations() {
  const inputs = useAppStore(state => state.ruleBasedRecommendationInputs);
  const skipped = useAppStore(state => state.skipped);
  const progress = useAppStore(state => state.challengeProgress);
  const [today, setToday] = useState(() => getLocalDateKey());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const now = new Date();
      setToday(getLocalDateKey(now));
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
  return useMemo(() => recommendationsForToday(inputs, progress, today,
    skipped.day === today ? skipped.ids : []), [inputs, progress, today, skipped]);
}
