import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { AppState } from "react-native";
import { useAppStore } from "./useAppStore";
import { useRecommendations } from "./useRecommendations";
import { getLocalDateKey } from "@/lib/participation";

// Home and Explore present the daily deck. A preview, background render or
// calculation alone must not consume a category combination.
export function useOfferedDeck() {
  const matches = useRecommendations();
  const offer = matches[0]?.round;
  const saved = useAppStore(s => s.rounds.find(r => r.day === getLocalDateKey()));
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!offer || saved) return;
    let focused = true;
    function present() {
      if (!offer || !focused || AppState.currentState !== "active") return;
      setFailed(false);
      void useAppStore.getState().offerRound(offer,
        () => focused && AppState.currentState === "active").catch(() => {
          if (focused) setFailed(true);
        });
    }
    present();
    const sub = AppState.addEventListener("change", present);
    return () => { focused = false; sub.remove(); };
  }, [offer, saved]));

  if (offer && !saved) return {
    recommendations: [],
    message: failed ? "Could not save today’s round. Reopen this screen to retry." : "Preparing today’s round…",
  };
  const message = saved && saved.items.length < 3
    ? "No valid trio today after checking eligibility, effort and the 21-day repeat limit."
    : saved && !matches.length ? "No more eligible actions in today’s round." : undefined;
  return { recommendations: matches, message };
}
