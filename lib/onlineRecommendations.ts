import { reviewedInference } from "./inferenceApproval";
import { createStore } from "zustand/vanilla";
import type { CachedPrediction, predictionCache } from "./database";
import type { ChallengeProgress } from "./domain";
import type { RuleBasedRecommendationInputs as Inputs } from "./questionnaireAdapters";
import { isRecord, validateAnswer } from "./questionnaireValidation";
import { eligibleToday, type DifficultyRanks } from "./recommendations";

const inputSchema = "gquest.difficulty.v1-draft";
const difficultyLayout = "gquest.difficulty.features.v1-draft";
// Bump with any change to the Explore disclosure or its data use.
const noticeVersion = "explore-difficulty-v1";
const fields = ["version", "challenge_id", "available_minutes_day", "corresponding_habit"] as const;

function difficultyApproval(origin: string, model: string) {
  const grant = reviewedInference();
  const now = Date.now();
  if (!grant || grant.revoked !== false || grant.purpose !== "perceived-difficulty-tiebreak" ||
      grant.origin !== origin || grant.objective !== "difficulty" || grant.model !== model ||
      grant.schema !== inputSchema || grant.features !== difficultyLayout ||
      grant.noticeVersion !== noticeVersion || !Array.isArray(grant.fields) ||
      grant.fields.length !== fields.length || !fields.every(key => grant.fields.includes(key)) ||
      !Number.isSafeInteger(grant.validFrom) || !Number.isSafeInteger(grant.expires) ||
      now < grant.validFrom || now >= grant.expires) return null;
  return grant;
}

const suitabilitySchema = "gquest.suitability.v1-draft";
const suitabilityLayout = "gquest.suitability.features.v1-draft";
// Reviewed release IDs only. Neither a build setting nor consent grants approval.
const approvedSuitabilityModels: readonly string[] = [];
export function approvedObjective(value: string | undefined, model: string) {
  if (!value || value === "difficulty") return "difficulty";
  return value === "suitability" && approvedSuitabilityModels.includes(model) ? "suitability" : null;
}
const classes = ["Easy", "Medium", "Hard"] as const;
type Activity = { state: "answered"; value: boolean } |
  { state: "unknown" | "skipped" | "untouched" | "withheld"; value: null };
type Candidate = {
  version: typeof inputSchema;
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
    challenge_id: challengeId, version: inputSchema,
    available_minutes_day: { state: "answered", value: time.value },
    corresponding_habit: habits.state !== "answered" ? { state: habits.state, value: null }
      : habits.value.includes("prefer_not_to_answer") ? { state: "withheld", value: null }
      : { state: "answered", value: habits.value.includes(habit) },
  }));
}

function scores(p: unknown, suitability = false): number[] {
  const labels = suitability ? ["unsuitable", "suitable"] : classes;
  if (!isRecord(p) || Object.keys(p).length !== labels.length) throw Error();
  const values = labels.map(label => {
    const value = p[label];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) throw Error();
    return value;
  });
  if (Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) > 1e-6) throw Error();
  return values;
}

function validateResponse(data: unknown, sent: Candidate[], model: string, schema: string) {
  const remaining = new Set(sent.map(c => c.challenge_id));
  if (!Array.isArray(data) || data.length !== remaining.size) throw Error();
  const result = new Map<string, number[]>();
  for (const row of data) {
    if (!isRecord(row) || typeof row.challenge_id !== "string" || !remaining.delete(row.challenge_id) ||
        row.schema_version !== schema || row.model_version !== model) throw Error();
    const binary = schema === suitabilitySchema;
    if (binary && row.feature_version !== suitabilityLayout) throw Error();
    result.set(row.challenge_id, scores(row.probabilities, binary));
  }
  return result;
}

