import { useOnlineControls } from "@/store/useRecommendations";
import { useEffect, useState } from "react";
import {
  Image,
  Keyboard,
  Pressable as NativePressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  ReduceMotion,
} from "react-native-reanimated";
import Slider from "@react-native-community/slider";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle as SvgCircle } from "react-native-svg";
import {
  Activity,
  ArrowRight,
  Bike,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  CircleHelp,
  Clock3,
  Compass,
  Heart,
  Home,
  Search,
  Sparkles,
  SquareCheck,
  Star,
  Trophy,
  Utensils,
  X,
  Zap,
  ChartNoAxesColumn,
} from "lucide-react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { AnimalAvatar } from "@/components/nova/AnimalAvatar";
import {
  GreenPointsBalance,
  PendingReward,
  PointsHistoryList,
} from "@/components/nova/PointsWidgets";
import { cn } from "@/lib/utils";
import {
  CHALLENGES,
  formatChallengeTarget,
  type Challenge,
  type ChallengeCategory,
} from "@/lib/challenges";
import { homeQuests } from "@/lib/homeQuests";
import {
  CarbonDonut,
  CategoryBars,
  GermanyTrend,
  TransportElectricityComparisonChart,
} from "./CarbonCharts";
import { buildCarbonResultsViewModel } from "@/lib/carbonResultsViewModel";
import type { LifestyleQuestionnaireV2 } from "@/lib/questionnaireV2";
import { carbonChartData } from "@/lib/carbonCharts";
import { weeklyLabel, type WeeklyCarbon } from "@/lib/weeklyCarbon";
import type { ChallengeRecommendation } from "@/lib/recommendations";
import type { ChallengeActivity, ParticipationStatus } from "@/lib/domain";
import type { PointsTransaction } from "@/lib/points";
import { getDisplayProgress, getProgressPercent } from "@/lib/participation";
import type { AnonymousProfile } from "@/lib/anonymousProfile";
import type { UserProfile, UserSex } from "@/lib/userProfile";
import { validateUserProfileDraft } from "@/lib/userProfile";
import { BRAND_NAVY } from "@/lib/theme";
import { PrivacyControls } from "./PrivacyControls";
import { useExposureTracker } from "@/store/useExposureTracker";
import { useAppStore } from "@/store/useAppStore";
import type { ScreenId } from "@/store/useAppStore";

const COLORS = {
  night: "#12142E",
  card: "#23264D",
  muted: "#3A3D6B",
  violet: "#795BF3",
  tint: "#EDE9FE",
  coral: "#FF758A",
  coralTint: "#FEE2E2",
  gold: "#FFD46B",
  goldTint: "#FEF3C7",
  cyan: "#67D4F6",
  cloud: "#F6F4FB",
  white: "#FFFFFF",
  cream: "#FFF8E7",
  danger: "#FF758A",
};

const QUESTIONS = [
  {
    title: "How do you usually travel short distances?",
    options: ["Walk most of the time", "Ride a bicycle", "Public transport", "Car or ride-hailing"],
  },
  {
    title: "Which kind of meal feels right for you?",
    options: ["Mostly plant-forward", "A mix of everything", "I like trying new recipes", "I keep meals simple"],
  },
  {
    title: "What would you like to improve at home?",
    options: ["Switching off unused devices", "Using less single-use packaging", "Making a small daily habit", "Not sure yet"],
  },
  {
    title: "How much time can you give a quest?",
    options: ["A few minutes a day", "One or two actions a week", "I enjoy a bigger challenge", "Let me explore first"],
  },
];

const CATEGORIES = ["All", "Mobility", "Food", "Energy", "Waste"];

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

function BrandMark({ dark = false }: { dark?: boolean }) {
  return (
    <View className="flex-row items-center gap-3">
      <Image
        source={require("../../assets/icon.png")}
        style={{ width: 44, height: 44, borderRadius: 12 }}
        resizeMode="cover"
        accessibilityLabel="GreenQuest footprint and leaf logo"
      />
      <View>
        <Text className={`text-xs font-bold tracking-[3px] ${dark ? "text-white/60" : "text-nova-night/55"}`}>
          GREENQUEST
        </Text>
        <Text className={`text-lg font-extrabold tracking-[2px] ${dark ? "text-white" : "text-nova-night"}`}>
          NOVA
        </Text>
      </View>
    </View>
  );
}

