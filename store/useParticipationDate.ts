import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { getLocalDateKey } from "@/lib/participation";

/** A day can end while the quest is open or while the app is suspended. */
export function useParticipationDate() {
  const [day, setDay] = useState(() => getLocalDateKey());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const now = new Date();
      setDay(getLocalDateKey(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight.getTime() - now.getTime());
    }
    refresh();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, []);
  return day;
}