type Settings = {
  objective?: "difficulty" | "suitability" | null;
  enabled: boolean;
  origin: string;
  model: string;
  ttlMs?: number;
  storage?: { cache: typeof predictionCache; digest: (text: string) => Promise<string> };
  isOffline?: () => Promise<boolean>;
};
type Session = {
  consent: boolean;
  status: "idle" | "loading" | "fallback" | "ready";
  day: string;
  ranks?: DifficultyRanks;
  expires?: number;
};

function duration(value: number | undefined, fallback: number) {
  return value && Number.isSafeInteger(value) && value > 0 && value <= 2147483647 ? value : fallback;
}

function counters() {
  return { requests: 0, cacheHits: 0, requestBytes: 0, totalLatencyMs: 0, fallbacks: 0 };
}

export function createOnlineSession(settings: Settings, send: typeof fetch = fetch, timeout = 90000) {
  const { storage, model, origin } = settings;
  const binary = settings.objective === "suitability";
  const schema = binary ? suitabilitySchema : inputSchema;
  const features = binary ? suitabilityLayout : difficultyLayout;
  // Mock transports can exercise the draft codec without a live release.
  const allowed = (settings.objective === undefined || settings.objective === "difficulty" || binary) &&
    (!binary || approvedSuitabilityModels.includes(settings.model) ||
      (send !== fetch && settings.origin === "https://synthetic.invalid"));
  const configured = allowed && settings.enabled && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(settings.origin) &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(settings.model);
  const initial: Session = { consent: false, status: "idle", day: "" };
  const state = createStore<Session>(() => initial);
  let current: AbortController | undefined;

  const ttl = duration(settings.ttlMs, 7 * 86400000);
  // Bind a session to a single review window. A replacement needs fresh consent.
  const approval = binary || !configured ? null : difficultyApproval(origin, model);
  const deadline = approval?.expires ?? Infinity;
  function enabled() {
    if (!configured || binary) return configured;
    if (!approval) return false;
    const review = difficultyApproval(origin, model);
    return review?.validFrom === approval.validFrom && review.expires === deadline;
  }
  function check(signal: AbortSignal) {
    if (signal.aborted || !enabled() || !state.getState().consent) throw Error();
  }
  let metrics = counters();
  let clearing = Promise.resolve();
  let cacheUsable = true;

  // Hydration, history edits and backgrounding must never be treated as opt-out.
  function invalidate(consent = false) {
    current?.abort();
    current = undefined;
    state.setState({ ...initial, consent: enabled() && consent }, true);
  }

  function reset(consent = false) {
    invalidate(consent);
    if (!consent && storage) {
      clearing = clearing.then(() => storage.cache.clear()).then(
        () => { cacheUsable = true; },
        () => { cacheUsable = false; },
      );
    }
    return clearing;
  }

  async function resolve(batch: Candidate[], signal: AbortSignal) {
    const result = new Map<string, number[]>();
    const fingerprints = new Map<string, string>();
    let expires = deadline;
    if (storage) {
      await clearing;
      check(signal);
      if (!cacheUsable) throw Error();
      const cached = await storage.cache.read(schema, features, model);
      check(signal);
      await Promise.all(batch.map(async candidate => {
        const id = candidate.challenge_id;
        const key = approval
          ? [approval.purpose, origin, noticeVersion, approval.validFrom, deadline, candidate]
          : candidate;
        const fingerprint = await storage.digest(JSON.stringify(key));
        check(signal);
        fingerprints.set(id, fingerprint);
        const row = cached.find(r => r.challenge_id === id);
        if (!row || row.fingerprint !== fingerprint || row.schema_version !== schema ||
            row.feature_version !== features || row.model_version !== model ||
            !Number.isSafeInteger(row.expires) || row.expires <= Date.now() ||
            row.expires > Date.now() + ttl) return;
        try {
          // Schema-tagged slots avoid a SQLite migration. Binary rows must
          // have the reserved -1 sentinel, never a third probability.
          if (binary && row.hard !== -1) throw Error();
          result.set(id, binary
            ? scores({ unsuitable: row.easy, suitable: row.medium }, true)
            : scores({ Easy: row.easy, Medium: row.medium, Hard: row.hard }));
          expires = Math.min(expires, row.expires);
        } catch { /* Corrupt cached values are misses. */ }
      }));
      check(signal);
      metrics.cacheHits += result.size;
    }
    const missing = batch.filter(c => !result.has(c.challenge_id));
    if (missing.length) {
      check(signal);
      const offline = settings.isOffline && await settings.isOffline();
      check(signal);
      if (offline) throw Error();
      const body = JSON.stringify(binary
        ? { schema_version: schema, feature_version: features, candidates: missing }
        : { candidates: missing });
      const start = Date.now();
      const counts = metrics;
      counts.requests++;
      counts.requestBytes += body.length; // Canonical IDs, enums, numbers and JSON syntax are ASCII.
      const finish = () => { counts.totalLatencyMs += Math.max(0, Date.now() - start); };
      signal.addEventListener("abort", finish);
      let data: unknown;
      try {
        const response = await send(origin + (binary ? "/api/suitability" : "/api/recommendations"), {
          method: "POST", headers: { "Content-Type": "application/json" },
          credentials: "omit", redirect: "error", signal, body,
        });
        if (!response.ok || response.redirected) throw Error();
        data = await response.json();
      } finally {
        signal.removeEventListener("abort", finish);
        if (!signal.aborted) finish();
      }
      check(signal);
      const fresh = validateResponse(data, missing, model, schema);
      const until = Math.min(deadline, Date.now() + ttl);
      expires = Math.min(expires, until);
      const rows: CachedPrediction[] = [];
      for (const [id, values] of fresh) {
        result.set(id, values);
        if (storage) rows.push({
          challenge_id: id, fingerprint: fingerprints.get(id)!, schema_version: schema,
          feature_version: features, model_version: model, expires: until,
          easy: values[0], medium: values[1], hard: binary ? -1 : values[2],
        });
      }
      check(signal);
      if (storage) await storage.cache.write(rows, signal);
    }
    check(signal);
    if (expires <= Date.now()) throw Error();
    const ranks = new Map<string, number>();
    for (const [id, values] of result) ranks.set(id, binary ? 1 - values[1] : values.indexOf(Math.max(...values)));
    return { ranks, expires };
  }

  async function request(inputs: Inputs | null, progress: Record<string, ChallengeProgress>,
    day: string, skipped: string[] = []) {
    if (!enabled()) {
      invalidate();
      return;
    }
    if (!state.getState().consent || current || !inputs) return;
    const batch = candidates(inputs, eligibleToday(inputs, progress, day, skipped));
    if (!batch.length || batch.length > 6 || (!binary && batch.some(candidate =>
      Object.keys(candidate).length !== fields.length || !fields.every(key => Object.prototype.hasOwnProperty.call(candidate, key))))) {
      invalidate(true);
      return;
    }
    const controller = new AbortController();
    current = controller;
    state.setState({ status: "loading", ranks: undefined, expires: undefined, day });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const cancelled = new Promise<never>((_, reject) => {
        controller.signal.addEventListener("abort", () => reject(Error()));
        timer = setTimeout(() => controller.abort(), Math.min(duration(timeout, 90000), deadline - Date.now()));
      });
      const ready = await Promise.race([resolve(batch, controller.signal), cancelled]);
      check(controller.signal);
      if (current === controller) state.setState({ ...ready, status: "ready" });
    } catch {
      if (current === controller) {
        metrics.fallbacks++;
        state.setState({ status: "fallback", ranks: undefined, consent: enabled() });
      }
    } finally {
      clearTimeout(timer);
      if (current === controller) current = undefined;
    }
  }

  return { get enabled() { return enabled(); }, state, reset, invalidate, request, metrics: () => ({ ...metrics }),
    clearMetrics: () => { metrics = counters(); } };
}
