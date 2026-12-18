import { create } from "zustand";
import {
  initializeDatabase,
  loadPersistedAppData,
  recordChallengeActivity,
  saveActivityAssessment,
  saveAssessment,
  saveLifestyleQuestionnaire as persistLifestyleQuestionnaire,
  saveUserProfile as persistUserProfile,
  setActiveChallenge,
  startChallenge as persistStartChallenge,
  type CheckInResult,
} from "@/lib/database";
import type { LifestyleQuestionnaireV2 } from "@/lib/questionnaireV2";
import { decodeAssessment, type StoredAssessment } from "@/lib/questionnaireStorage";
import { buildCarbonEstimatorInputs, buildRuleBasedRecommendationInputs } from "@/lib/questionnaireAdapters";
import { getCompletedTodayIds } from "@/lib/participation";
import { CHALLENGES } from "@/lib/challenges";
import type { ActivityInputs } from "@/lib/carbonCalculator";
import type {
  ChallengeActivity,
  ChallengeProgress,
  PersistedAppData,
} from "@/lib/domain";
import { isUserProfileComplete } from "@/lib/userProfile";
import type { UserProfile } from "@/lib/userProfile";

export type ScreenId =
  | "welcome"
  | "assessment"
  | "activity"
  | "home"
  | "recommendations"
  | "library"
  | "details"
  | "active"
  | "completed"
  | "insights"
  | "profile";

import { weeklyCarbon } from "@/lib/weeklyCarbon";

function assessmentState(record: StoredAssessment) {
  const saved = record.kind === "v2" ? record.answers : null;
  const inputs = saved ? buildCarbonEstimatorInputs(saved) : null;
  return {
    assessment: record,
    lifestyleQuestionnaire: record.kind === "legacy" ? record.legacy : null,
    carbonEstimatorInputs: inputs,
    carbonEstimate: weeklyCarbon(inputs, saved?.carbonContext),
    ruleBasedRecommendationInputs: saved ? buildRuleBasedRecommendationInputs(saved) : null,
  };
}

type AppStore = Omit<PersistedAppData, "lifestyleQuestionnaire"> & ReturnType<typeof assessmentState> & {
  hydrated: boolean;
  storageError: string | null;
  selectedChallengeId: string | null;
  searchQuery: string;
  categoryFilter: string;
  hydrate: () => Promise<void>;
  setStorageError: (message: string | null) => void;
  chooseAnswer: (answer: string) => Promise<void>;
  nextAssessmentStep: () => Promise<boolean>;
  saveLifestyleQuestionnaire: (questionnaire: LifestyleQuestionnaireV2) => Promise<void>;
  saveActivityInputs: (inputs: ActivityInputs) => Promise<void>;
  saveUserProfile: (profile: UserProfile) => Promise<void>;
  selectChallenge: (id: string) => void;
  joinChallenge: (id: string) => Promise<void>;
  startChallenge: (id: string) => Promise<void>;
  logActivity: (expected?: ChallengeProgress | null) => Promise<CheckInResult>;
  setSearchQuery: (query: string) => void;
  setCategoryFilter: (category: string) => void;
};

const initialState: PersistedAppData = {
  anonymousProfile: {
    displayName: "Anonymous Fox",
    avatarId: "fox",
  },
  userProfile: {
    name: null,
    age: null,
    sex: null,
    photoDataUri: null,
  },
  assessmentStep: 0,
  answers: {},
  lifestyleQuestionnaire: null,
  hasCompletedOnboarding: false,
  activityInputs: null,
  activeChallengeId: null,
  challengeProgress: {},
  activities: [],
  greenPoints: 0,
  pointsTransactions: [],
  completedCount: 0,
};

// Join, start and check-in run one at a time, so rapid repeated taps cannot
// overlap their database transactions.
let actionQueue: Promise<unknown> = Promise.resolve();
function runExclusive<T>(task: () => Promise<T>): Promise<T> {
  const next = actionQueue.then(task, task);
  actionQueue = next.catch(() => undefined);
  return next;
}

function applyPersistedData(data: PersistedAppData) {
  return {
    ...data,
    ...assessmentState(decodeAssessment(data.lifestyleQuestionnaire)),
    selectedChallengeId: data.activeChallengeId,
    hydrated: true,
    storageError: null,
  };
}

