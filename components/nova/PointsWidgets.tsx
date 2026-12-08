import { View } from "react-native";
import { CheckCircle2, CircleHelp, Sparkles, Star, Trophy } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import type { Challenge } from "@/lib/challenges";
import {
  getPendingReward,
  isValidRewardPoints,
  type PointsTransaction,
} from "@/lib/points";
import { cn } from "@/lib/utils";

/**
 * GreenPoints display components (GQUEST-34).
 *
 * Presentational only, like the screens in Screens.tsx: route files read the
 * app store and pass values in as props. Nothing here reads the store, the
 * database or the clock, and nothing renders placeholder data.
 *
 * Every component takes `dark` to match the surface it sits on (light screens
 * such as Home, dark screens such as Active and Completed). Secondary text
 * uses at least `text-nova-night/70` on light surfaces and `text-white/65` on
 * dark ones so it stays readable (WCAG AA, docs/ui-design-guidelines.md).
 *
 * Invalid values never throw during render: they show an "unavailable" state.
 */

const SECONDARY_TEXT = {
  light: "text-nova-night/70",
  dark: "text-white/65",
} as const;

function secondaryText(dark: boolean): string {
  return dark ? SECONDARY_TEXT.dark : SECONDARY_TEXT.light;
}

/** Same style as the private `Eyebrow` label in Screens.tsx, with AA contrast. */
function SectionLabel({
  children,
  dark = false,
}: {
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <Text
      className={cn(
        "text-[11px] font-bold tracking-[1.4px]",
        dark ? "text-white/65" : "text-nova-night/60",
      )}
    >
      {children}
    </Text>
  );
}

