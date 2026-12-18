import { Pressable, View } from "react-native";
import { Bike, Bus, Check, ChevronDown, ChevronUp, Laptop, Leaf, Utensils, Zap, type LucideIcon } from "lucide-react-native";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { questions, type Field } from "@/lib/questionnaireV2";
import { isVisible } from "@/lib/questionnaireValidation";
import {
  choose, displayAnswer, fields, issuesFor, labels, numericField, omit, optionalGroup,
  pageOf, rawText, sections, toggleDetails, typeNumber, unit, type Session,
} from "@/lib/assessmentSession";

const challengeInfo: Record<string, [LucideIcon, string]> = {
  "car-free-commute": [Bike, "Walk or cycle instead of taking a short car trip."],
  "public-transport-day": [Bus, "Replace one car journey with public transport."],
  "plant-based-meal": [Leaf, "Enjoy a fully plant-based main meal."],
  "zero-food-waste": [Utensils, "Spend one day without discarding edible food."],
  "energy-saver": [Zap, "Turn off unneeded lights and devices for a day."],
  "device-longevity": [Laptop, "Complete one safe device-care task."],
};

const tips: Partial<Record<Field, string>> = {
  available_minutes_day: "Enter 0 if you have no additional time.",
  existing_habits: "Select all that apply.",
  electricity_kwh_month: "Use your household total from a bill or give an estimate.",
  electricity_control: "Think about lights and electronic devices you can switch off yourself.",
  plant_based_capacity_week: "Think about what’s possible. Exclude meat, fish, dairy products and eggs.",
  food_waste_incidents_30_days: "Include edible leftovers and unused fresh ingredients.",
  vegetarian_meals_week: "These meals exclude meat and fish but may include eggs or dairy.",
  device_maintenance_ability: "For example, cleaning the outside of a device or updating its software.",
  clothing_items_month: "Leave out second-hand items.",
  electronics_items_year: "Count devices such as phones and laptops, excluding accessories.",
};

function Notice({ message, warning }: { message: string; warning?: boolean }) {
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
      className={cn("rounded-xl p-3 font-semibold", warning ? "bg-nova-goldTint text-amber-950" : "bg-red-50 text-red-900")}>
      {warning ? "Please review · " : "Check input · "}{message}
    </Text>
  );
}

type Props = {
  session: Session;
  change: (next: Session) => void;
  position: (field: Field, y: number) => void;
  focus: (field: Field) => void;
};

