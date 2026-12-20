import type { Round, Decision } from "@/lib/rounds";
import { create } from "zustand";
import {
  initializeDatabase,
  saveOffer,
  skipAction,
  changeResearchConsent,
  researchStatus,
  recordExposure,
  exportResearch,
  resetLocalData,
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
import type { ChallengeRecommendation } from "@/lib/recommendations";
import { toRecommenderCatalog } from "@/lib/recommendations";
import { eligibleLifestyleChallenges } from "@/src/services/recommender/lifestyleRules";
import { getLocalDateKey, getCompletedTodayIds } from "@/lib/participation";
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
  researchEnabled: boolean;
  researchEpoch: number;
  skipped: { day: string; ids: string[] };
  setResearch: (enabled: boolean) => Promise<void>;
  resetDevice: () => Promise<void>;
  exportEvents: () => Promise<string>;
  displayed: (match: ChallengeRecommendation, skip?: boolean) => Promise<string | null>;
  hydrated: boolean;
  storageError: string | null;
  selectedChallengeId: string | null;
  selectedOpportunity: string | null;
  searchQuery: string;
  categoryFilter: string;
  hydrate: () => Promise<void>;
  setStorageError: (message: string | null) => void;
  chooseAnswer: (answer: string) => Promise<void>;
  nextAssessmentStep: () => Promise<boolean>;
  saveLifestyleQuestionnaire: (questionnaire: LifestyleQuestionnaireV2) => Promise<void>;
  saveActivityInputs: (inputs: ActivityInputs) => Promise<void>;
  saveUserProfile: (profile: UserProfile) => Promise<void>;
  selectChallenge: (id: string, opportunity?: string | null) => void;
  offerRound: (offer: Round, visible: () => boolean) => Promise<void>;
  joinChallenge: (id: string, opportunity?: string, variantId?: string) => Promise<void>;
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
  rounds: [],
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

function markAction(rounds: Round[], day: string, id: string, status: Decision["status"]) {
  return rounds.map(r => r.day !== day ? r : {
    ...r, items: r.items.map(item => item.categoryId === id ? { ...item, status } : item),
  });
}

function applyPersistedData(data: PersistedAppData) {
  return {
    ...data,
    ...assessmentState(decodeAssessment(data.lifestyleQuestionnaire)),
    selectedChallengeId: data.activeChallengeId,
    selectedOpportunity: null,
    hydrated: true,
    storageError: null,
  };
}

export const useAppStore = create<AppStore>()((set, get) => ({
  ...initialState,
  ...assessmentState({ kind: "empty" }),
  researchEnabled: false,
  researchEpoch: 0,
  skipped: { day: "", ids: [] },
  hydrated: false,
  storageError: null,
  selectedChallengeId: null,
  selectedOpportunity: null,
  searchQuery: "",
  categoryFilter: "All",
  hydrate: async () => {
    await initializeDatabase();
    const data = await loadPersistedAppData();
    const status = await researchStatus();
    set({ ...applyPersistedData(data), researchEnabled: status.enabled,
      skipped: { day: getLocalDateKey(), ids: status.skipped } });
  },
  setResearch: enabled => runExclusive(async () => {
    await changeResearchConsent(enabled);
    set(state => ({ researchEnabled: enabled, researchEpoch: state.researchEpoch + 1,
      selectedOpportunity: null, skipped: enabled ? state.skipped : { day: "", ids: [] } }));
  }),
  resetDevice: () => runExclusive(async () => {
    await resetLocalData();
    const data = await loadPersistedAppData();
    set(state => ({ ...applyPersistedData(data), researchEnabled: false,
      researchEpoch: state.researchEpoch + 1, skipped: { day: "", ids: [] },
      searchQuery: "", categoryFilter: "All" }));
  }),
  exportEvents: () => runExclusive(exportResearch),
  offerRound: (offer, visible) => {
    const snapshot = get();
    return runExclusive(async () => {
      const current = get();
      if (!visible() || current.rounds.some(r => r.day === offer.day) ||
          current.ruleBasedRecommendationInputs !== snapshot.ruleBasedRecommendationInputs ||
          current.challengeProgress !== snapshot.challengeProgress || current.skipped !== snapshot.skipped) return;
      set({ rounds: await saveOffer(offer) });
    });
  },
  displayed: async (match, skip = false) => {
    const { researchEpoch, researchEnabled, ruleBasedRecommendationInputs: inputs } = get();
    const day = getLocalDateKey();
    const challenge = match.challenge.id;
    if (skip) {
      if (match.round && match.round.day !== day) return null;
      const applied = await runExclusive(async () => {
        if (match.round && !get().rounds.some(r => r.day === day &&
          r.items.some(i => i.variantId === match.challenge.variantId && i.status === "offered"))) return false;
        await skipAction(day, challenge);
        set(state => ({ rounds: markAction(state.rounds, day, challenge, "skipped"),
          skipped: { day, ids: [...new Set([
            ...(state.skipped.day === day ? state.skipped.ids : []), challenge,
          ])] } }));
        return true;
      });
      if (!applied) return null;
    }
    if (!researchEnabled || !inputs) return Promise.resolve(null);
    const fit = eligibleLifestyleChallenges(toRecommenderCatalog([match.challenge]), inputs)[0];
    if (!fit) return Promise.resolve(null);
    const habits = inputs.existing_habits.value;
    const habit = habits && !habits.includes("prefer_not_to_answer") ? habits.includes(fit.habit) : null;
    const snapshot = { day, challenge, source: match.source, minutes: inputs.available_minutes_day.value, habit };
    return runExclusive(async () => {
      if (researchEpoch !== get().researchEpoch) return null;
      return recordExposure(snapshot, skip);
    });
  },
  setStorageError: (storageError) => set({ storageError }),
  chooseAnswer: (answer) => runExclusive(async () => {
    const state = get();
    const answers = { ...state.answers, [state.assessmentStep]: answer };
    await saveAssessment(
      answers,
      state.assessmentStep,
      state.hasCompletedOnboarding,
    );
    set({ answers });
  }),
  nextAssessmentStep: () => runExclusive(async () => {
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
  }),
  saveLifestyleQuestionnaire: (questionnaire) =>
    runExclusive(async () => {
      const answers = await persistLifestyleQuestionnaire(questionnaire);
      set({ ...assessmentState({ kind: "v2", answers }), hasCompletedOnboarding: true });
    }),
  saveActivityInputs: (activityInputs) => runExclusive(async () => {
    await saveActivityAssessment(activityInputs);
    set({ activityInputs });
  }),
  saveUserProfile: (userProfile) => runExclusive(async () => {
    if (!isUserProfileComplete(userProfile)) {
      throw new Error("Enter a valid name, age, and sex to save your profile.");
    }

    await persistUserProfile(userProfile);
    set({ userProfile });
  }),
  selectChallenge: (selectedChallengeId, selectedOpportunity = null) => set({ selectedChallengeId, selectedOpportunity }),
  joinChallenge: (id, opportunity, variantId) =>
    runExclusive(async () => {
      const challenge = CHALLENGES.find((item) => item.id === id);
      if (!challenge) {
        throw new Error(`Unknown challenge: ${id}`);
      }

      const progress = await setActiveChallenge(id, opportunity, variantId);
      set((state) => ({
        rounds: progress.variantId ? markAction(state.rounds, progress.participationDate, id, "joined") : state.rounds,
        activeChallengeId: id,
        selectedChallengeId: id,
        selectedOpportunity: null,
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
        rounds: justCompleted && result.progress.variantId
          ? markAction(current.rounds, result.progress.participationDate, challenge.id, "completed")
          : current.rounds,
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
