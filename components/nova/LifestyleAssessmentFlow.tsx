import { useState } from "react";
import {
  Keyboard,
  Pressable as NativePressable,
  ScrollView,
  View,
} from "react-native";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  Edit3,
  Heart,
  ShieldCheck,
} from "lucide-react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import {
  answeredField,
  calculateQuestionnaireEstimate,
  createInitialLifestyleQuestionnaire,
  isCarOccupantsVisible,
  isHouseholdSizeVisible,
  PREFERRED_FOCUS_OPTIONS,
  skippedField,
  TIME_BUDGET_OPTIONS,
  unknownField,
  updateQuestionnaireField,
  validateNumericFieldInput,
  type LifestyleQuestionnaire,
  type NumericQuestionnaireField,
  type PreferredFocus,
  type QuestionnaireCarbonEstimate,
  type TimeBudgetBand,
  type TriStateValue,
} from "@/lib/lifestyleQuestionnaire";
import { cn } from "@/lib/utils";

const COLORS = {
  night: "#12142E",
  violet: "#795BF3",
  coral: "#FF758A",
  white: "#FFFFFF",
};

type FlowStep = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

type NumericQuestionConfig = {
  field: NumericQuestionnaireField;
  code: string;
  label: string;
  unit: string;
  helper?: string;
  placeholder: string;
};

const STEP_META: Record<Exclude<FlowStep, 0 | 6 | 7>, { title: string; subtitle: string }> = {
  1: {
    title: "Transport",
    subtitle: "Estimate your typical weekly travel, or mark any item unknown/skipped.",
  },
  2: {
    title: "Household Electricity",
    subtitle: "Share your household electricity use if you have a bill estimate.",
  },
  3: {
    title: "Food",
    subtitle: "Tell us about your typical weekly meals (used for recommendations only).",
  },
  4: {
    title: "Consumer Purchases",
    subtitle: "New clothing and electronics purchases (used for recommendations only).",
  },
  5: {
    title: "Challenge Preferences",
    subtitle: "Choose what you want to focus on and how much time fits your week.",
  },
};

function Pressable({
  className,
  ...props
}: React.ComponentProps<typeof NativePressable>) {
  return (
    <NativePressable
      {...props}
      className={cn("active:scale-[0.98]", className)}
    />
  );
}

function formatTriStateSummary(
  field: TriStateValue<number | string>,
  unit?: string,
): string {
  if (field.state === "unknown") return "I do not know";
  if (field.state === "skipped") return "Skipped";
  if (field.value === null) return "Skipped";
  return unit ? `${field.value} ${unit}` : String(field.value);
}

