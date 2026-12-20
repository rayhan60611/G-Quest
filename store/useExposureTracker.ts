import { useCallback, useRef } from "react";
import { AppState, type ScrollView, type View } from "react-native";
import { useFocusEffect } from "expo-router";
import type { ChallengeRecommendation } from "@/lib/recommendations";
import { isExposed } from "@/lib/researchVisibility";
import { getLocalDateKey } from "@/lib/participation";
import { useAppStore } from "./useAppStore";

export function useExposureTracker() {
  const enabled = useAppStore(s => s.researchEnabled);
  const epoch = useAppStore(s => s.researchEpoch);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cards = useRef(new Map<React.ComponentRef<typeof View>, ChallengeRecommendation>());
  const seen = useRef(new Set<string>());
  const focused = useRef(false);

  const measure = useCallback(() => {
    const active = () => enabled && focused.current && AppState.currentState === "active" &&
      epoch === useAppStore.getState().researchEpoch;
    if (!active()) return;
    scroll.current?.measureInWindow((x, y, width, height) => {
      if (!active()) return;
      for (const [node, match] of cards.current) {
        const key = getLocalDateKey() + match.challenge.id;
        if (seen.current.has(key)) continue;
        node.measureInWindow((left, top, w, h) => {
          if (!active() || cards.current.get(node) !== match || seen.current.has(key)) return;
          if (!isExposed({ x,y,width,height }, { x:left, y:top, width:w, height:h })) return;
          seen.current.add(key);
          void useAppStore.getState().displayed(match).catch(() => seen.current.delete(key));
        });
      }
    });
  }, [enabled, epoch]);

  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    focused.current = true;
    seen.current.clear();
    const frame = requestAnimationFrame(measure);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") measure();
    });
    return () => {
      focused.current = false;
      cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, [enabled, measure]));

  function track(match?: ChallengeRecommendation) {
    if (!enabled || !match) return undefined;
    return (node: React.ComponentRef<typeof View> | null) => {
      if (!node) return;
      cards.current.set(node, match);
      const frame = requestAnimationFrame(measure);
      return () => {
        cancelAnimationFrame(frame);
        cards.current.delete(node);
      };
    };
  }

  return { track, viewport: enabled ? {
    ref: scroll, onLayout: measure, onScroll: measure, scrollEventThrottle: 120,
    onContentSizeChange: measure, onMomentumScrollEnd: measure,
  } : {} };
}
