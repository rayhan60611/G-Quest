import { createStore } from "zustand/vanilla";
import type { ChallengeProgress } from "./domain";
import type { RuleBasedRecommendationInputs as Inputs } from "./questionnaireAdapters";
import { isRecord, validateAnswer } from "./questionnaireValidation";
import { eligibleToday, type DifficultyRanks } from "./recommendations";

const schema = "gquest.difficulty.v1-draft";
const classes = ["Easy", "Medium", "Hard"] as const;
type Activity = { state: "answered"; value: boolean } |
  { state: "unknown" | "skipped" | "untouched" | "withheld"; value: null };
type Candidate = {
  version: typeof schema;
  challenge_id: string;
  available_minutes_day: { state: "answered"; value: number };
  corresponding_habit: Activity;
};

function candidates(inputs: Inputs, eligible: ReturnType<typeof eligibleToday>): Candidate[] {
  const time = inputs.available_minutes_day;
  const habits = inputs.existing_habits;
  if (validateAnswer("available_minutes_day", time) || time.state !== "answered" ||
      validateAnswer("existing_habits", habits)) return [];
  return eligible.map(({ challengeId, habit }) => ({
    challenge_id: challengeId, version: schema,
    available_minutes_day: { state: "answered", value: time.value },
    corresponding_habit: habits.state !== "answered" ? { state: habits.state, value: null }
      : habits.value.includes("prefer_not_to_answer") ? { state: "withheld", value: null }
      : { state: "answered", value: habits.value.includes(habit) },
  }));
}

function validateResponse(data: unknown, sent: Candidate[], model: string): DifficultyRanks {
  const remaining = new Set(sent.map(c => c.challenge_id));
  if (!Array.isArray(data) || data.length !== remaining.size) throw Error();
  const result = new Map<string, number>();
  for (const row of data) {
    if (!isRecord(row) || typeof row.challenge_id !== "string" || !remaining.delete(row.challenge_id) ||
        row.schema_version !== schema || row.model_version !== model) throw Error();
    const p = row.probabilities;
    if (!isRecord(p) || Object.keys(p).length !== 3) throw Error();
    const values = classes.map(label => {
      const value = p[label];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) throw Error();
      return value;
    });
    if (Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) > 1e-6) throw Error();
    // Modal perceived difficulty, with the same class tie order as evaluation.
    result.set(row.challenge_id, values.indexOf(Math.max(...values)));
  }
  return result;
}

type Settings = { enabled: boolean; origin: string; model: string };
type Session = {
  consent: boolean;
  status: "idle" | "loading" | "fallback" | "ready";
  day: string;
  ranks?: DifficultyRanks;
};

// Memory only. One session is shared by Home, Explore and Completed.
export function createOnlineSession(settings: Settings, send: typeof fetch = fetch, timeout = 5000) {
  const enabled = settings.enabled && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(settings.origin) &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(settings.model);
  const initial: Session = { consent: false, status: "idle", day: "" };
  const state = createStore<Session>(() => initial);
  let current: AbortController | undefined;

  function reset(consent = false) {
    current?.abort();
    current = undefined;
    state.setState({ ...initial, consent: enabled && consent }, true);
  }

  async function request(inputs: Inputs | null, progress: Record<string, ChallengeProgress>,
    day: string, skipped: string[] = []) {
    if (!enabled || !state.getState().consent || current || !inputs) return;
    const batch = candidates(inputs, eligibleToday(inputs, progress, day, skipped));
    if (!batch.length || batch.length > 6) return;
    const controller = new AbortController();
    current = controller;
    state.setState({ status: "loading", ranks: undefined, day });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(Error()); }, timeout);
      });
      const response = send(settings.origin + "/api/recommendations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "omit", redirect: "error", signal: controller.signal,
        body: JSON.stringify({ candidates: batch }),
      }).then(r => {
        if (!r.ok || r.redirected) throw Error();
        return r.json();
      });
      const ranks = validateResponse(await Promise.race([response, deadline]), batch, settings.model);
      if (current === controller) state.setState({ ranks, status: "ready" });
    } catch {
      if (current === controller) state.setState({ status: "fallback", ranks: undefined });
    } finally {
      clearTimeout(timer);
      if (current === controller) current = undefined;
    }
  }

  return { enabled, state, reset, request };
}