function NumericQuestionCard({
  config,
  value,
  draftText,
  error,
  warning,
  onChangeText,
  onSelectUnknown,
  onSelectSkip,
}: {
  config: NumericQuestionConfig;
  value: TriStateValue<number>;
  draftText: string;
  error?: string;
  warning?: string;
  onChangeText: (text: string) => void;
  onSelectUnknown: () => void;
  onSelectSkip: () => void;
}) {
  const isUnknown = value.state === "unknown";
  const isSkipped = value.state === "skipped";

  return (
    <View className="gap-3 rounded-2xl bg-white p-4">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-[11px] font-bold tracking-[1.2px] text-nova-violet">
            {config.code} · {config.unit.toUpperCase()}
          </Text>
          <Text className="mt-1 text-[15px] font-bold text-nova-night">
            {config.label}
          </Text>
          {config.helper ? (
            <Text className="mt-1 text-xs leading-4 text-nova-night/60">
              {config.helper}
            </Text>
          ) : null}
        </View>
      </View>

      <Input
        value={draftText}
        onChangeText={onChangeText}
        keyboardType="decimal-pad"
        placeholder={config.placeholder}
        accessibilityLabel={`${config.label} (${config.unit})`}
        className={cn(
          "min-h-[44px] rounded-xl border bg-nova-cloud px-3 text-base text-nova-night",
          error ? "border-nova-coral" : "border-nova-night/15",
        )}
      />

      {error ? (
        <View
          accessibilityRole="alert"
          className="flex-row items-center gap-2 rounded-xl bg-nova-coralTint px-3 py-2"
        >
          <AlertCircle size={16} color={COLORS.night} />
          <Text className="flex-1 text-xs font-semibold text-nova-night">
            {error}
          </Text>
        </View>
      ) : null}

      {warning && !error ? (
        <View className="flex-row items-center gap-2 rounded-xl bg-nova-goldTint px-3 py-2">
          <AlertTriangle size={16} color={COLORS.night} />
          <Text className="flex-1 text-xs font-medium text-nova-night">
            {warning}
          </Text>
        </View>
      ) : null}

      <View className="flex-row gap-2">
        <Pressable
          onPress={onSelectUnknown}
          accessibilityRole="button"
          accessibilityLabel={`${config.code}: I do not know`}
          accessibilityState={{ selected: isUnknown }}
          className={cn(
            "min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3",
            isUnknown
              ? "border-nova-violet bg-nova-tint"
              : "border-nova-night/15 bg-nova-cloud",
          )}
        >
          <Text
            className={cn(
              "text-xs font-bold",
              isUnknown ? "text-nova-violet" : "text-nova-night/70",
            )}
          >
            I do not know
          </Text>
        </Pressable>

        <Pressable
          onPress={onSelectSkip}
          accessibilityRole="button"
          accessibilityLabel={`${config.code}: Skip`}
          accessibilityState={{ selected: isSkipped }}
          className={cn(
            "min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3",
            isSkipped
              ? "border-nova-violet bg-nova-tint"
              : "border-nova-night/15 bg-nova-cloud",
          )}
        >
          <Text
            className={cn(
              "text-xs font-bold",
              isSkipped ? "text-nova-violet" : "text-nova-night/70",
            )}
          >
            Skip
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function buildInitialDrafts(
  q: LifestyleQuestionnaire,
): Record<NumericQuestionnaireField, string> {
  const fields: NumericQuestionnaireField[] = [
    "car_km_week",
    "bus_km_week",
    "train_km_week",
    "car_occupants_avg",
    "electricity_kwh_month",
    "household_size",
    "beef_meals_week",
    "chicken_meals_week",
    "vegetarian_meals_week",
    "clothing_items_month",
    "electronics_items_year",
  ];
  const drafts = {} as Record<NumericQuestionnaireField, string>;
  for (const field of fields) {
    const item = q[field];
    drafts[field] =
      item.state === "answered" && item.value !== null ? String(item.value) : "";
  }
  return drafts;
}

export function LifestyleAssessmentFlow({
  initialQuestionnaire,
  onExitBack,
  onSubmitComplete,
  onNavigateHome,
  onNavigateRecommendations,
}: {
  initialQuestionnaire?: LifestyleQuestionnaire | null;
  onExitBack: () => void;
  onSubmitComplete: (questionnaire: LifestyleQuestionnaire) => Promise<void>;
  onNavigateHome: () => void;
  onNavigateRecommendations: () => void;
}) {
  const [step, setStep] = useState<FlowStep>(0);
  const [questionnaire, setQuestionnaire] = useState<LifestyleQuestionnaire>(
    () => initialQuestionnaire ?? createInitialLifestyleQuestionnaire(),
  );
  const [drafts, setDrafts] = useState<Record<NumericQuestionnaireField, string>>(
    () => buildInitialDrafts(initialQuestionnaire ?? createInitialLifestyleQuestionnaire()),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<NumericQuestionnaireField, string>>
  >({});
  const [fieldWarnings, setFieldWarnings] = useState<
    Partial<Record<NumericQuestionnaireField, string>>
  >({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submittedEstimate, setSubmittedEstimate] =
    useState<QuestionnaireCarbonEstimate | null>(null);

  const carOccupantsVisible = isCarOccupantsVisible(questionnaire);
  const householdSizeVisible = isHouseholdSizeVisible(questionnaire);

  function handleNumericChange(field: NumericQuestionnaireField, raw: string) {
    setDrafts((prev) => ({ ...prev, [field]: raw }));
    setSaveError(null);

    if (raw.trim() === "") {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
      setFieldWarnings((prev) => ({ ...prev, [field]: undefined }));
      setQuestionnaire((prev) => {
        const next = updateQuestionnaireField(prev, field, skippedField<number>());
        if (field === "car_km_week" && !isCarOccupantsVisible(next)) {
          setDrafts((d) => ({ ...d, car_occupants_avg: "" }));
        }
        if (field === "electricity_kwh_month" && !isHouseholdSizeVisible(next)) {
          setDrafts((d) => ({ ...d, household_size: "" }));
        }
        return next;
      });
      return;
    }

    const result = validateNumericFieldInput(field, raw);
    if (!result.valid) {
      setFieldErrors((prev) => ({ ...prev, [field]: result.error }));
      setFieldWarnings((prev) => ({ ...prev, [field]: undefined }));
      return;
    }

    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setFieldWarnings((prev) => ({
      ...prev,
      [field]: result.outlierWarning ?? undefined,
    }));
    setQuestionnaire((prev) => {
      const next = updateQuestionnaireField(
        prev,
        field,
        answeredField<number>(result.value),
      );
      if (field === "car_km_week" && !isCarOccupantsVisible(next)) {
        setDrafts((d) => ({ ...d, car_occupants_avg: "" }));
        setFieldErrors((e) => ({ ...e, car_occupants_avg: undefined }));
        setFieldWarnings((w) => ({ ...w, car_occupants_avg: undefined }));
      }
      if (field === "electricity_kwh_month" && !isHouseholdSizeVisible(next)) {
        setDrafts((d) => ({ ...d, household_size: "" }));
        setFieldErrors((e) => ({ ...e, household_size: undefined }));
        setFieldWarnings((w) => ({ ...w, household_size: undefined }));
      }
      return next;
    });
  }

  function handleMarkTriState(
    field: NumericQuestionnaireField,
    status: "unknown" | "skipped",
  ) {
    Keyboard.dismiss();
    setDrafts((prev) => ({ ...prev, [field]: "" }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setFieldWarnings((prev) => ({ ...prev, [field]: undefined }));
    setQuestionnaire((prev) => {
      const nextVal =
        status === "unknown" ? unknownField<number>() : skippedField<number>();
      const next = updateQuestionnaireField(prev, field, nextVal);
      if (field === "car_km_week" && !isCarOccupantsVisible(next)) {
        setDrafts((d) => ({ ...d, car_occupants_avg: "" }));
        setFieldErrors((e) => ({ ...e, car_occupants_avg: undefined }));
      }
      if (field === "electricity_kwh_month" && !isHouseholdSizeVisible(next)) {
        setDrafts((d) => ({ ...d, household_size: "" }));
        setFieldErrors((e) => ({ ...e, household_size: undefined }));
      }
      return next;
    });
  }

  function getFieldsForStep(currentStep: FlowStep): NumericQuestionnaireField[] {
    if (currentStep === 1) {
      return carOccupantsVisible
        ? ["car_km_week", "bus_km_week", "train_km_week", "car_occupants_avg"]
        : ["car_km_week", "bus_km_week", "train_km_week"];
    }
    if (currentStep === 2) {
      return householdSizeVisible
        ? ["electricity_kwh_month", "household_size"]
        : ["electricity_kwh_month"];
    }
    if (currentStep === 3) {
      return ["beef_meals_week", "chicken_meals_week", "vegetarian_meals_week"];
    }
    if (currentStep === 4) {
      return ["clothing_items_month", "electronics_items_year"];
    }
    return [];
  }

  function validateStepFields(currentStep: FlowStep): boolean {
    const fields = getFieldsForStep(currentStep);
    let valid = true;
    for (const field of fields) {
      const raw = drafts[field];
      if (raw.trim() !== "") {
        const res = validateNumericFieldInput(field, raw);
        if (!res.valid) {
          setFieldErrors((prev) => ({ ...prev, [field]: res.error }));
          valid = false;
        }
      }
    }
    return valid;
  }

  function handleNext() {
    Keyboard.dismiss();
    if (!validateStepFields(step)) {
      return;
    }
    if (step < 6) {
      setStep((prev) => (prev + 1) as FlowStep);
    }
  }

  function handleBack() {
    Keyboard.dismiss();
    if (step === 0) {
      onExitBack();
      return;
    }
    if (step === 7) {
      setStep(6);
      return;
    }
    setStep((prev) => (prev - 1) as FlowStep);
  }

  async function handleSubmit() {
    Keyboard.dismiss();
    setSaveError(null);
    setSaving(true);
    try {
      await onSubmitComplete(questionnaire);
      setSubmittedEstimate(calculateQuestionnaireEstimate(questionnaire));
      setStep(7);
    } catch (err) {
      console.error("Could not save lifestyle questionnaire.", err);
      setSaveError("Your assessment could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const progressPct = step === 0 ? 10 : step >= 6 ? 100 : (step / 6) * 100;

  return (
    <View className="flex-1 bg-nova-cloud">
      <ScrollView
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 28,
        }}
      >
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            className="h-11 w-11 items-center justify-center rounded-full bg-white"
          >
            <ChevronLeft size={21} color={COLORS.night} />
          </Pressable>
          <Badge className="border-0 bg-nova-tint">
            <Text className="text-[11px] font-bold text-nova-violet">
              {step === 0
                ? "PRIVACY & INTRO"
                : step === 6
                  ? "REVIEW & EDIT"
                  : step === 7
                    ? "COMPLETE"
                    : `STEP 0${step} OF 05`}
            </Text>
          </Badge>
          <View className="w-11" />
        </View>

        <View className="mt-4 h-2 overflow-hidden rounded-full bg-nova-tint">
          <View
            className="h-full rounded-full bg-nova-violet"
            style={{ width: `${progressPct}%` }}
          />
        </View>

        {step === 0 ? (
          <View className="mt-8 flex-1 justify-between gap-6">
            <View className="gap-4">
              <Text className="text-[28px] font-extrabold leading-9 text-nova-night">
                Lifestyle Assessment
              </Text>
              <Text className="text-sm leading-6 text-nova-night/70">
                Answer 13 quick questions across transport, home electricity, food,
                purchases, and challenge preferences. Every field is optional—you can
                always choose{" "}
                <Text className="font-bold text-nova-night">I do not know</Text> or{" "}
                <Text className="font-bold text-nova-night">Skip</Text>.
              </Text>

              <View className="gap-3 rounded-2xl bg-white p-4">
                <View className="flex-row items-center gap-2">
                  <ShieldCheck size={18} color={COLORS.violet} />
                  <Text className="text-sm font-bold text-nova-night">
                    On-device privacy
                  </Text>
                </View>
                <Text className="text-xs leading-5 text-nova-night/65">
                  Your responses stay locally on this device in SQLite. Missing or
                  skipped answers are never silently converted into zeros.
                </Text>
              </View>

              <View className="gap-2 rounded-2xl bg-nova-tint p-4">
                <Text className="text-xs font-bold text-nova-violet">
                  PARTIAL ESTIMATE COVERAGE
                </Text>
                <Text className="text-xs leading-5 text-nova-night/75">
                  Transport and electricity inputs produce an indicative partial CO₂e
                  estimate when answered. Food, purchases, and preferences shape
                  challenge recommendations only.
                </Text>
              </View>
            </View>

            <Button
              onPress={() => setStep(1)}
              className="h-14 w-full flex-row justify-between rounded-2xl bg-nova-violet px-5"
              accessibilityRole="button"
            >
              <Text className="text-[15px] font-bold text-white">
                Start questionnaire
              </Text>
              <ArrowRight size={19} color={COLORS.white} />
            </Button>
          </View>
        ) : null}

        {step >= 1 && step <= 5 ? (
          <View className="mt-6 flex-1 justify-between gap-5">
            <View className="gap-4">
              <View>
                <Text className="text-[24px] font-extrabold text-nova-night">
                  {STEP_META[step as 1 | 2 | 3 | 4 | 5].title}
                </Text>
                <Text className="mt-1 text-xs leading-5 text-nova-night/65">
                  {STEP_META[step as 1 | 2 | 3 | 4 | 5].subtitle}
                </Text>
              </View>

              {step === 1 ? (
                <View className="gap-3">
                  <NumericQuestionCard
                    config={{
                      field: "car_km_week",
                      code: "Q1",
                      label: "Weekly car distance",
                      unit: "km/week",
                      helper: "Personal travel as driver or passenger.",
                      placeholder: "e.g. 40 (or 0 if none)",
                    }}
                    value={questionnaire.car_km_week}
                    draftText={drafts.car_km_week}
                    error={fieldErrors.car_km_week}
                    warning={fieldWarnings.car_km_week}
                    onChangeText={(t) => handleNumericChange("car_km_week", t)}
                    onSelectUnknown={() => handleMarkTriState("car_km_week", "unknown")}
                    onSelectSkip={() => handleMarkTriState("car_km_week", "skipped")}
                  />

                  {carOccupantsVisible ? (
                    <NumericQuestionCard
                      config={{
                        field: "car_occupants_avg",
                        code: "Q4",
                        label: "Average car occupants",
                        unit: "persons",
                        helper: "People usually in the car, including you (whole number ≥ 1).",
                        placeholder: "e.g. 1 or 2",
                      }}
                      value={questionnaire.car_occupants_avg}
                      draftText={drafts.car_occupants_avg}
                      error={fieldErrors.car_occupants_avg}
                      warning={fieldWarnings.car_occupants_avg}
                      onChangeText={(t) =>
                        handleNumericChange("car_occupants_avg", t)
                      }
                      onSelectUnknown={() =>
                        handleMarkTriState("car_occupants_avg", "unknown")
                      }
                      onSelectSkip={() =>
                        handleMarkTriState("car_occupants_avg", "skipped")
                      }
                    />
                  ) : null}

                  <NumericQuestionCard
                    config={{
                      field: "bus_km_week",
                      code: "Q2",
                      label: "Weekly bus distance",
                      unit: "km/week",
                      placeholder: "e.g. 20",
                    }}
                    value={questionnaire.bus_km_week}
                    draftText={drafts.bus_km_week}
                    error={fieldErrors.bus_km_week}
                    warning={fieldWarnings.bus_km_week}
                    onChangeText={(t) => handleNumericChange("bus_km_week", t)}
                    onSelectUnknown={() => handleMarkTriState("bus_km_week", "unknown")}
                    onSelectSkip={() => handleMarkTriState("bus_km_week", "skipped")}
                  />

                  <NumericQuestionCard
                    config={{
                      field: "train_km_week",
                      code: "Q3",
                      label: "Weekly train / rail distance",
                      unit: "km/week",
                      placeholder: "e.g. 30",
                    }}
                    value={questionnaire.train_km_week}
                    draftText={drafts.train_km_week}
                    error={fieldErrors.train_km_week}
                    warning={fieldWarnings.train_km_week}
                    onChangeText={(t) => handleNumericChange("train_km_week", t)}
                    onSelectUnknown={() => handleMarkTriState("train_km_week", "unknown")}
                    onSelectSkip={() => handleMarkTriState("train_km_week", "skipped")}
                  />
                </View>
              ) : null}

              {step === 2 ? (
                <View className="gap-3">
                  <NumericQuestionCard
                    config={{
                      field: "electricity_kwh_month",
                      code: "Q5",
                      label: "Monthly household electricity",
                      unit: "kWh/month",
                      helper: "Enter an estimate from a bill if available.",
                      placeholder: "e.g. 180",
                    }}
                    value={questionnaire.electricity_kwh_month}
                    draftText={drafts.electricity_kwh_month}
                    error={fieldErrors.electricity_kwh_month}
                    warning={fieldWarnings.electricity_kwh_month}
                    onChangeText={(t) =>
                      handleNumericChange("electricity_kwh_month", t)
                    }
                    onSelectUnknown={() =>
                      handleMarkTriState("electricity_kwh_month", "unknown")
                    }
                    onSelectSkip={() =>
                      handleMarkTriState("electricity_kwh_month", "skipped")
                    }
                  />

                  {householdSizeVisible ? (
                    <NumericQuestionCard
                      config={{
                        field: "household_size",
                        code: "Q6",
                        label: "Household size",
                        unit: "persons",
                        helper: "People sharing that household electricity use (whole number ≥ 1).",
                        placeholder: "e.g. 2",
                      }}
                      value={questionnaire.household_size}
                      draftText={drafts.household_size}
                      error={fieldErrors.household_size}
                      warning={fieldWarnings.household_size}
                      onChangeText={(t) => handleNumericChange("household_size", t)}
                      onSelectUnknown={() =>
                        handleMarkTriState("household_size", "unknown")
                      }
                      onSelectSkip={() =>
                        handleMarkTriState("household_size", "skipped")
                      }
                    />
                  ) : null}
                </View>
              ) : null}

              {step === 3 ? (
                <View className="gap-3">
                  <NumericQuestionCard
                    config={{
                      field: "beef_meals_week",
                      code: "Q7",
                      label: "Beef / lamb meals per week",
                      unit: "meals/week",
                      placeholder: "Whole number, e.g. 2",
                    }}
                    value={questionnaire.beef_meals_week}
                    draftText={drafts.beef_meals_week}
                    error={fieldErrors.beef_meals_week}
                    warning={fieldWarnings.beef_meals_week}
                    onChangeText={(t) => handleNumericChange("beef_meals_week", t)}
                    onSelectUnknown={() =>
                      handleMarkTriState("beef_meals_week", "unknown")
                    }
                    onSelectSkip={() =>
                      handleMarkTriState("beef_meals_week", "skipped")
                    }
                  />
                  <NumericQuestionCard
                    config={{
                      field: "chicken_meals_week",
                      code: "Q8",
                      label: "Chicken / poultry meals per week",
                      unit: "meals/week",
                      placeholder: "Whole number, e.g. 3",
                    }}
                    value={questionnaire.chicken_meals_week}
                    draftText={drafts.chicken_meals_week}
                    error={fieldErrors.chicken_meals_week}
                    warning={fieldWarnings.chicken_meals_week}
                    onChangeText={(t) =>
                      handleNumericChange("chicken_meals_week", t)
                    }
                    onSelectUnknown={() =>
                      handleMarkTriState("chicken_meals_week", "unknown")
                    }
                    onSelectSkip={() =>
                      handleMarkTriState("chicken_meals_week", "skipped")
                    }
                  />
                  <NumericQuestionCard
                    config={{
                      field: "vegetarian_meals_week",
                      code: "Q9",
                      label: "Vegetarian meals per week",
                      unit: "meals/week",
                      helper: "A meal without meat or fish.",
                      placeholder: "Whole number, e.g. 7",
                    }}
                    value={questionnaire.vegetarian_meals_week}
                    draftText={drafts.vegetarian_meals_week}
                    error={fieldErrors.vegetarian_meals_week}
                    warning={fieldWarnings.vegetarian_meals_week}
                    onChangeText={(t) =>
                      handleNumericChange("vegetarian_meals_week", t)
                    }
                    onSelectUnknown={() =>
                      handleMarkTriState("vegetarian_meals_week", "unknown")
                    }
                    onSelectSkip={() =>
                      handleMarkTriState("vegetarian_meals_week", "skipped")
                    }
                  />
                </View>
              ) : null}

              {step === 4 ? (
                <View className="gap-3">
                  <NumericQuestionCard
                    config={{
                      field: "clothing_items_month",
                      code: "Q10",
                      label: "New clothing items per month",
                      unit: "items/month",
                      helper: "New clothing items; exclude second-hand.",
                      placeholder: "Whole number, e.g. 1",
                    }}
                    value={questionnaire.clothing_items_month}
                    draftText={drafts.clothing_items_month}
                    error={fieldErrors.clothing_items_month}
                    warning={fieldWarnings.clothing_items_month}
                    onChangeText={(t) =>
                      handleNumericChange("clothing_items_month", t)
                    }
                    onSelectUnknown={() =>
                      handleMarkTriState("clothing_items_month", "unknown")
                    }
                    onSelectSkip={() =>
                      handleMarkTriState("clothing_items_month", "skipped")
                    }
                  />
                  <NumericQuestionCard
                    config={{
                      field: "electronics_items_year",
                      code: "Q11",
                      label: "New electronics items per year",
                      unit: "items/year",
                      helper: "e.g., phone, laptop, tablet; not accessories.",
                      placeholder: "Whole number, e.g. 0 or 1",
                    }}
                    value={questionnaire.electronics_items_year}
                    draftText={drafts.electronics_items_year}
                    error={fieldErrors.electronics_items_year}
                    warning={fieldWarnings.electronics_items_year}
                    onChangeText={(t) =>
                      handleNumericChange("electronics_items_year", t)
                    }
                    onSelectUnknown={() =>
                      handleMarkTriState("electronics_items_year", "unknown")
                    }
                    onSelectSkip={() =>
                      handleMarkTriState("electronics_items_year", "skipped")
                    }
                  />
                </View>
              ) : null}

              {step === 5 ? (
                <View className="gap-4">
                  <View className="gap-2 rounded-2xl bg-white p-4">
                    <Text className="text-[11px] font-bold tracking-[1.2px] text-nova-violet">
                      Q12 · CHALLENGE FOCUS
                    </Text>
                    <Text className="text-[15px] font-bold text-nova-night">
                      Which area would you prefer to focus on?
                    </Text>
                    <View className="mt-1 gap-2">
                      {PREFERRED_FOCUS_OPTIONS.map((option) => {
                        const selected =
                          questionnaire.preferred_focus.state === "answered" &&
                          questionnaire.preferred_focus.value === option;
                        return (
                          <Pressable
                            key={option}
                            onPress={() =>
                              setQuestionnaire((prev) =>
                                updateQuestionnaireField(
                                  prev,
                                  "preferred_focus",
                                  answeredField<PreferredFocus>(option),
                                ),
                              )
                            }
                            accessibilityRole="radio"
                            accessibilityState={{ checked: selected }}
                            className={cn(
                              "min-h-[44px] flex-row items-center justify-between rounded-xl border px-3",
                              selected
                                ? "border-nova-violet bg-nova-tint"
                                : "border-nova-night/10 bg-nova-cloud",
                            )}
                          >
                            <Text className="text-sm font-semibold text-nova-night">
                              {option}
                            </Text>
                            {selected ? (
                              <Check size={16} color={COLORS.violet} strokeWidth={3} />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                    <View className="mt-2 flex-row gap-2">
                      <Pressable
                        onPress={() =>
                          setQuestionnaire((prev) =>
                            updateQuestionnaireField(
                              prev,
                              "preferred_focus",
                              unknownField<PreferredFocus>(),
                            ),
                          )
                        }
                        accessibilityRole="button"
                        className={cn(
                          "min-h-[44px] flex-1 items-center justify-center rounded-xl border",
                          questionnaire.preferred_focus.state === "unknown"
                            ? "border-nova-violet bg-nova-tint"
                            : "border-nova-night/15 bg-nova-cloud",
                        )}
                      >
                        <Text className="text-xs font-bold text-nova-night/75">
                          I do not know
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          setQuestionnaire((prev) =>
                            updateQuestionnaireField(
                              prev,
                              "preferred_focus",
                              skippedField<PreferredFocus>(),
                            ),
                          )
                        }
                        accessibilityRole="button"
                        className={cn(
                          "min-h-[44px] flex-1 items-center justify-center rounded-xl border",
                          questionnaire.preferred_focus.state === "skipped"
                            ? "border-nova-violet bg-nova-tint"
                            : "border-nova-night/15 bg-nova-cloud",
                        )}
                      >
                        <Text className="text-xs font-bold text-nova-night/75">
                          Skip
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <View className="gap-2 rounded-2xl bg-white p-4">
                    <Text className="text-[11px] font-bold tracking-[1.2px] text-nova-violet">
                      Q13 · WEEKLY TIME BUDGET
                    </Text>
                    <Text className="text-[15px] font-bold text-nova-night">
                      How much time can you give challenges per week?
                    </Text>
                    <View className="mt-1 gap-2">
                      {TIME_BUDGET_OPTIONS.map((option) => {
                        const selected =
                          questionnaire.time_budget_band.state === "answered" &&
                          questionnaire.time_budget_band.value === option;
                        return (
                          <Pressable
                            key={option}
                            onPress={() =>
                              setQuestionnaire((prev) =>
                                updateQuestionnaireField(
                                  prev,
                                  "time_budget_band",
                                  answeredField<TimeBudgetBand>(option),
                                ),
                              )
                            }
                            accessibilityRole="radio"
                            accessibilityState={{ checked: selected }}
                            className={cn(
                              "min-h-[44px] flex-row items-center justify-between rounded-xl border px-3",
                              selected
                                ? "border-nova-violet bg-nova-tint"
                                : "border-nova-night/10 bg-nova-cloud",
                            )}
                          >
                            <Text className="text-sm font-semibold text-nova-night">
                              {option}
                            </Text>
                            {selected ? (
                              <Check size={16} color={COLORS.violet} strokeWidth={3} />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
              ) : null}
            </View>

            <View className="flex-row gap-3 pt-2">
              <Button
                variant="outline"
                onPress={handleBack}
                className="h-14 flex-1 rounded-2xl border-nova-night/15 bg-white"
              >
                <Text className="text-sm font-bold text-nova-night">Back</Text>
              </Button>
              <Button
                onPress={handleNext}
                className="h-14 flex-[2] flex-row justify-between rounded-2xl bg-nova-violet px-5"
              >
                <Text className="text-sm font-bold text-white">
                  {step === 5 ? "Review answers" : "Next"}
                </Text>
                <ArrowRight size={18} color={COLORS.white} />
              </Button>
            </View>
          </View>
        ) : null}

        {step === 6 ? (
          <View className="mt-6 flex-1 justify-between gap-5">
            <View className="gap-4">
              <View>
                <Text className="text-[24px] font-extrabold text-nova-night">
                  Review & Edit
                </Text>
                <Text className="mt-1 text-xs leading-5 text-nova-night/65">
                  Confirm your answers before saving. Unknown and skipped items stay
                  explicitly excluded.
                </Text>
              </View>

              {[
                {
                  editStep: 1 as FlowStep,
                  heading: "Transport",
                  rows: [
                    { label: "Q1 Car (km/week)", val: formatTriStateSummary(questionnaire.car_km_week, "km/week") },
                    ...(carOccupantsVisible
                      ? [{ label: "Q4 Car occupants", val: formatTriStateSummary(questionnaire.car_occupants_avg, "persons") }]
                      : []),
                    { label: "Q2 Bus (km/week)", val: formatTriStateSummary(questionnaire.bus_km_week, "km/week") },
                    { label: "Q3 Train (km/week)", val: formatTriStateSummary(questionnaire.train_km_week, "km/week") },
                  ],
                },
                {
                  editStep: 2 as FlowStep,
                  heading: "Household Electricity",
                  rows: [
                    { label: "Q5 Electricity", val: formatTriStateSummary(questionnaire.electricity_kwh_month, "kWh/month") },
                    ...(householdSizeVisible
                      ? [{ label: "Q6 Household size", val: formatTriStateSummary(questionnaire.household_size, "persons") }]
                      : []),
                  ],
                },
                {
                  editStep: 3 as FlowStep,
                  heading: "Food (Recommendations only)",
                  rows: [
                    { label: "Q7 Beef meals", val: formatTriStateSummary(questionnaire.beef_meals_week, "meals/week") },
                    { label: "Q8 Chicken meals", val: formatTriStateSummary(questionnaire.chicken_meals_week, "meals/week") },
                    { label: "Q9 Veg meals", val: formatTriStateSummary(questionnaire.vegetarian_meals_week, "meals/week") },
                  ],
                },
                {
                  editStep: 4 as FlowStep,
                  heading: "Consumer Purchases (Recommendations only)",
                  rows: [
                    { label: "Q10 New clothing", val: formatTriStateSummary(questionnaire.clothing_items_month, "items/month") },
                    { label: "Q11 Electronics", val: formatTriStateSummary(questionnaire.electronics_items_year, "items/year") },
                  ],
                },
                {
                  editStep: 5 as FlowStep,
                  heading: "Challenge Preferences",
                  rows: [
                    { label: "Q12 Focus", val: formatTriStateSummary(questionnaire.preferred_focus) },
                    { label: "Q13 Time budget", val: formatTriStateSummary(questionnaire.time_budget_band) },
                  ],
                },
              ].map((section) => (
                <View key={section.heading} className="gap-2 rounded-2xl bg-white p-4">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-bold uppercase tracking-wide text-nova-violet">
                      {section.heading}
                    </Text>
                    <Pressable
                      onPress={() => setStep(section.editStep)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${section.heading}`}
                      className="min-h-[44px] flex-row items-center gap-1 px-2"
                    >
                      <Edit3 size={14} color={COLORS.violet} />
                      <Text className="text-xs font-bold text-nova-violet">Edit</Text>
                    </Pressable>
                  </View>
                  {section.rows.map((row) => (
                    <View
                      key={row.label}
                      className="flex-row items-center justify-between border-t border-nova-night/5 py-2"
                    >
                      <Text className="text-xs text-nova-night/70">{row.label}</Text>
                      <Text className="text-xs font-bold text-nova-night">{row.val}</Text>
                    </View>
                  ))}
                </View>
              ))}

              {saveError ? (
                <View
                  accessibilityRole="alert"
                  className="flex-row items-center gap-2 rounded-xl bg-nova-coralTint p-3"
                >
                  <AlertCircle size={16} color={COLORS.night} />
                  <Text className="flex-1 text-xs font-semibold text-nova-night">
                    {saveError}
                  </Text>
                </View>
              ) : null}
            </View>

            <Button
              onPress={handleSubmit}
              disabled={saving}
              className="h-14 w-full flex-row justify-between rounded-2xl bg-nova-coral px-5"
            >
              <Text className="text-[15px] font-bold text-nova-night">
                {saving ? "Saving…" : "Submit assessment"}
              </Text>
              <ArrowRight size={19} color={COLORS.night} />
            </Button>
          </View>
        ) : null}

        {step === 7 && submittedEstimate ? (
          <View className="mt-6 flex-1 justify-between gap-5">
            <View className="gap-4">
              <Text className="text-[26px] font-extrabold text-nova-night">
                Assessment saved
              </Text>

              <View className="gap-2 rounded-2xl bg-white p-5">
                <Text className="text-[11px] font-bold tracking-[1.2px] text-nova-violet">
                  INDICATIVE CARBON SUMMARY
                </Text>
                <Text className="text-lg font-extrabold text-nova-night">
                  {submittedEstimate.message}
                </Text>
                {submittedEstimate.hasEstimate ? (
                  <View className="mt-2 gap-1">
                    {submittedEstimate.transportKgCo2ePerWeek !== null ? (
                      <Text className="text-xs text-nova-night/75">
                        Transport: {submittedEstimate.transportKgCo2ePerWeek.toFixed(2)} kg CO₂e/week
                      </Text>
                    ) : null}
                    {submittedEstimate.electricityKgCo2ePerWeek !== null ? (
                      <Text className="text-xs text-nova-night/75">
                        Electricity (per person):{" "}
                        {submittedEstimate.electricityKgCo2ePerWeek.toFixed(2)} kg CO₂e/week
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {submittedEstimate.excludedReasons.map((reason) => (
                  <Text key={reason} className="mt-1 text-xs text-nova-night/65">
                    • {reason}
                  </Text>
                ))}
              </View>

              <View className="flex-row items-start gap-3 rounded-2xl bg-nova-tint p-4">
                <Heart size={18} color={COLORS.violet} />
                <Text className="flex-1 text-xs leading-5 text-nova-night/80">
                  {submittedEstimate.coverageDisclaimer}
                </Text>
              </View>
            </View>

            <View className="gap-3">
              <Button
                onPress={onNavigateRecommendations}
                className="h-14 w-full flex-row justify-between rounded-2xl bg-nova-violet px-5"
              >
                <Text className="text-[15px] font-bold text-white">
                  View Smart Recommendations
                </Text>
                <ArrowRight size={19} color={COLORS.white} />
              </Button>
              <Button
                variant="outline"
                onPress={onNavigateHome}
                className="h-12 w-full rounded-2xl border-nova-night/15 bg-white"
              >
                <Text className="text-sm font-bold text-nova-night">
                  Go to Home Dashboard
                </Text>
              </Button>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