export const useAppStore = create<AppStore>()((set, get) => ({
  ...initialState,
  ...assessmentState({ kind: "empty" }),
  hydrated: false,
  storageError: null,
  selectedChallengeId: null,
  searchQuery: "",
  categoryFilter: "All",
  hydrate: async () => {
    await initializeDatabase();
    const data = await loadPersistedAppData();
    set(applyPersistedData(data));
  },
  setStorageError: (storageError) => set({ storageError }),
  chooseAnswer: async (answer) => {
    const state = get();
    const answers = { ...state.answers, [state.assessmentStep]: answer };
    await saveAssessment(
      answers,
      state.assessmentStep,
      state.hasCompletedOnboarding,
    );
    set({ answers });
  },
  nextAssessmentStep: async () => {
    const state = get();
    const isLastStep = state.assessmentStep >= 3;
    const assessmentStep = isLastStep
      ? state.assessmentStep
      : state.assessmentStep + 1;
    const hasCompletedOnboarding =
      state.hasCompletedOnboarding || isLastStep;

    await saveAssessment(
      state.answers,
      assessmentStep,
      hasCompletedOnboarding,
    );
    set({ assessmentStep, hasCompletedOnboarding });
    return isLastStep;
  },
  saveLifestyleQuestionnaire: (questionnaire) =>
    runExclusive(async () => {
      const answers = await persistLifestyleQuestionnaire(questionnaire);
      set({ ...assessmentState({ kind: "v2", answers }), hasCompletedOnboarding: true });
    }),
  saveActivityInputs: async (activityInputs) => {
    await saveActivityAssessment(activityInputs);
    set({ activityInputs });
  },
  saveUserProfile: async (userProfile) => {
    if (!isUserProfileComplete(userProfile)) {
      throw new Error("Enter a valid name, age, and sex to save your profile.");
    }

    await persistUserProfile(userProfile);
    set({ userProfile });
  },
  selectChallenge: (selectedChallengeId) => set({ selectedChallengeId }),
  joinChallenge: (id) =>
    runExclusive(async () => {
      const challenge = CHALLENGES.find((item) => item.id === id);
      if (!challenge) {
        throw new Error(`Unknown challenge: ${id}`);
      }

      const progress = await setActiveChallenge(id);
      set((state) => ({
        activeChallengeId: id,
        selectedChallengeId: id,
        challengeProgress: {
          ...state.challengeProgress,
          [id]: progress,
        },
      }));
    }),
  startChallenge: (id) =>
    runExclusive(async () => {
      const progress = await persistStartChallenge(id);
      set((state) => ({
        challengeProgress: {
          ...state.challengeProgress,
          [id]: progress,
        },
      }));
    }),
  // Capture the rendered participation before queueing. Two taps on the same
  // count must not turn into two sequential check-ins or switch quests.
  logActivity: (expected = getActiveChallengeProgress(get())) =>
    runExclusive(async () => {
      const state = get();
      if (!expected || expected.challengeId !== state.activeChallengeId) {
        throw new Error("Join a challenge before logging an activity.");
      }
      const challenge = CHALLENGES.find(
        (item) => item.id === state.activeChallengeId,
      );
      if (!challenge) {
        throw new Error(`The active challenge is unavailable: ${state.activeChallengeId}`);
      }

      const result = await recordChallengeActivity(challenge, expected);
      // Only the check-in that performs the completion changes the total.
      const justCompleted = result.logged && result.progress.completedAt !== null;
      const { transaction } = result;
      set((current) => ({
        // The database returns a transaction only for the award it just wrote;
        // the id check keeps the history free of duplicates regardless.
        pointsTransactions:
          transaction &&
          !current.pointsTransactions.some(
            (entry) => entry.transactionId === transaction.transactionId,
          )
            ? [transaction, ...current.pointsTransactions]
            : current.pointsTransactions,
        challengeProgress: {
          ...current.challengeProgress,
          [challenge.id]: result.progress,
        },
        activities: result.activity
          ? [result.activity, ...current.activities]
          : current.activities,
        greenPoints: result.greenPoints,
        completedCount: justCompleted
          ? current.completedCount + 1
          : current.completedCount,
      }));
      return result;
    }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setCategoryFilter: (categoryFilter) => set({ categoryFilter }),
}));

export function getActiveChallengeProgress(
  state: Pick<AppStore, "activeChallengeId" | "challengeProgress">,
): ChallengeProgress | null {
  return state.activeChallengeId
    ? state.challengeProgress[state.activeChallengeId] ?? null
    : null;
}

/** Challenge ids completed on the given local date (YYYY-MM-DD). */
export function getCompletedChallengeIds(
  progress: Record<string, ChallengeProgress>,
  todayKey: string,
): string[] {
  return getCompletedTodayIds(progress, todayKey);
}

export type { ChallengeActivity };