function ProfileAvatar({
  profile,
  animal,
  size,
}: {
  profile: UserProfile;
  animal: AnonymousProfile["avatarId"];
  size: number;
}) {
  return profile.photoDataUri ? (
    <Image
      source={{ uri: profile.photoDataUri }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      resizeMode="cover"
      accessibilityLabel={`${profile.name ?? "User"} profile picture`}
    />
  ) : (
    <AnimalAvatar animal={animal} size={size} />
  );
}

function GlassSurface({
  enabled,
  className,
  fallbackClassName,
  children,
}: {
  enabled: boolean;
  className: string;
  fallbackClassName: string;
  children: React.ReactNode;
}) {
  if (!enabled) {
    return <View className={fallbackClassName}>{children}</View>;
  }

  return (
    <View
      className={`relative overflow-hidden rounded-xl border ${className}`}
      style={{
        borderColor: "rgba(255,255,255,0.28)",
        backgroundColor: "rgba(255,255,255,0.07)",
      }}
    >
      <BlurView
        intensity={12}
        tint="default"
        blurMethod="dimezisBlurViewSdk31Plus"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <View className="relative">{children}</View>
    </View>
  );
}

function Eyebrow({
  children,
  dark = false,
}: {
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <Text
      className={`text-[11px] font-bold tracking-[1.4px] ${
        dark ? "text-white/55" : "text-nova-night/50"
      }`}
    >
      {children}
    </Text>
  );
}

function PrimaryCta({
  label,
  onPress,
  tone = "violet",
  disabled = false,
  horizontalPadding = "px-4",
}: {
  label: string;
  onPress: () => void;
  tone?: "violet" | "coral" | "night" | "light";
  disabled?: boolean;
  horizontalPadding?: "px-4" | "px-6";
}) {
  const toneClass = {
    violet: "bg-nova-violet",
    coral: "bg-nova-coral",
    night: "bg-nova-night",
    light: "bg-nova-cloud",
  }[tone];
  const arrowColor =
    tone === "light"
      ? COLORS.white
      : tone === "night"
        ? COLORS.white
        : tone === "coral"
          ? COLORS.coral
          : COLORS.white;

  return (
    <Button
      onPress={onPress}
      disabled={disabled}
      className={`h-14 w-full flex-row justify-between rounded-2xl ${horizontalPadding} ${toneClass}`}
      accessibilityRole="button"
    >
      <View className="relative z-10 flex-1 flex-row items-center justify-between">
        <Text
          className={`text-[15px] font-bold ${
            tone === "light" || tone === "coral"
              ? "text-nova-night"
              : "text-white"
          }`}
        >
          {label}
        </Text>
        <View
          className={`h-9 w-9 items-center justify-center rounded-full ${
            tone === "light"
              ? "bg-nova-night"
              : tone === "coral"
                ? "bg-white"
                : "bg-white/25"
          }`}
        >
          <ArrowRight size={19} color={arrowColor} strokeWidth={2.5} />
        </View>
      </View>
    </Button>
  );
}

export function BottomNav({
  screen,
  dark,
  navigate,
}: {
  screen: ScreenId;
  dark: boolean;
  navigate: (screen: ScreenId) => void;
}) {
  const activeTab =
    screen === "home"
      ? "home"
      : screen === "active" || screen === "completed"
        ? "active"
        : screen === "insights"
          ? "insights"
          : "explore";
  const tabs = [
    { id: "home", label: "Home", icon: Home, route: "home" as const },
    { id: "explore", label: "Explore", icon: Compass, route: "recommendations" as const },
    { id: "active", label: "Active", icon: SquareCheck, route: "active" as const },
    { id: "insights", label: "Impact", icon: ChartNoAxesColumn, route: "insights" as const },
  ];

  return (
    <View
      className={`flex-row items-center justify-around border-t px-2 pb-1 pt-2 ${
        dark ? "border-white/10 bg-nova-night" : "border-nova-night/5 bg-white"
      }`}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const selected = tab.id === activeTab;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab.label}
            onPress={() => navigate(tab.route)}
            className={`min-w-[72px] items-center gap-1 rounded-full px-3 py-2 ${
              selected
                ? dark
                  ? "bg-nova-muted"
                  : "bg-nova-tint"
                : "bg-transparent"
            }`}
          >
            <Icon
              size={19}
              color={
                selected
                  ? dark
                    ? COLORS.gold
                    : COLORS.violet
                  : dark
                    ? "#D2CDEC"
                    : COLORS.muted
              }
              strokeWidth={selected ? 2.4 : 2}
            />
            <Text
              className={`text-[10px] font-semibold ${
                selected
                  ? dark
                    ? "text-white"
                    : "text-nova-violet"
                  : dark
                    ? "text-white/60"
                    : "text-nova-night/55"
              }`}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function OrbitHero() {
  return (
    <View className="h-[270px] w-full items-center justify-center">
      <View className="absolute h-[228px] w-[228px] rounded-full border border-nova-coral/30" />
      <View className="absolute h-[188px] w-[188px] rounded-full border border-nova-gold/40" />
      <Image
        source={require("../../assets/icon.png")}
        style={{ width: 174, height: 174, borderRadius: 36 }}
        resizeMode="cover"
        accessibilityLabel="GreenQuest footprint, leaf, and medal logo"
      />
      <Sparkles className="absolute right-[42px] top-[35px]" size={20} color={COLORS.gold} />
      <Sparkles className="absolute bottom-[39px] left-[42px]" size={16} color={COLORS.cyan} />
    </View>
  );
}

export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  return (
    <View className="flex-1 justify-between bg-nova-night px-6 pb-4 pt-5">
      <View className="flex-row items-center justify-between">
        <BrandMark dark />
        <Badge className="border-white/10 bg-nova-card px-3 py-1">
          <Text className="text-[10px] font-bold tracking-wide text-white/75">PLAY WITH PURPOSE</Text>
        </Badge>
      </View>

      <OrbitHero />

      <View className="gap-4">
        <Eyebrow dark>THE PLANET IS YOUR PLAYGROUND</Eyebrow>
        <Text className="text-[38px] font-extrabold leading-[43px] text-white">
          Small quests.{"\n"}
          <Text className="text-nova-gold">Better habits.</Text>
        </Text>
        <Text className="max-w-[310px] text-base leading-6 text-white/70">
          A playful way to build better habits. Take on missions, track what you do, and explore your progress.
        </Text>
        <PrimaryCta label="Begin your journey" tone="coral" onPress={onStart} />
        <Text className="text-center text-[10px] font-semibold tracking-[1px] text-white/40">
          NO ACCOUNT NEEDED · YOUR PROGRESS STAYS LOCAL
        </Text>
      </View>
    </View>
  );
}

const SEX_OPTIONS: { value: UserSex; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export function UserProfileScreen({
  profile,
  animalAvatar,
  initialSetup = false,
  onBack,
  onAssessment,
  onPickPhoto,
  onSave,
}: {
  profile: UserProfile;
  animalAvatar: AnonymousProfile["avatarId"];
  initialSetup?: boolean;
  onBack?: () => void;
  onAssessment?: () => void;
  onPickPhoto: () => Promise<string | null>;
  onSave: (profile: UserProfile) => Promise<void>;
}) {
  const [name, setName] = useState(profile.name ?? "");
  const [age, setAge] = useState(profile.age?.toString() ?? "");
  const [sex, setSex] = useState<UserSex | null>(profile.sex);
  const [photoDataUri, setPhotoDataUri] = useState(profile.photoDataUri);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"name" | "age" | "sex", string>>
  >({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!toastMessage) return;
    const timeout = setTimeout(() => setToastMessage(null), 3000);
    return () => clearTimeout(timeout);
  }, [toastMessage]);

  async function choosePhoto() {
    setError(null);
    try {
      const selectedPhoto = await onPickPhoto();
      if (selectedPhoto) {
        setPhotoDataUri(selectedPhoto);
      }
    } catch (photoError) {
      console.error("Could not select the profile picture.", photoError);
      setError(
        photoError instanceof Error
          ? photoError.message
          : "The profile picture could not be selected.",
      );
    }
  }

  async function submit() {
    const result = validateUserProfileDraft({
      name,
      age,
      sex,
      photoDataUri,
    });
    if (!result.valid) {
      setFieldErrors(result.errors);
      if (result.errors.name || result.errors.age) {
        Keyboard.dismiss();
        setToastMessage(
          result.errors.name && result.errors.age
            ? "Please enter your name and choose your age before continuing."
            : result.errors.name
              ? "Please enter your name before continuing."
              : "Please choose your age before continuing.",
        );
      }
      return;
    }

    setFieldErrors({});
    setError(null);
    setSaving(true);
    try {
      await onSave(result.value);
    } catch (saveError) {
      console.error("Could not save the user profile.", saveError);
      setError(
        saveError instanceof Error
          ? saveError.message
          : "The profile could not be saved.",
      );
      setSaving(false);
    }
  }

  return (
    <View
      className="flex-1"
      style={{ backgroundColor: initialSetup ? BRAND_NAVY : COLORS.cloud }}
    >
      <ScrollView
        className="flex-1"
        style={{ backgroundColor: "transparent" }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 28,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
      <View className="flex-row items-center justify-between">
        {initialSetup ? (
          <BrandMark dark={initialSetup} />
        ) : (
          <>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              className="h-10 w-10 items-center justify-center rounded-full bg-white"
            >
              <ChevronLeft size={21} color={COLORS.night} />
            </Pressable>
            <BrandMark />
          </>
        )}
      </View>

      <View className="mt-7 gap-2">
        <Eyebrow dark={initialSetup}>
          {initialSetup ? "YOUR GREENQUEST PROFILE" : "PROFILE SETTINGS"}
        </Eyebrow>
        <Text
          className={`text-[29px] font-extrabold leading-9 ${
            initialSetup ? "text-white" : "text-nova-night"
          }`}
        >
          {initialSetup ? "Let’s get to know you." : "Your profile"}
        </Text>
        <Text
          className={`text-sm leading-5 ${
            initialSetup ? "text-white/75" : "text-nova-night/60"
          }`}
        >
          Add your details and a picture. You can update them whenever you like.
        </Text>
      </View>

      <View className="mt-6 items-center">
        <View className="relative">
          <ProfileAvatar
            profile={{ ...profile, photoDataUri }}
            animal={animalAvatar}
            size={104}
          />
          <Pressable
            onPress={choosePhoto}
            accessibilityRole="button"
            accessibilityLabel="Upload or update profile picture"
            className={`absolute bottom-0 right-0 h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 ${
              initialSetup
                ? "border-white bg-nova-violet"
                : "border-nova-cloud bg-nova-violet"
            }`}
          >
            <View className="relative z-10">
              <Camera
                size={17}
                color={initialSetup ? COLORS.night : COLORS.white}
              />
            </View>
          </Pressable>
        </View>
        <Pressable
          onPress={choosePhoto}
          accessibilityRole="button"
          className="mt-2 px-3 py-1"
        >
          <Text
            className={`text-xs font-bold ${
              initialSetup ? "text-white" : "text-nova-violet"
            }`}
          >
            {photoDataUri ? "Change profile picture" : "Upload a profile picture"}
          </Text>
        </Pressable>
        {photoDataUri ? (
          <Pressable
            onPress={() => setPhotoDataUri(null)}
            accessibilityRole="button"
              className="px-3 py-1"
          >
            <Text
              className={`text-xs font-semibold ${
                initialSetup ? "text-white/75" : "text-nova-night/55"
              }`}
            >
              Use animal avatar instead
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View className="mt-5 gap-4">
        <View>
          <Text
            className={`mb-2 text-sm font-bold ${
              initialSetup ? "text-white" : "text-nova-night"
            }`}
          >
            Name
          </Text>
          <GlassSurface
            enabled={false}
            className="rounded-xl"
            fallbackClassName="rounded-xl border border-nova-night/10 bg-white"
          >
            <TextInput
              value={name}
              onChangeText={(value) => {
                setName(value);
                setFieldErrors((current) => ({ ...current, name: undefined }));
              }}
              autoCapitalize="words"
              autoComplete="name"
              maxLength={60}
              accessibilityLabel="Your name"
              placeholder="Enter your name"
              placeholderTextColor={COLORS.muted}
              selectionColor={COLORS.violet}
              className="h-12 w-full px-4 text-base text-nova-night"
            />
          </GlassSurface>
          {fieldErrors.name ? (
            <Text
              className={`mt-1 text-xs font-semibold ${
                initialSetup ? "text-white" : "text-nova-danger"
              }`}
            >
              {fieldErrors.name}
            </Text>
          ) : null}
        </View>

        <View>
          <Text
            className={`mb-2 text-sm font-bold ${
              initialSetup ? "text-white" : "text-nova-night"
            }`}
          >
            Age
          </Text>
          <GlassSurface
            enabled={false}
            className="rounded-xl px-4 py-3"
            fallbackClassName="rounded-xl border border-nova-night/10 bg-white px-4 py-3"
          >
            <View className="flex-row items-baseline justify-between">
              <Text
                accessibilityLabel="Selected age"
                className="text-lg font-bold text-nova-night"
              >
                {age ? `${age} years` : "Select your age"}
              </Text>
              <Text
                className="text-[10px] font-semibold text-nova-night/50"
              >
                1–120
              </Text>
            </View>
            <Slider
              accessibilityLabel="Your age"
              accessibilityUnits="years"
              minimumValue={1}
              maximumValue={120}
              step={1}
              value={age ? Number(age) : 18}
              minimumTrackTintColor={COLORS.violet}
              maximumTrackTintColor="#DDD9F0"
              thumbTintColor={COLORS.violet}
              style={{ width: "100%", height: 36 }}
              onValueChange={(value) => {
                setAge(String(Math.round(value)));
                setFieldErrors((current) => ({ ...current, age: undefined }));
              }}
            />
            <View className="flex-row justify-between">
              <Text
                className="text-[10px] text-nova-night/50"
              >
                1 year
              </Text>
              <Text
                className="text-[10px] text-nova-night/50"
              >
                120 years
              </Text>
            </View>
          </GlassSurface>
          {fieldErrors.age ? (
            <Text
              className={`mt-1 text-xs font-semibold ${
                initialSetup ? "text-white" : "text-nova-danger"
              }`}
            >
              {fieldErrors.age}
            </Text>
          ) : null}
        </View>

        <View>
          <Text
            className={`mb-2 text-sm font-bold ${
              initialSetup ? "text-white" : "text-nova-night"
            }`}
          >
            Sex
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {SEX_OPTIONS.map((option) => {
              const selected = sex === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    setSex(option.value);
                    setFieldErrors((current) => ({ ...current, sex: undefined }));
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  className={`min-h-11 flex-1 items-center justify-center rounded-xl border px-3 ${
                    selected
                      ? "border-nova-violet bg-white"
                      : "border-nova-night/10 bg-white"
                  }`}
                  style={{ minWidth: "46%" }}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      selected ? "text-nova-violet" : "text-nova-night/70"
                    }`}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {fieldErrors.sex ? (
            <Text
              className={`mt-1 text-xs font-semibold ${
                initialSetup ? "text-white" : "text-nova-danger"
              }`}
            >
              {fieldErrors.sex}
            </Text>
          ) : null}
        </View>
      </View>

      <GlassSurface
        enabled={initialSetup}
        className="mt-5 rounded-2xl p-4"
        fallbackClassName="mt-5 rounded-2xl bg-nova-tint p-4"
      >
        <Text
          className={`text-xs leading-5 ${
            initialSetup ? "text-white/90" : "text-nova-night/65"
          }`}
        >
          Your name, age, sex, and profile picture are stored on this device only.
          You can choose “Prefer not to say” for sex.
        </Text>
      </GlassSurface>

      {error ? (
        <Text
          className={`mt-3 text-center text-xs font-semibold ${
            initialSetup ? "text-white" : "text-nova-danger"
          }`}
        >
          {error}
        </Text>
      ) : null}

      <View className="mx-1 mb-2 mt-auto pt-6">
        {onAssessment && (
          <Pressable onPress={onAssessment} accessibilityRole="button"
            className="mb-3 min-h-12 items-center justify-center rounded-2xl bg-nova-tint p-3">
            <Text className="font-bold text-violet-900">Lifestyle assessment</Text>
          </Pressable>
        )}
        <PrimaryCta
          label={saving ? "Saving profile…" : initialSetup ? "Save and continue" : "Save changes"}
          onPress={submit}
          tone={initialSetup ? "coral" : "violet"}
          horizontalPadding={initialSetup ? "px-6" : undefined}
          disabled={saving}
        />
        {!initialSetup && <PrivacyControls />}
      </View>
      </ScrollView>
      {toastMessage ? (
        <View
          pointerEvents="box-none"
          className="absolute left-0 right-0 top-4 z-50 items-center px-4 md:items-end md:pr-6"
        >
          <Animated.View
            entering={FadeInDown.duration(220).reduceMotion(ReduceMotion.System)}
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            className="w-full max-w-[420px] flex-row overflow-hidden rounded-xl border border-nova-night/10 bg-white shadow-xl"
          >
            <View className="w-1.5 bg-nova-coral" />
            <View className="ml-3 mt-3 h-7 w-7 items-center justify-center rounded-full bg-nova-coral/15">
              <CircleHelp size={16} color={COLORS.coral} />
            </View>
            <View className="flex-1 py-3 pl-3">
              <Text className="text-sm font-bold text-nova-night">
                Details required
              </Text>
              <Text className="mt-1 text-xs leading-4 text-nova-night/70">
                {toastMessage}
              </Text>
            </View>
            <Pressable
              onPress={() => setToastMessage(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification"
              className="mr-2 mt-2 h-8 w-8 items-center justify-center rounded-full"
            >
              <X size={15} color={COLORS.night} />
            </Pressable>
          </Animated.View>
          </View>
      ) : null}
    </View>
  );
}

export function AssessmentScreen({
  step,
  answer,
  error,
  onBack,
  onChoose,
  onNext,
}: {
  step: number;
  answer?: string;
  error?: string | null;
  onBack: () => void;
  onChoose: (answer: string) => void;
  onNext: () => void;
}) {
  const question = QUESTIONS[step];
  const progress = ((step + 1) / QUESTIONS.length) * 100;

  return (
    <View className="flex-1 bg-nova-cloud">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 }}
      >
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            className="h-10 w-10 items-center justify-center rounded-full bg-white"
          >
            <ChevronLeft size={21} color={COLORS.night} />
          </Pressable>
          <BrandMark />
          <View className="w-10" />
        </View>

        <View className="mt-9 gap-3">
          <View className="flex-row items-center justify-between">
            <Eyebrow>YOUR QUEST PROFILE</Eyebrow>
            <Text className="text-xs font-bold text-nova-violet">
              {String(step + 1).padStart(2, "0")} / 04
            </Text>
          </View>
          <View className="h-2 overflow-hidden rounded-full bg-nova-tint">
            <View
              className="h-full rounded-full bg-nova-violet"
              style={{ width: `${progress}%` }}
            />
          </View>
          <Text className="pt-4 text-[29px] font-extrabold leading-9 text-nova-night">
            Tell us a little{"\n"}about your routine.
          </Text>
          <Text className="text-sm leading-5 text-nova-night/60">
            A few quick answers help us find challenges that fit your daily life.
          </Text>
        </View>

        <View className="mt-8 gap-4">
          <Eyebrow>QUESTION {String(step + 1).padStart(2, "0")} OF 04</Eyebrow>
          <Text className="text-[21px] font-bold leading-7 text-nova-night">
            {question.title}
          </Text>

          <View className="gap-3 pt-1">
            {question.options.map((option, index) => {
              const selected = answer === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => onChoose(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  className={`min-h-[64px] flex-row items-center gap-3 rounded-2xl border-2 px-4 ${
                    selected
                      ? "border-nova-violet bg-nova-tint"
                      : "border-transparent bg-white"
                  }`}
                >
                  <View
                    className={`h-8 w-8 items-center justify-center rounded-full ${
                      selected ? "bg-nova-violet" : "bg-nova-cloud"
                    }`}
                  >
                    <Text className={`text-xs font-bold ${selected ? "text-white" : "text-nova-night/50"}`}>
                      0{index + 1}
                    </Text>
                  </View>
                  <Text className="flex-1 text-[14px] font-semibold text-nova-night">
                    {option}
                  </Text>
                  {selected ? (
                    <View className="h-6 w-6 items-center justify-center rounded-full bg-nova-violet">
                      <Check size={14} color={COLORS.white} strokeWidth={3} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        <View className="mt-auto gap-4 pt-8">
          {error ? (
            <Text className="text-center text-xs font-semibold text-nova-danger">
              {error}
            </Text>
          ) : null}
          <View className="flex-row items-center gap-3 rounded-2xl bg-white px-4 py-3">
            <Heart size={18} color={COLORS.violet} />
            <Text className="flex-1 text-xs leading-4 text-nova-night/65">
              Your answers stay on this device and can be changed anytime.
            </Text>
          </View>
          <PrimaryCta
            label={step === QUESTIONS.length - 1 ? "Continue to activity input" : "Next question"}
            onPress={onNext}
            disabled={!answer}
          />
        </View>
      </ScrollView>
    </View>
  );
}

export function HomeScreen({
  activeChallenge,
  progress,
  completedCount,
  greenPoints,
  pointsTransactions,
  anonymousProfile,
  userProfile,
  roundMessage,
  recommendations,
  onContinue,
  onOpenChallenge,
  onReview,
  onLibrary,
  onRecommendations,
  onOpenProfile,
}: {
  activeChallenge: Challenge | null;
  progress: number;
  completedCount: number;
  greenPoints: number;
  /** Recorded GreenPoints awards; the latest three are shown. */
  pointsTransactions: readonly PointsTransaction[];
  anonymousProfile: AnonymousProfile;
  userProfile: UserProfile;
  roundMessage?: string;
  recommendations: ChallengeRecommendation[];
  onContinue: () => void;
  onOpenChallenge: (id: string) => void;
  onReview: () => void;
  onLibrary: () => void;
  onRecommendations: () => void;
  onOpenProfile: () => void;
}) {
  const exposure = useExposureTracker();
  const { challenge, suggestions: secondary, showRecommendations } = homeQuests(activeChallenge, recommendations);
  // An active quest occupies the hero card. Keep all offered actions accessible.
  const suggestions = activeChallenge ? recommendations : secondary;
  const completion = activeChallenge
    ? Math.round((progress / activeChallenge.targetCount) * 100)
    : 0;
  const onFeaturePress = activeChallenge
    ? onContinue
    : () => challenge && onOpenChallenge(challenge.id);

  return (
    <ScrollView
      {...exposure.viewport}
      className="flex-1 bg-nova-cloud"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-center justify-between">
        <BrandMark />
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
          className="max-w-[164px] flex-row items-center gap-2 rounded-full bg-nova-night py-1.5 pl-1.5 pr-3"
        >
          <ProfileAvatar
            profile={userProfile}
            animal={anonymousProfile.avatarId}
            size={38}
          />
          <View className="min-w-0 flex-1">
            <Text className="text-[10px] font-bold text-white" numberOfLines={1}>
              {userProfile.name?.trim() || anonymousProfile.displayName}
            </Text>
            <Text className="mt-0.5 text-[9px] text-white/60" numberOfLines={1}>
              {greenPoints} GreenPoints
            </Text>
        </View>
        </Pressable>
      </View>

      <View className="mt-4">
        <Eyebrow>WELCOME, EXPLORER</Eyebrow>
        <Text className="mt-1 text-[26px] font-extrabold text-nova-night">
          Make today count.
        </Text>
      </View>

      {challenge && <View ref={exposure.track(activeChallenge ? undefined : recommendations[0])} className="mt-5" style={{ borderRadius: 24, overflow: "hidden" }}>
        <LinearGradient
          colors={[COLORS.violet, "#5A43C5"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 24, overflow: "hidden", padding: 20 }}
        >
          <View className="flex-row items-start justify-between">
            <View className="flex-1 pr-3">
              <Badge className="self-start border-0 bg-nova-night/25 px-3 py-1">
                <Text className="text-[9px] font-bold tracking-[0.8px] text-white">
                  {activeChallenge ? "ACTIVE QUEST" : "SUGGESTED QUEST"} · {challenge.category.toUpperCase()}
                </Text>
              </Badge>
              <Text className="mt-4 text-[24px] font-extrabold leading-[28px] text-white" numberOfLines={2}>
                {challenge.title}
              </Text>
              {challenge.variantId && <Text className="mt-2 text-sm text-white">{challenge.difficulty} · {challenge.mission}</Text>}
              <Text className="mt-2 text-xs font-medium text-white/75">
                {activeChallenge
                  ? `${progress} of ${formatChallengeTarget(challenge)} logged`
                  : recommendations[0]?.reason}
              </Text>
            </View>
            <View className="mt-1 h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-white/15">
              <ChallengeIcon category={challenge.category} color={COLORS.white} size={30} />
            </View>
          </View>

          <View className="mt-5 flex-row items-center justify-between">
            <Text className="text-[10px] font-bold tracking-[0.8px] text-white/65">
              {activeChallenge ? "QUEST PROGRESS" : "QUEST GOAL"}
            </Text>
            <Text className="text-xs font-bold text-white">
              {activeChallenge ? `${progress}/${challenge.targetCount}` : formatChallengeTarget(challenge)}
            </Text>
          </View>
          <View className="mt-2 h-2.5 overflow-hidden rounded-full bg-nova-night/20">
            <View
              className="h-full rounded-full bg-nova-gold"
              style={{ width: `${completion}%` }}
            />
          </View>
          <Pressable
            onPress={onFeaturePress}
            accessibilityRole="button"
            className="mt-5 h-12 w-full flex-row items-center justify-between rounded-2xl bg-white pl-4 pr-1.5"
          >
            <Text className="text-sm font-bold text-nova-violet">
              {activeChallenge ? "Continue quest" : "View quest details"}
            </Text>
            <View className="h-9 w-9 items-center justify-center rounded-full bg-nova-tint">
              <ArrowRight size={16} color={COLORS.violet} />
            </View>
          </Pressable>
        </LinearGradient>
      </View>}
      {showRecommendations && roundMessage && <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-nova-night">{roundMessage}</Text>}
      {!showRecommendations && <NoMatches message={roundMessage} onReview={onReview} />}
      <View className="mt-3 gap-1">
        {showRecommendations && (
          <PrimaryCta label="View Recommendations" tone="violet" onPress={onRecommendations} />
        )}
        <Pressable onPress={onLibrary} accessibilityRole="button" className="min-h-12 items-center justify-center">
          <Text className="font-bold text-nova-violet">Browse All Quests</Text>
        </Pressable>
      </View>

      <View className="mt-6">
        <View className="mb-3 flex-row items-center justify-between">
          <View>
            <Eyebrow>YOUR MOMENTUM</Eyebrow>
            <Text className="mt-1 text-[17px] font-bold text-nova-night">
              Small wins add up
            </Text>
          </View>
          <Text className="text-[10px] font-medium text-nova-night/45">YOUR ACTIVITY</Text>
        </View>
        <View className="flex-row gap-3">
          {[
            { number: String(completedCount).padStart(2, "0"), label: "COMPLETED", icon: CheckCircle2, color: COLORS.violet },
            { number: activeChallenge ? "01" : "00", label: "ACTIVE", icon: Activity, color: COLORS.coral },
            { number: String(greenPoints), label: "GREENPOINTS", icon: Star, color: COLORS.gold },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Card
                key={stat.label}
                className="min-h-[100px] flex-1 items-start justify-between rounded-2xl border-0 bg-white p-3 shadow-sm"
              >
                <Icon size={16} color={stat.color} />
                <Text className="text-[21px] font-extrabold text-nova-night">{stat.number}</Text>
                <Text className="text-[8px] font-bold tracking-[0.7px] text-nova-night/45">
                  {stat.label}
                </Text>
              </Card>
            );
          })}
        </View>
      </View>

      <View className="mt-6">
        <PointsHistoryList transactions={pointsTransactions} limit={3} />
      </View>

      {suggestions.length > 0 && <View className="mt-6">
        <View className="mb-3 flex-row items-end justify-between">
          <View>
            <Eyebrow>MADE FOR YOUR LIFESTYLE</Eyebrow>
            <Text className="mt-1 text-[17px] font-bold text-nova-night">Find your next quest</Text>
          </View>
        </View>
        <View className="flex-row flex-wrap gap-3">
          {suggestions.map(({ challenge: suggestion, reason }, index) => (
            <Pressable
              ref={exposure.track(suggestions[index])}
              key={suggestion.id}
              onPress={() => onOpenChallenge(suggestion.id)}
              accessibilityRole="button"
              className="min-h-[126px] min-w-[45%] flex-1 rounded-2xl bg-white p-4"
            >
              <View className="flex-row items-center justify-between">
                <Badge className="border-0 bg-nova-tint">
                  <Text className="text-[9px] font-bold text-nova-violet">
                    {suggestion.difficulty.toUpperCase()} · {suggestion.variantId ? "TODAY" : suggestion.durationDays + " DAYS"}
                  </Text>
                </Badge>
                <View
                  className="h-7 w-7 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: `${suggestion.category === "Food" ? COLORS.coral : COLORS.cyan}25`,
                  }}
                >
                  <Sparkles
                    size={14}
                    color={suggestion.category === "Food" ? COLORS.coral : COLORS.cyan}
                  />
                </View>
              </View>
              <ChallengeIcon
                category={suggestion.category}
                color={suggestion.category === "Food" ? COLORS.coral : COLORS.violet}
                size={21}
              />
              <Text className="mt-2 text-sm font-bold text-nova-night" numberOfLines={1}>
                {suggestion.title}
              </Text>
              <Text className="mt-1 text-xs text-nova-night/80">
                {suggestion.variantId && suggestion.mission + " "}{reason}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>}
    </ScrollView>
  );
}

function NoMatches({ onReview, message }: { onReview: () => void; message?: string }) {
  return (
    <View className="mt-5 gap-4 rounded-3xl bg-white p-5">
      <Text accessibilityRole="header" className="text-xl font-bold text-nova-night">
        {message ? "Today’s round" : "No new matches right now"}
      </Text>
      <Text className="text-nova-muted">
        {message ?? "We couldn’t match an available challenge to your answers today. Review your time, preferences and what’s practical for you, or check back tomorrow."}
      </Text>
      <PrimaryCta label="Review assessment" onPress={onReview} />
    </View>
  );
}

export function RecommendationsScreen({
  roundMessage,
  recommendations,
  onOpenDetails,
  onReview,
  onLibrary,
}: {
  roundMessage?: string;
  recommendations: ChallengeRecommendation[];
  onOpenDetails: (id: string) => void;
  onReview: () => void;
  onLibrary: () => void;
}) {
  const online = useOnlineControls();
  const exposure = useExposureTracker();
  const displayed = useAppStore(state => state.displayed);
  const [featured, ...others] = recommendations;
  const secondary = others.slice(0, 2);

  const onlineControls = online.enabled && (featured || online.consent) ? (
    <View className="mt-3 rounded-2xl bg-white/10 p-3">
      <View className="flex-row items-center gap-2">
        <Text className="flex-1 text-sm font-bold text-white">Allow online difficulty estimates</Text>
        <Switch accessibilityLabel="Allow online difficulty estimates"
          value={online.consent} onValueChange={online.setConsent} />
      </View>
      <Text className="text-xs leading-5 text-white/80">
        Only when you ask, send eligible quest IDs, daily minutes and each related habit answer to GreenQuest.
        Permission lasts for this session. Turn it off to restore offline matches.
      </Text>
      {featured && online.consent && (
        <Pressable accessibilityRole="button" disabled={online.status === "loading"}
          className="mt-2 rounded-xl bg-nova-night p-3" onPress={online.request}>
          <Text accessibilityLiveRegion="polite" className="text-center text-sm font-bold text-white">
            {online.status === "loading" ? "Checking difficulty…" : "Request online matches"}
          </Text>
        </Pressable>
      )}
      {online.status === "fallback" && (
        <Text accessibilityLiveRegion="polite" className="mt-2 text-xs text-white">
          Online estimates unavailable. Showing offline matches.
        </Text>
      )}
      {online.status === "ready" && (
        <Text accessibilityLiveRegion="polite" className="mt-2 text-xs text-white">
          Estimated difficulty breaks ties between equally matched quests.
        </Text>
      )}
    </View>
  ) : null;

  if (!featured) {
    return (
      <ScrollView className="flex-1 bg-nova-night px-5">
        {onlineControls}
        <NoMatches message={roundMessage} onReview={onReview} />
      </ScrollView>
    );
  }

  return (
    <ScrollView
      {...exposure.viewport}
      className="flex-1 bg-nova-night"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 22 }}
      showsVerticalScrollIndicator={false}
    >
      {roundMessage && <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-white">{roundMessage}</Text>}
      <Eyebrow dark>{featured.source === "ml" ? "HYBRID MATCHES" : "RULE-BASED MATCHES"}  /  FOR YOU</Eyebrow>
      <Text className="mt-2 text-[29px] font-extrabold text-white">Your quest deck.</Text>
      <Text className="mt-1 text-sm text-white/60">
        Suggestions use your answers and stay available offline.
      </Text>

      {onlineControls}

      <Pressable
        ref={exposure.track(featured)}
        onPress={() => onOpenDetails(featured.challenge.id)}
        accessibilityRole="button"
        accessibilityLabel={`View recommended challenge ${featured.challenge.title}`}
        className="mt-4"
      >
        <LinearGradient
          colors={[COLORS.violet, "#5A43C5"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: 24,
            overflow: "hidden",
            paddingHorizontal: 20,
            paddingTop: 14,
            paddingBottom: 20,
          }}
        >
          <View className="flex-row items-start justify-between">
            <Badge className="border-0 bg-white/20">
              <Text className="text-[9px] font-extrabold tracking-wide text-white">
                TOP MATCH · {featured.challenge.difficulty.toUpperCase()}
              </Text>
            </Badge>
            <View className="h-12 w-12 items-center justify-center rounded-full bg-white/20">
              <ChallengeIcon category={featured.challenge.category} color={COLORS.white} size={24} />
            </View>
          </View>
          <Text className="mt-4 text-[24px] font-extrabold text-white">
            {featured.challenge.title}
          </Text>
          <Text className="mt-1 text-sm leading-5 text-white/80">
            {featured.challenge.description}
          </Text>
          <View className="mt-4 rounded-2xl bg-nova-night/20 p-3">
            <Text className="text-[10px] font-bold uppercase tracking-wide text-white/65">
              WHY THIS MATCH
            </Text>
            <Text className="mt-1 text-xs leading-4 text-white">
              {featured.reason}
            </Text>
          </View>
          <View className="mt-5 flex-row flex-wrap items-center gap-2">
            <View className="rounded-full bg-white/95 px-3 py-2">
              <Text className="text-[10px] font-bold text-nova-violet">
                {formatChallengeTarget(featured.challenge).toUpperCase()}
              </Text>
            </View>
            <View className="rounded-full bg-white/95 px-3 py-2">
              <Text className="text-[10px] font-bold text-nova-violet">
                {featured.challenge.variantId ? "TODAY" : featured.challenge.durationDays + " DAYS"}
              </Text>
            </View>
            <Text className="ml-auto text-[9px] font-semibold text-white/75">
              {featured.challenge.greenPoints} GREENPOINTS
            </Text>
          </View>
        </LinearGradient>
      </Pressable>

      <SkipQuest match={featured} skip={displayed} />
      <View className="mt-4 gap-3">
        {secondary.map(recommendation => (
          <View key={recommendation.challenge.id}>
            <View ref={exposure.track(recommendation)} collapsable={false}>
              <RecommendationRow recommendation={recommendation}
                onPress={() => onOpenDetails(recommendation.challenge.id)} />
            </View>
            <SkipQuest match={recommendation} skip={displayed} />
          </View>
        ))}
      </View>

      <View className="mt-5">
        <PrimaryCta label="Browse all quests" tone="coral" onPress={onLibrary} />
      </View>
    </ScrollView>
  );
}

function SkipQuest({ match, skip }: {
  match: ChallengeRecommendation;
  skip: (match: ChallengeRecommendation, skip: boolean) => Promise<string | null>;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={"Skip " + match.challenge.title + " today"}
    onPress={() => { void skip(match, true).catch(() => undefined); }}
    className="min-h-12 justify-center self-end px-3">
    <Text className="font-semibold text-white">Skip today</Text>
  </Pressable>;
}

function RecommendationRow({
  recommendation,
  onPress,
}: {
  recommendation: ChallengeRecommendation;
  onPress: () => void;
}) {
  const { challenge, reason } = recommendation;
  const accent = challenge.category === "Food" ? COLORS.coral : COLORS.cyan;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="flex-row items-center gap-3 rounded-2xl bg-nova-card p-4"
    >
      <View className="h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: `${accent}25` }}>
        <ChallengeIcon category={challenge.category} color={accent} size={21} />
      </View>
      <View className="flex-1">
        <Text className="text-sm font-bold text-white">{challenge.title}</Text>
        {challenge.variantId && <Text className="mt-1 text-xs text-white">{challenge.difficulty} · {challenge.mission}</Text>}
        <Text className="mt-1 text-[11px] leading-4 text-white/55">{reason}</Text>
      </View>
      <ArrowRight size={17} color="#BFC0D6" />
    </Pressable>
  );
}

function ChallengeIcon({
  category,
  color = COLORS.violet,
  size = 22,
}: {
  category: ChallengeCategory;
  color?: string;
  size?: number;
}) {
  if (category === "Mobility") return <Bike size={size} color={color} />;
  if (category === "Food") return <Utensils size={size} color={color} />;
  if (category === "Waste") return <Sparkles size={size} color={color} />;
  return <Zap size={size} color={color} />;
}

export function ChallengeLibraryScreen({
  search,
  category,
  onSearch,
  onCategory,
  onSelect,
}: {
  search: string;
  category: string;
  onSearch: (query: string) => void;
  onCategory: (category: string) => void;
  onSelect: (id: string) => void;
}) {
  const filtered = CHALLENGES.filter((challenge) => {
    const matchesCategory = category === "All" || challenge.category === category;
    const matchesSearch = `${challenge.title} ${challenge.description} ${challenge.category}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <ScrollView
      className="flex-1 bg-nova-cloud"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 22 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Eyebrow>QUEST LIBRARY</Eyebrow>
      <Text className="mt-2 text-[29px] font-extrabold text-nova-night">Choose your adventure.</Text>
      <Text className="mt-1 text-sm text-nova-night/60">
        Browse, join, and build habits at your pace.
      </Text>

      <View className="mt-5 flex-row items-center gap-2 rounded-2xl border border-nova-night/5 bg-white px-3">
        <Search size={18} color={COLORS.muted} />
        <Input
          className="h-12 flex-1 border-0 bg-transparent px-1 shadow-none"
          placeholder="Search challenges"
          value={search}
          onChangeText={onSearch}
          accessibilityLabel="Search challenges"
        />
        {search ? (
          <Pressable
            onPress={() => onSearch("")}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <X size={17} color={COLORS.muted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mt-4"
        contentContainerStyle={{ gap: 8 }}
      >
        {CATEGORIES.map((item) => {
          const selected = item === category;
          return (
            <Pressable
              key={item}
              onPress={() => onCategory(item)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              className={`rounded-full px-4 py-2.5 ${
                selected ? "bg-nova-violet" : "bg-white"
              }`}
            >
              <Text className={`text-xs font-bold ${selected ? "text-white" : "text-nova-night/65"}`}>
                {item === "All" ? "All quests" : item}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View className="mt-5 flex-row items-center justify-between">
        <Eyebrow>{String(filtered.length).padStart(2, "0")} AVAILABLE QUESTS</Eyebrow>
        <Text className="text-[10px] font-medium text-nova-night/45">MVP CATALOG</Text>
      </View>

      <View className="mt-3 gap-3">
        {filtered.length ? (
          filtered.map((challenge) => (
            <ChallengeListItem
              key={challenge.id}
              challenge={challenge}
              onPress={() => onSelect(challenge.id)}
            />
          ))
        ) : (
          <Card className="items-center gap-2 rounded-2xl border-0 bg-white p-6">
            <CircleHelp size={24} color={COLORS.violet} />
            <Text className="text-sm font-bold text-nova-night">No quests found</Text>
            <Text className="text-center text-xs text-nova-night/55">
              Try a different keyword or category.
            </Text>
          </Card>
        )}
      </View>

      <Text className="mt-4 text-center text-[10px] leading-4 text-nova-night/45">
        Six starter quests. GreenPoints reward participation only.
      </Text>
    </ScrollView>
  );
}

function ChallengeListItem({
  challenge,
  onPress,
}: {
  challenge: Challenge;
  onPress: () => void;
}) {
  const categoryBg =
    challenge.category === "Mobility"
      ? COLORS.tint
      : challenge.category === "Food"
        ? COLORS.coralTint
        : COLORS.goldTint;
  const categoryFg =
    challenge.category === "Mobility"
      ? COLORS.violet
      : challenge.category === "Food"
        ? COLORS.coral
        : "#8D6A11";

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="flex-row items-center gap-3 rounded-2xl bg-white p-4"
    >
      <View
        className="h-14 w-14 items-center justify-center rounded-2xl"
        style={{ backgroundColor: categoryBg }}
      >
        <ChallengeIcon category={challenge.category} color={categoryFg} size={24} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[10px] font-bold uppercase tracking-wide text-nova-violet">
          {challenge.category}
        </Text>
        <Text className="mt-1 text-[15px] font-bold text-nova-night">{challenge.title}</Text>
        <Text className="mt-1 text-[11px] leading-4 text-nova-night/55" numberOfLines={2}>
          {challenge.description}
        </Text>
        <View className="mt-2 flex-row items-center gap-2">
          <View className="flex-row items-center gap-1">
            <CalendarDays size={12} color={COLORS.muted} />
            <Text className="text-[10px] text-nova-night/55">{challenge.durationDays} days</Text>
          </View>
          <View className="h-1 w-1 rounded-full bg-nova-night/25" />
          <Text className="text-[10px] text-nova-night/55">{challenge.difficulty}</Text>
          <Text className="ml-auto text-[9px] font-bold text-nova-violet">
            {challenge.greenPoints} GREENPOINTS
          </Text>
        </View>
      </View>
      <ArrowRight size={16} color={COLORS.muted} />
    </Pressable>
  );
}

export function ChallengeDetailsScreen({
  challenge,
  isResuming,
  isCompleted,
  error,
  onBack,
  onJoin,
}: {
  challenge: Challenge;
  isResuming: boolean;
  isCompleted: boolean;
  error?: string | null;
  onBack: () => void;
  onJoin: () => void;
}) {
  return (
    <View className="flex-1 bg-nova-cloud">
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={["#D9546B", COLORS.coral]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            minHeight: 320,
            paddingHorizontal: 24,
            paddingTop: 16,
            paddingBottom: 24,
            borderBottomLeftRadius: 28,
            borderBottomRightRadius: 28,
            overflow: "hidden",
            justifyContent: "space-between",
          }}
        >
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back to quest library"
              className="h-10 w-10 items-center justify-center rounded-full bg-white/20"
            >
              <ChevronLeft size={21} color={COLORS.white} />
            </Pressable>
            <Badge className="border-0 bg-white/20">
              <Text className="text-[10px] font-extrabold text-white">
                QUEST 014  /  {challenge.category.toUpperCase()}
              </Text>
            </Badge>
            <Sparkles size={20} color={COLORS.gold} />
          </View>

          <View className="mt-6 flex-row items-center justify-between gap-4">
            <View className="flex-1">
              <Text className="text-[32px] font-extrabold leading-9 text-white">
                {challenge.title}
              </Text>
              <Text className="mt-2 text-sm leading-5 text-white/80">{challenge.variantId ? "Complete this action today, then check in once." : challenge.description}</Text>
            </View>
            <View className="ml-3 h-[86px] w-[86px] items-center justify-center rounded-full bg-white/20">
              <ChallengeIcon category={challenge.category} color={COLORS.white} size={38} />
            </View>
          </View>

          <View className="mt-6 flex-row flex-wrap gap-2">
            <MetaPill icon={<Clock3 size={13} color={COLORS.night} />} label={challenge.variantId ? "TODAY" : challenge.durationDays + " DAYS"} />
            <MetaPill icon={<Activity size={13} color={COLORS.night} />} label={challenge.difficulty.toUpperCase()} />
            <MetaPill icon={<Star size={13} color={COLORS.night} />} label={`${challenge.greenPoints} GREENPOINTS`} />
          </View>
        </LinearGradient>

        <View className="gap-5 px-5 pb-6 pt-5">
          <View className="gap-2">
            <Eyebrow>THE MISSION</Eyebrow>
            <Text className="text-[17px] font-semibold leading-6 text-nova-night">
              {challenge.mission}
            </Text>
          </View>

          <View className="gap-2 rounded-2xl bg-white p-4">
            <Eyebrow>ELIGIBILITY</Eyebrow>
            <Text className="text-sm leading-5 text-nova-night/70">
              {challenge.eligibility}
            </Text>
          </View>

          <View className="gap-3">
            <Eyebrow>HOW TO WIN</Eyebrow>
            {[
              challenge.mission,
              `Complete ${formatChallengeTarget(challenge)} during the quest.`,
              "Your check-ins are self-reported and stored on this device.",
            ].map((step, index) => (
              <View key={step} className="flex-row items-center gap-3 rounded-2xl bg-white p-3.5">
                <View className="h-8 w-8 items-center justify-center rounded-full bg-nova-tint">
                  <Text className="text-xs font-extrabold text-nova-violet">0{index + 1}</Text>
                </View>
                <Text className="flex-1 text-sm font-medium leading-5 text-nova-night">{step}</Text>
              </View>
            ))}
          </View>

          <View className="flex-row items-start gap-2 rounded-2xl bg-nova-tint p-3.5">
            <InfoIcon />
            <Text className="flex-1 text-xs leading-4 text-nova-night/70">
              GreenPoints reflect participation, not measured savings.
            </Text>
          </View>
        </View>
      </ScrollView>

      <View className="bg-nova-cloud px-5 pb-3 pt-2">
        {error ? (
          <Text className="mb-2 text-center text-xs font-semibold text-nova-danger">
            {error}
          </Text>
        ) : null}
        <PrimaryCta
          label={isCompleted
            ? "Completed today"
            : isResuming
              ? "Resume this quest"
              : "Join this quest"}
          tone="night"
          onPress={onJoin}
          disabled={isCompleted}
        />
      </View>
    </View>
  );
}

export function EmptyActiveQuestScreen({ onExplore }: { onExplore: () => void }) {
  return (
    <View className="flex-1 items-center justify-center bg-nova-night px-6">
      <View className="h-16 w-16 items-center justify-center rounded-full bg-nova-card">
        <Compass size={28} color={COLORS.gold} />
      </View>
      <Text className="mt-5 text-center text-[24px] font-extrabold text-white">
        No active quest yet
      </Text>
      <Text className="mt-2 text-center text-sm leading-5 text-white/60">
        Choose a challenge to start tracking your self-reported progress.
      </Text>
      <View className="mt-6 w-full">
        <PrimaryCta label="Explore quests" tone="coral" onPress={onExplore} />
      </View>
    </View>
  );
}

function InfoIcon() {
  return <CircleHelp size={16} color={COLORS.violet} />;
}

function MetaPill({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5 rounded-full bg-white/95 px-3 py-2">
      {icon}
      <Text className="text-[9px] font-extrabold text-nova-night">{label}</Text>
    </View>
  );
}

function ProgressRing({
  progress,
  size = 150,
  dark = true,
}: {
  progress: number;
  size?: number;
  dark?: boolean;
}) {
  const strokeWidth = size > 160 ? 13 : 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (progress / 100) * circumference;
  const track = dark ? COLORS.muted : COLORS.tint;

  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <SvgCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={track}
          strokeWidth={strokeWidth}
        />
        <SvgCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={COLORS.gold}
          strokeWidth={strokeWidth}
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View className="absolute items-center">
        <Text className={`text-[28px] font-extrabold ${dark ? "text-nova-gold" : "text-nova-night"}`}>
          {progress}%
        </Text>
        <Text className={`text-[9px] font-bold tracking-wide ${dark ? "text-white/55" : "text-nova-night/50"}`}>
          COMPLETE
        </Text>
      </View>
    </View>
  );
}

export function ActiveProgressScreen({
  challenge,
  status,
  progress: rawProgress,
  activities,
  error,
  onStart,
  onLog,
}: {
  challenge: Challenge;
  status: Extract<ParticipationStatus, "Joined" | "In Progress">;
  progress: number;
  activities: ChallengeActivity[];
  error?: string | null;
  onStart: () => void;
  onLog: () => void;
}) {
  const progress = getDisplayProgress(rawProgress, challenge.targetCount);
  const percent = getProgressPercent(rawProgress, challenge.targetCount);
  const isJoined = status === "Joined";

  return (
    <ScrollView
      className="flex-1 bg-nova-night"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 19, paddingBottom: 22 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-center justify-between">
        <Eyebrow dark>ACTIVE QUEST  /  {challenge.category.toUpperCase()}</Eyebrow>
        <Badge className="border-white/10 bg-nova-card">
          <Text className="text-[9px] font-bold text-white/75">
            {isJoined ? "JOINED" : "IN PROGRESS"}
          </Text>
        </Badge>
      </View>
      <Text className="mt-3 text-[26px] font-extrabold leading-8 text-white">
        {challenge.title}
      </Text>
      <Text className="mt-1 text-sm text-white/60">
        {challenge.variantId ? challenge.difficulty + " · " + challenge.mission : "Keep going — " + Math.max(challenge.targetCount - progress, 0) + " more to finish."}
      </Text>

      <View className="mt-5 flex-row items-center gap-4 rounded-[24px] bg-nova-card p-5">
        <ProgressRing progress={percent} size={138} />
        <View className="flex-1">
          <Text className="text-2xl font-extrabold text-white">
            {progress}/{challenge.targetCount}
          </Text>
          <Text className="mt-1 text-xs font-bold tracking-wide text-white/60">
            {formatChallengeTarget(challenge).toUpperCase()} REQUIRED
          </Text>
          <Text className="mt-3 text-xs leading-4 text-white/70">
            {progress === 0
              ? "Start with one small action that feels right for you."
              : "Your progress is based on actions you logged."}
          </Text>
        </View>
      </View>

      <View className="mt-3">
        <PendingReward challenge={challenge} progressCount={rawProgress} dark />
      </View>

      <View className="mt-5 flex-row items-center justify-between">
        <Eyebrow dark>YOUR ACTIVITY LOG</Eyebrow>
        {activities.length > 0 ? (
          <Badge className="border-0 bg-nova-muted">
            <Text className="text-[9px] font-bold text-white/75">SELF-REPORTED</Text>
          </Badge>
        ) : null}
      </View>

      <View className="mt-3 gap-2.5">
        {activities.length ? (
          activities.map((activity) => (
            <View
              key={activity.id}
              className="flex-row items-center gap-3 rounded-2xl bg-nova-card px-4 py-3"
            >
              <View className="h-8 w-8 items-center justify-center rounded-full bg-nova-muted">
                <Check size={15} color={COLORS.gold} strokeWidth={3} />
              </View>
              <View className="flex-1">
                <Text className="text-[9px] font-bold tracking-wide text-white/50">{activity.day}</Text>
                <Text className="mt-0.5 text-xs font-semibold text-white" numberOfLines={1}>
                  {activity.label}
                </Text>
              </View>
              <Text className="text-[9px] font-bold text-nova-gold">
                {activity.pointsAwarded > 0
                  ? `+${activity.pointsAwarded} POINTS`
                  : "LOGGED"}
              </Text>
            </View>
          ))
        ) : (
          <View className="rounded-2xl bg-nova-card px-4 py-5">
            <Text className="text-center text-xs text-white/55">
              Your logged quest actions will appear here.
            </Text>
          </View>
        )}
      </View>

      <View className="mt-4 flex-row items-center gap-2 rounded-2xl bg-nova-muted/70 p-3">
        <InfoIcon />
        <Text className="flex-1 text-[10px] leading-4 text-white/65">
          Quest actions are self-reported. No environmental savings are calculated on this screen.
        </Text>
      </View>

      <View className="mt-5">
        <PrimaryCta
          label={isJoined ? "Start quest" : "Log self-reported check-in"}
          tone="coral"
          onPress={isJoined ? onStart : onLog}
        />
        {error ? (
          <Text className="mt-2 text-center text-xs font-semibold text-nova-danger">
            {error}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function CompletedScreen({
  challenge,
  progress,
  pointsAwarded,
  greenPoints,
  estimate,
  nextRecommendation,
  onNext,
}: {
  challenge: Challenge;
  progress: number;
  pointsAwarded: number;
  /** The stored GreenPoints total, including this quest's reward. */
  greenPoints: number;
  estimate: WeeklyCarbon;
  nextRecommendation?: ChallengeRecommendation | null;
  onNext: () => void;
}) {
  const exposure = useExposureTracker();
  return (
    <ScrollView
      {...exposure.viewport}
      className="flex-1 bg-nova-night"
      contentContainerStyle={{ alignItems: "center", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="w-full flex-row justify-end">
        <Badge className="border-0 bg-nova-muted">
          <Text className="text-[9px] font-bold text-nova-gold">QUEST COMPLETE</Text>
        </Badge>
      </View>

      <View className="relative mt-2 h-[190px] w-[210px] items-center justify-center">
        <ProgressRing progress={100} size={174} />
        <Sparkles className="absolute left-3 top-7" size={18} color={COLORS.coral} />
        <Star className="absolute right-2 top-10" size={17} color={COLORS.cyan} />
        <Sparkles className="absolute bottom-5 left-8" size={15} color={COLORS.gold} />
      </View>

      <Text className="mt-1 text-center text-[28px] font-extrabold text-white">
        Quest complete!
      </Text>
      <Text className="mt-2 text-center text-sm text-white/60">
        You completed {formatChallengeTarget(challenge, progress)}. Your check-ins are self-reported.
      </Text>

      <View className="mt-5 w-full rounded-[24px] bg-nova-card p-5">
        <Eyebrow dark>WEEKLY PERSONAL ESTIMATE</Eyebrow>
        <Text className="mt-3 text-lg font-bold text-white">{weeklyLabel(estimate)}</Text>
        <Text className="mt-1 text-xs leading-5 text-white/60">
          {estimate.included.length} of 4 assessment categories covered. This estimate does not measure quest savings.
        </Text>
        <View className="mt-4 h-px bg-white/10" />
        <View className="mt-3 flex-row items-center justify-between">
          <View>
            <Text className="text-[10px] font-bold text-white/55">QUEST ACTIONS</Text>
            <Text className="mt-1 text-sm font-bold text-white">
              {formatChallengeTarget(challenge, progress)} logged
            </Text>
          </View>
          <View className="items-end">
            <Text className="text-[10px] font-bold text-white/55">GREENPOINTS</Text>
            <Text className="mt-1 text-sm font-extrabold text-nova-gold">
              +{pointsAwarded}
            </Text>
          </View>
        </View>
      </View>

      <View className="mt-4 w-full flex-row items-center gap-3 rounded-2xl bg-nova-cream p-4">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-nova-gold">
          <Trophy size={20} color={COLORS.night} />
        </View>
        <View className="flex-1">
          <Text className="text-xs font-extrabold text-nova-night">Quest reward earned</Text>
          <Text className="mt-1 text-[10px] text-nova-night/65">
            GreenPoints reward participation, not environmental savings.
          </Text>
        </View>
        <Star size={18} color={COLORS.gold} fill={COLORS.gold} />
      </View>

      <View className="mt-4 w-full">
        <GreenPointsBalance points={greenPoints} dark />
      </View>

      {nextRecommendation ? (
        <View ref={exposure.track(nextRecommendation)} className="mt-4 w-full rounded-2xl bg-nova-card p-4">
          <Eyebrow dark>SUGGESTED NEXT QUEST</Eyebrow>
          <Text className="mt-2 text-sm font-bold text-white">
            {nextRecommendation.challenge.title} · {nextRecommendation.challenge.difficulty}
          </Text>
          <Text className="mt-1 text-xs leading-4 text-white/65">
            {nextRecommendation.reason}
          </Text>
        </View>
      ) : (
        <Text className="mt-4 text-white">No more matches today. You can review your answers anytime.</Text>
      )}

      <View className="mt-5 w-full">
        <PrimaryCta label={nextRecommendation ? "Find my next quest" : "Review assessment"} tone="coral" onPress={onNext} />
      </View>
      <Text className="mt-3 text-center text-[9px] text-white/40">
        This quest does not measure or verify environmental savings.
      </Text>
    </ScrollView>
  );
}

export function CarbonInsightScreen({
  estimate,
  answers,
  onReview,
  onExplore,
}: {
  estimate: WeeklyCarbon;
  answers?: LifestyleQuestionnaireV2["answers"] | null;
  onReview: () => void;
  onExplore: () => void;
}) {
  const [showMethodology, setShowMethodology] = useState(false);
  const { rows } = carbonChartData(estimate);
  const vm = buildCarbonResultsViewModel(estimate, answers);

  return (
    <ScrollView className="flex-1 bg-nova-cloud" contentContainerStyle={{ padding: 20, paddingBottom: 32 }}>
      <Eyebrow>{vm.bannerTitle.toUpperCase()}</Eyebrow>
      <Text className="mt-2 text-[29px] font-extrabold leading-9 text-nova-night">
        Your week in CO₂e
      </Text>
      <Text className="mt-2 text-sm leading-5 text-nova-night/75">
        {vm.partialCoverageNote}
      </Text>

      {vm.isInsufficient ? (
        <View className="mt-5 gap-3 rounded-[24px] bg-nova-night p-5">
          <Eyebrow dark>MORE DETAILS NEEDED</Eyebrow>
          <Text className="text-xl font-extrabold text-white">
            {vm.insufficientMessage}
          </Text>
          <Text className="text-sm leading-5 text-white/75">
            Answer Transport or Household Electricity questions in the Lifestyle Assessment to view an indicative partial footprint.
          </Text>
        </View>
      ) : (
        <View className="mt-5 rounded-[24px] bg-nova-night p-5">
          <Eyebrow dark>
            {vm.showCombinedTotal ? "COMBINED PARTIAL TOTAL" : "PARTIAL COVERAGE ESTIMATE"}
          </Eyebrow>
          {vm.showCombinedTotal ? (
            <>
              <Text className="mt-3 text-2xl font-bold text-white">
                {weeklyLabel(estimate)}
              </Text>
              <Text className="mt-1 text-xs text-white/75">
                Combined Transport + Household Electricity ({estimate.included.length} of 4 inputs included)
              </Text>
              {vm.annualizedLabel ? (
                <View className="mt-4 border-t border-white/20 pt-4">
                  <Text className="text-lg font-bold text-white">
                    {vm.annualizedLabel}
                  </Text>
                  <Text className="text-xs leading-5 text-white/75">
                    Annualized estimate (weekly × 52), assuming steady weekly habits.
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <Text className="mt-3 text-base font-bold text-white">
              Combined total hidden — only one category is calculable
            </Text>
          )}
          <CarbonDonut rows={rows} />
          {estimate.total === 0 ? (
            <Text className="mt-2 text-xs text-white/80">
              Covered emissions are zero. Percentage shares are undefined.
            </Text>
          ) : null}
        </View>
      )}

      <View className="mt-4 gap-3">
        {[vm.transport, vm.electricity].map((category) => (
          <Card
            key={category.id}
            className="gap-2 rounded-[20px] border-0 bg-white p-4"
            accessible
            accessibilityLabel={`${category.label}: ${category.formattedValue}. ${category.detailText}`}
          >
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-base font-bold text-nova-night">
                {category.label}
              </Text>
              <Badge
                className={cn(
                  "border-0 px-2.5 py-1",
                  category.available ? "bg-nova-tint" : "bg-nova-coralTint",
                )}
              >
                <Text
                  className={cn(
                    "text-xs font-bold",
                    category.available ? "text-nova-violet" : "text-nova-night",
                  )}
                >
                  {category.statusBadge}
                </Text>
              </Badge>
            </View>
            <Text className="text-lg font-extrabold text-nova-night">
              {category.formattedValue}
            </Text>
            <Text className="text-xs leading-5 text-nova-night/75">
              {category.detailText}
            </Text>
          </Card>
        ))}
      </View>

      {!vm.isInsufficient ? (
        <Card className="mt-4 gap-4 rounded-[24px] border-0 bg-white p-5">
          <Text accessibilityRole="header" className="text-lg font-bold text-nova-night">
            Transport vs. Electricity
          </Text>
          <TransportElectricityComparisonChart bars={vm.comparisonBars} />
          <View className="border-t border-nova-night/10 pt-3">
            <Text accessibilityRole="header" className="mb-2 text-sm font-bold text-nova-night">
              Detailed weekly inputs
            </Text>
            <CategoryBars rows={rows} />
          </View>
        </Card>
      ) : null}

      <Card className="mt-4 gap-3 rounded-[24px] border-0 bg-white p-5">
        <Eyebrow>QUALITATIVE HABIT GUIDANCE</Eyebrow>
        <Text className="text-lg font-bold text-nova-night">
          Food & Consumer Purchases
        </Text>
        <Text className="text-xs leading-5 text-nova-night/70">
          These categories guide your recommendations only and are not converted into numeric kg CO₂e totals.
        </Text>
        {vm.qualitativeGuidance.map((item) => (
          <View
            key={item.id}
            className="gap-1 rounded-2xl bg-nova-cloud p-3"
          >
            <Text className="text-sm font-bold text-nova-night">
              {item.title}
            </Text>
            <Text className="text-xs font-semibold text-nova-violet">
              {item.summary}
            </Text>
            <Text className="text-xs leading-5 text-nova-night/75">
              {item.guidance}
            </Text>
          </View>
        ))}
      </Card>

      <View className="mt-4 rounded-[24px] bg-white p-4">
        <Pressable
          onPress={() => setShowMethodology((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showMethodology }}
          accessibilityLabel="Toggle Methodology and Sources"
          className="min-h-[44px] flex-row items-center justify-between"
        >
          <Text className="text-sm font-bold text-nova-night">
            {vm.methodology.title}
          </Text>
          <Text className="text-xs font-bold text-nova-violet">
            {showMethodology ? "Hide" : "Show"}
          </Text>
        </Pressable>
        {showMethodology ? (
          <View className="mt-2 gap-2 border-t border-nova-night/10 pt-3">
            <Text className="text-xs font-semibold text-nova-night">
              Geography: {vm.methodology.geography} · Registry {vm.methodology.registryVersion}
            </Text>
            <Text className="text-xs leading-5 text-nova-night/75">
              {vm.methodology.factorsNote}
            </Text>
            <Text className="text-xs leading-5 text-nova-night/75">
              {vm.methodology.disclaimer}
            </Text>
          </View>
        ) : (
          <Text className="mt-1 text-xs leading-5 text-nova-night/70">
            German Environment Agency (Umweltbundesamt) · Registry {vm.methodology.registryVersion}. Indicative partial estimates only.
          </Text>
        )}
      </View>

      <View className="mt-4 gap-3">
        <PrimaryCta label="Review assessment" tone="violet" onPress={onReview} />
        <PrimaryCta label="Discover matching quests" onPress={onExplore} />
      </View>
      <GermanyTrend />
    </ScrollView>
  );
}
