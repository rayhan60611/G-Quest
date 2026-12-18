import type { LifestyleQuestionnaire } from "@/lib/lifestyleQuestionnaire";

export type FootprintCategory = "transport" | "energy" | "diet" | "waste";

export type CommuteMode =
  | "car"
  | "public_transit"
  | "walk"
  | "bicycle"
  | "remote";

export type HousingType = "apartment" | "shared_flat" | "house";

export type HeatingHabit = "low" | "moderate" | "high";

export type DietType =
  | "omnivore_frequent_meat"
  | "omnivore_moderate_meat"
  | "flexitarian"
  | "vegetarian"
  | "vegan";

export type PlasticFrequency = "rarely" | "sometimes" | "often" | "always";

export type DifficultyLevel = "easy" | "medium" | "hard";

export type WeeklyCo2eBreakdown = Record<FootprintCategory, number>;

export type UserAssessmentProfile = {
  respondentId?: string;
  commuteMode?: CommuteMode | null;
  commuteDistanceKm?: number | null;
  hasBicycle?: boolean | null;
  housingType?: HousingType | null;
  heatingHabit?: HeatingHabit | null;
  dietType?: DietType | null;
  singleUsePlasticFreq?: PlasticFrequency | null;
  preferredDifficulty?: DifficultyLevel | null;
  feasibleTimePerDayMins?: number | null;
  estimatedWeeklyCo2eKg?: Partial<WeeklyCo2eBreakdown> | null;
  topFootprintCategory?: FootprintCategory | null;
  questionnaire?: LifestyleQuestionnaire | null;
};

export type RecommenderChallengeItem = {
  id: string;
  title: string;
  category: FootprintCategory;
  difficulty: DifficultyLevel;
  durationDays: number;
  estimatedWeeklyCo2eReductionKg: number;
  requiredTimePerDayMins: number;
  requiresBicycle?: boolean;
  maxCommuteDistanceKm?: number;
  requiresHouse?: boolean;
  isStarter?: boolean;
  tags?: string[];
};

export type UserParticipationHistory = {
  activeChallengeIds?: string[];
  completedChallengeIds?: string[];
  skippedChallengeIds?: string[];
};

export type RecommendationSource = "ml" | "rules";

export type RecommendationOutput = {
  challengeId: string;
  reason: string;
  score: number;
  estimatedWeeklyCo2eReductionKg?: number;
  source: RecommendationSource;
};

export type RecommenderInput = {
  ruleBasedRecommendationInputs?: import("../../../lib/questionnaireAdapters").RuleBasedRecommendationInputs | null;
  profile: UserAssessmentProfile | null | undefined;
  catalog: RecommenderChallengeItem[];
  history?: UserParticipationHistory | null;
  limit?: number;
};

export type MlModelPredictor = (
  input: RecommenderInput,
) => Promise<RecommendationOutput[] | null | undefined> | RecommendationOutput[] | null | undefined;