/** Groups thousands without relying on Intl support in the JS engine. */
function formatPoints(points: number): string {
  return String(points).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function isValidBalance(points: unknown): points is number {
  return typeof points === "number" && Number.isSafeInteger(points) && points >= 0;
}

/** Award time in ms, or null when `awardedAt` is missing or unreadable. */
function parseAwardTime(awardedAt: unknown): number | null {
  if (typeof awardedAt !== "string") {
    return null;
  }
  const time = Date.parse(awardedAt);
  return Number.isNaN(time) ? null : time;
}

function formatAwardDate(time: number | null): string | null {
  if (time === null) {
    return null;
  }
  try {
    return new Date(time)
      .toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })
      .toUpperCase();
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A ledger entry reduced to safe display values. Never throws on bad input. */
type HistoryItem = {
  key: string;
  /** Position in the input array: the tie-breaker that keeps sorting stable. */
  index: number;
  time: number | null;
  date: string | null;
  points: number | null;
  reason: string;
};

function toHistoryItem(entry: unknown, index: number): HistoryItem {
  const record = isRecord(entry) ? entry : {};
  const id = record.transactionId;
  const time = parseAwardTime(record.awardedAt);
  const reason = record.reason;

  return {
    // Index suffix keeps keys unique even if a damaged ledger repeats an ID.
    key: `${typeof id === "string" && id.length > 0 ? id : "award"}:${index}`,
    index,
    time,
    date: formatAwardDate(time),
    points: isValidRewardPoints(record.points) ? record.points : null,
    reason:
      typeof reason === "string" && reason.trim().length > 0
        ? reason.trim()
        : "Reason unavailable",
  };
}

/** Newest first; unreadable dates last; input order breaks ties. */
function compareNewestFirst(a: HistoryItem, b: HistoryItem): number {
  if (a.time !== b.time) {
    if (a.time === null) return 1;
    if (b.time === null) return -1;
    return b.time - a.time;
  }
  return a.index - b.index;
}

// ---- Balance -----------------------------------------------------------------

export type GreenPointsBalanceProps = {
  /** The stored GreenPoints total, for example `useAppStore((s) => s.greenPoints)`. */
  points: number;
  dark?: boolean;
  /** Replaces the default helper line under the total. */
  caption?: string;
};

/**
 * The user's GreenPoints total. Shows an empty state for 0 and an
 * "unavailable" state for a negative, fractional or non-numeric total.
 */
export function GreenPointsBalance({
  points,
  dark = false,
  caption,
}: GreenPointsBalanceProps) {
  const valid = isValidBalance(points);
  const defaultCaption = !valid
    ? "Your GreenPoints total is unavailable right now."
    : points === 0
      ? "Complete a quest to earn your first GreenPoints."
      : "Earned by completing self-reported quests.";
  const shownCaption = caption ?? defaultCaption;

  return (
    <View
      accessible
      accessibilityLabel={`${
        valid ? `${points} GreenPoints` : "GreenPoints total unavailable"
      }. ${shownCaption}`}
      className={cn(
        "flex-row items-center gap-4 rounded-2xl p-4",
        dark ? "bg-nova-card" : "bg-white shadow-sm",
      )}
    >
      <View className="h-12 w-12 items-center justify-center rounded-full bg-nova-gold">
        <Icon as={Trophy} size={22} className="text-nova-night" />
      </View>
      <View className="min-w-0 flex-1">
        <SectionLabel dark={dark}>GREENPOINTS</SectionLabel>
        <Text
          className={cn(
            "mt-1 text-[28px] font-extrabold",
            dark ? "text-nova-gold" : "text-nova-night",
          )}
          numberOfLines={1}
        >
          {valid ? formatPoints(points) : "—"}
        </Text>
        <Text className={cn("mt-0.5 text-[11px] leading-4", secondaryText(dark))}>
          {shownCaption}
        </Text>
      </View>
    </View>
  );
}

// ---- Transaction history -----------------------------------------------------

export type PointsHistoryListProps = {
  /**
   * Recorded GreenPoints awards, in any order. The component always shows
   * them newest first (by `awardedAt`); entries with an unreadable date go
   * last. The array is not mutated.
   */
  transactions: readonly PointsTransaction[];
  dark?: boolean;
  title?: string;
  /** Show at most this many awards. Omit (or pass an invalid value) to show all. */
  limit?: number;
};

/**
 * The GreenPoints ledger as a list of awards: amount, reason and award date.
 * Rendered with plain Views rather than a FlatList because screens already
 * scroll inside a ScrollView, and nesting a virtualized list there is
 * unsupported. Use `limit` to keep long histories short.
 */
export function PointsHistoryList({
  transactions,
  dark = false,
  title = "POINTS HISTORY",
  limit,
}: PointsHistoryListProps) {
  // Entries may be malformed at runtime (null, missing fields, wrong types)
  // even though the prop type says otherwise. Each one is reduced to safe
  // display values first; map() builds a new array, so the input is untouched.
  const entries: readonly unknown[] = Array.isArray(transactions) ? transactions : [];
  const sorted = entries.map(toHistoryItem).sort(compareNewestFirst);
  const visibleCount =
    limit !== undefined && Number.isSafeInteger(limit) && limit >= 0
      ? Math.min(limit, sorted.length)
      : sorted.length;
  const visible = sorted.slice(0, visibleCount);
  const disclaimer = "GreenPoints reward participation, not environmental savings.";

  return (
    <View>
      <SectionLabel dark={dark}>{title}</SectionLabel>

      {visible.length === 0 ? (
        <View
          accessible
          accessibilityLabel="No GreenPoints yet. Completed quests and the GreenPoints they earned will appear here."
          className={cn(
            "mt-3 items-center rounded-2xl px-4 py-5",
            dark ? "bg-nova-card" : "bg-white",
          )}
        >
          <Icon
            as={Star}
            size={18}
            className={dark ? "text-nova-gold" : "text-nova-violet"}
          />
          <Text
            className={cn(
              "mt-2 text-center text-sm font-bold",
              dark ? "text-white" : "text-nova-night",
            )}
          >
            No GreenPoints yet
          </Text>
          <Text className={cn("mt-1 text-center text-xs leading-4", secondaryText(dark))}>
            Completed quests and the GreenPoints they earned will appear here.
          </Text>
        </View>
      ) : (
        <View className="mt-3 gap-2.5">
          {visible.map((item) => (
            <PointsHistoryRow key={item.key} item={item} dark={dark} />
          ))}
        </View>
      )}

      {visible.length > 0 && visible.length < sorted.length ? (
        <Text className={cn("mt-2 text-center text-[11px] font-medium", secondaryText(dark))}>
          Showing {visible.length} of {sorted.length} awards
        </Text>
      ) : null}

      <Text className={cn("mt-3 text-[11px] leading-4", secondaryText(dark))}>
        {disclaimer}
      </Text>
    </View>
  );
}

function PointsHistoryRow({ item, dark }: { item: HistoryItem; dark: boolean }) {
  const { date, points, reason } = item;

  return (
    <View
      accessible
      accessibilityLabel={`${
        points !== null ? `${points} GreenPoints` : "GreenPoints amount unavailable"
      }. ${reason}. ${date ? `Awarded ${date.toLowerCase()}` : "Award date unavailable"}.`}
      className={cn(
        "flex-row items-center gap-3 rounded-2xl px-4 py-3",
        dark ? "bg-nova-card" : "bg-white",
      )}
    >
      <View
        className={cn(
          "h-8 w-8 items-center justify-center rounded-full",
          dark ? "bg-nova-muted" : "bg-nova-goldTint",
        )}
      >
        <Icon
          as={Star}
          size={15}
          className={dark ? "text-nova-gold" : "text-nova-night"}
        />
      </View>
      <View className="min-w-0 flex-1">
        <Text className={cn("text-[10px] font-bold tracking-wide", secondaryText(dark))}>
          {date ?? "DATE UNAVAILABLE"}
        </Text>
        <Text
          className={cn(
            "mt-0.5 text-xs font-semibold",
            dark ? "text-white" : "text-nova-night",
          )}
          numberOfLines={2}
        >
          {reason}
        </Text>
      </View>
      <Text
        className={cn(
          "text-xs font-extrabold",
          dark ? "text-nova-gold" : "text-nova-night",
        )}
      >
        {points !== null ? `+${formatPoints(points)}` : "—"}
      </Text>
    </View>
  );
}

// ---- Pending reward ----------------------------------------------------------

export type PendingRewardProps = {
  /** The challenge in progress, for example the store's active challenge. */
  challenge: Pick<Challenge, "id" | "greenPoints" | "targetCount">;
  /** Check-ins logged so far, for example `challengeProgress[id].progressCount`. */
  progressCount: number;
  dark?: boolean;
};

/**
 * The reward still to be earned for a challenge, for example
 * "+30 GreenPoints on completion". The amount comes from `getPendingReward`,
 * the same rule as the points module. Invalid challenge data or progress shows
 * "Reward unavailable" instead of throwing during render.
 */
export function PendingReward({
  challenge,
  progressCount,
  dark = false,
}: PendingRewardProps) {
  let pending: number | null;
  try {
    pending = getPendingReward(challenge, progressCount);
  } catch {
    pending = null;
  }

  const content =
    pending === null
      ? { icon: CircleHelp, label: "Reward unavailable" }
      : pending === 0
        ? { icon: CheckCircle2, label: "Reward earned" }
        : {
            icon: Sparkles,
            label: `+${formatPoints(pending)} GreenPoints on completion`,
          };

  return (
    <View
      accessible
      accessibilityLabel={content.label}
      className={cn(
        "flex-row items-center gap-1.5 self-start rounded-full px-3 py-2",
        dark ? "bg-nova-muted" : "bg-nova-goldTint",
      )}
    >
      <Icon
        as={content.icon}
        size={14}
        className={dark ? "text-nova-gold" : "text-nova-night"}
      />
      <Text
        className={cn(
          "text-xs font-bold",
          dark ? "text-nova-gold" : "text-nova-night",
        )}
      >
        {content.label}
      </Text>
    </View>
  );
}