export function AssessmentQuestions({ session: s, change, position, focus }: Props) {
  const issues = issuesFor(s);
  const items = fields.filter(f => pageOf(f) === s.page && isVisible(f, s.q));
  const optional = items.filter(optionalGroup);
  const expanded = !!s.expanded[s.page];
  const travel = sections[s.page - 1][0] === "transport";

  function card(field: Field) {
    const def = questions[field];
    const answer = s.q.answers[field];
    const tip = tips[field] ?? ("help" in def ? def.help : undefined);
    const issue = issues.find(i => i.field === field);
    const selected: readonly string[] = typeof answer.value === "string" ? [answer.value] :
      typeof answer.value === "number" || answer.value === null ? [] : answer.value;
    const count = selected.filter(id => id !== "none" && id !== "undecided").length;
    return (
      <View key={field} onLayout={e => position(field, e.nativeEvent.layout.y)}
        className="gap-3 rounded-3xl border border-nova-tint bg-white p-5">
        <Text accessibilityRole="header" className="text-lg font-bold text-nova-night">
          {def.question}
        </Text>
        {tip && <Text className="text-nova-muted">{tip}</Text>}
        {field === "preferred_challenges" && (
          <Text accessibilityLiveRegion="polite" className="font-bold text-violet-800">{count} of 3 selected</Text>
        )}
        {numericField(field) ? (
          <View className="gap-2">
            <Text className="text-sm font-semibold text-nova-muted">{unit(field)}</Text>
            <Input accessibilityLabel={def.question + " (" + unit(field) + ")"}
              accessibilityHint={issue?.message ?? tip}
              keyboardType={def.type === "decimal" ? "decimal-pad" : "number-pad"}
              placeholder={field === "available_minutes_day" ? "e.g. 15" : "Enter a number"}
              placeholderTextColor="#63637B"
              className={cn("h-auto min-h-14 rounded-2xl bg-nova-cloud px-4 py-3 text-lg text-nova-night sm:h-auto",
                issue ? "border-red-700" : "border-nova-muted/40")}
              onFocus={() => focus(field)}
              value={rawText(s, field)} onChangeText={value => change(typeNumber(s, field, value))} />
          </View>
        ) : "options" in def && Object.entries(def.options).map(([id, label]) => {
          const checked = selected.includes(id);
          const multi = def.type === "multiple";
          const [Icon, description] = challengeInfo[id] ?? [];
          return (
            <View key={id} className="gap-1">
              <Pressable accessibilityRole={multi ? "checkbox" : "radio"}
                accessibilityLabel={description ? label + ". " + description : label}
                accessibilityState={{ checked }} onPress={() => change(choose(s, field, id))}
                className={cn("min-h-14 flex-row items-center gap-3 rounded-2xl border p-3 active:opacity-70",
                  checked ? "border-nova-violet bg-nova-tint" : "border-nova-muted/30 bg-white")}>
                {Icon && <Icon size={22} color="#5535BA" />}
                <View className="flex-1 gap-1">
                  <Text className="font-semibold text-nova-night">{label}</Text>
                  {description && <Text className="text-sm text-nova-muted">{description}</Text>}
                </View>
                <View className={cn("size-6 items-center justify-center border", multi ? "rounded-[6px]" : "rounded-full",
                  checked ? "border-violet-800 bg-violet-800" : "border-nova-muted")}>
                  {checked && <Check size={17} color="white" />}
                </View>
              </Pressable>
              {s.limit === id && field === "preferred_challenges" &&
                <Notice message="You can select up to three challenges." />}
            </View>
          );
        })}
        {issue && <Notice message={issue.message} warning={issue.severity === "warning"} />}
        <View className="flex-row flex-wrap gap-2">
          {(["unknown", "skipped"] as const).map(state => {
            const active = answer.state === state;
            const label = state === "unknown" ? "I don’t know" : "Skip";
            return (
              <Pressable key={state} accessibilityRole="button" accessibilityState={{ selected: active }}
                accessibilityLabel={label + ", " + labels[field]} onPress={() => change(omit(s, field, state))}
                className={cn("min-h-12 flex-row items-center gap-1 rounded-xl px-3 active:opacity-70",
                  active ? "bg-nova-tint" : "bg-nova-cloud")}>
                {active && <Check size={16} color="#5535BA" />}
                <Text className="shrink font-semibold text-violet-900">{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  return <>
    {items.filter(f => !optionalGroup(f)).map(card)}
    {optional.length > 0 && (
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => change(toggleDetails(s))}
        className="flex-row items-center gap-2 rounded-2xl bg-nova-tint p-4 active:opacity-70">
        <View className="flex-1 gap-1">
          <Text className="font-bold text-nova-night">{travel ? "Additional travel details" : "More Details"} (Optional)</Text>
          <Text className="text-sm text-nova-muted">{travel ? "Bus and train distances help refine partial estimates." :
            s.page === 4 ? "Your usual meals, for context only." : "Your recent purchases, for context only."}</Text>
        </View>
        {expanded ? <ChevronUp color="#5535BA" /> : <ChevronDown color="#5535BA" />}
      </Pressable>
    )}
    {expanded && optional.map(card)}
  </>;
}

export function AssessmentReview({ session, onEdit }: { session: Session; onEdit: (page: number) => void }) {
  const issues = issuesFor(session);
  return <>{sections.map(([key, title], index) => (
    <View key={key} className="gap-3 rounded-3xl bg-white p-5">
      <View className="flex-row items-center gap-2">
        <Text accessibilityRole="header" className="flex-1 text-lg font-bold text-nova-night">
          {key === "preferences" ? "Challenge Preferences" : title}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={"Edit " + title} onPress={() => onEdit(index + 1)}
          className="min-h-12 justify-center rounded-xl bg-nova-tint px-3 active:opacity-70">
          <Text className="font-bold text-violet-900">Edit</Text>
        </Pressable>
      </View>
      {fields.filter(f => pageOf(f) === index + 1 && isVisible(f, session.q)).map(field => (
        <View key={field} className="gap-1 border-t border-nova-tint pt-3">
          <Text className="text-sm text-nova-muted">{labels[field]}</Text>
          <Text className="font-semibold text-nova-night">{displayAnswer(session.q, field)}</Text>
          {issues.filter(i => i.field === field).map(i => <Notice key={i.code} message={i.message} warning={i.severity === "warning"} />)}
        </View>
      ))}
    </View>
  ))}</>;
}
