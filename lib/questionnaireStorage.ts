import type { LifestyleQuestionnaire } from "./lifestyleQuestionnaire";
import type { LifestyleQuestionnaireV2 } from "./questionnaireV2";
import { convertLegacyQuestionnaire } from "./questionnaireAdapters";
import { isRecord, validateQuestionnaire } from "./questionnaireValidation";

export type StoredAssessment =
  | { kind: "empty" | "unsupported" }
  | { kind: "malformed"; recovered?: LifestyleQuestionnaireV2 }
  | { kind: "legacy"; legacy: LifestyleQuestionnaire; draft: LifestyleQuestionnaireV2 }
  | { kind: "v2"; answers: LifestyleQuestionnaireV2 };

export function validV2(input: unknown): input is LifestyleQuestionnaireV2 {
  return isRecord(input) && Object.keys(input).every(k => ["answers", "schemaVersion", "carbonContext"].includes(k)) &&
    !validateQuestionnaire(input).some(issue => issue.severity === "error");
}

// Called only on parsed SQLite JSON. Keep invalid objects away from V1 consumers.
export function decodeAssessment(input: unknown): StoredAssessment {
  if (input === null) return { kind: "empty" };
  if (!isRecord(input)) return { kind: "malformed" };
  if ("schemaVersion" in input && input.schemaVersion !== 1) {
    if (input.schemaVersion !== 2) return { kind: "unsupported" };
    return validV2(input) ? { kind: "v2", answers: input } : { kind: "malformed" };
  }
  const legacy = input.schemaVersion === 1 ? input.answers : input;
  const { questionnaire, issues } = convertLegacyQuestionnaire(legacy);
  if (issues.length) return { kind: "malformed", recovered: questionnaire };
  // The converter checked all ten numeric fields and all three retired fields.
  return { kind: "legacy", legacy: legacy as LifestyleQuestionnaire, draft: questionnaire };
}

export function parseStoredAssessment(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) ?? undefined;
  } catch {
    return undefined;
  }
}
