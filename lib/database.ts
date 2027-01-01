import { insertOffer, readRounds, roundSchema } from "./roundStorage";
import type { Round } from "./rounds";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SQLite from "expo-sqlite";
import { INPUT_LIMITS, type ActivityInputs } from "@/lib/carbonCalculator";
import { challengeForLink, type Challenge } from "@/lib/challenges";
import {
  createAnonymousProfile,
  isAnimalAvatarId,
} from "@/lib/anonymousProfile";
import type { AnonymousProfile } from "@/lib/anonymousProfile";
import { isUserProfileComplete, isUserSex } from "@/lib/userProfile";
import type { UserProfile } from "@/lib/userProfile";
import type {
  ChallengeActivity,
  ChallengeProgress,
  PersistedAppData,
} from "@/lib/domain";
import type { LifestyleQuestionnaireV2 } from "./questionnaireV2";
import { decodeAssessment, parseStoredAssessment, validV2 } from "./questionnaireStorage";
import { sumLedger, type PointsTransaction } from "@/lib/points";
import {
  acquireDatabaseOwnership,
  releaseDatabaseOwnership,
} from "@/lib/databaseOwnership";
import {
  applyCheckIn,
  canTransition,
  CHALLENGE_PERIOD_DAYS,
  challengeDeadline,
  getLocalDateKey,
  isParticipationStatus,
  mapLegacyProgress,
  planAttempt,
} from "@/lib/participation";

import { buildEstimateRecord, impactEstimateSchema, insertEstimate, readEstimates, type StoredEstimate } from "./impactEstimate";
import { expose, exportInteractions, logParticipation, researchEnabled, researchSchema, setConsent, type Exposure } from "./research";

const DATABASE_NAME = "greenquest.db";
const LEGACY_STORAGE_KEY = "greenquest-nova-storage";
const LEGACY_MIGRATION_KEY = "legacy_async_storage_migrated";
const SCHEMA_VERSION = 11;

type ProfileRow = {
  anonymous_name: string | null;
  animal_avatar_id: string | null;
  user_name: string | null;
  user_age: number | null;
  user_sex: string | null;
  user_photo_data_uri: string | null;
  answers_json: string;
  lifestyle_questionnaire_json: string | null;
  assessment_step: number;
  onboarding_complete: number;
  active_challenge_id: string | null;
  green_points: number;
};

type ActivityAssessmentRow = {
  car_km_per_week: number;
  electricity_kwh_per_week: number;
};

/** Legacy per-challenge row, read only to migrate it into participation. */
type ProgressRow = {
  challenge_id: string;
  progress_count: number;
  points_awarded: number;
  started_at: string;
  completed_at: string | null;
};

type ParticipationRow = {
  variant_id: string | null;
  participation_id: string;
  challenge_id: string;
  participation_date: string;
  status: string;
  progress_count: number;
  joined_at: string;
  completed_at: string | null;
  awarded_points: number;
  deadline_at: string | null;
  failed_at: string | null;
  completed_date: string | null;
};

type ActivityRow = {
  id: string;
  challenge_id: string;
  participation_id: string | null;
  label: string;
  category: string;
  day_label: string;
  created_at: string;
  points_awarded: number;
};

type TransactionRow = {
  transaction_id: string;
  participation_id: string;
  points: number;
  reason: string;
  awarded_at: string;
};

type LegacyEnvelope = {
  state?: unknown;
};

type LegacyState = {
  answers?: unknown;
  assessmentStep?: unknown;
  hasCompletedOnboarding?: unknown;
};

export type CheckInResult = {
  logged: boolean;
  progress: ChallengeProgress;
  activity: ChallengeActivity | null;
  greenPoints: number;
  /**
   * The award this check-in recorded: set only by the check-in that completes
   * a participation with a reward. Null for every other check-in, including
   * retries and check-ins that lose a race to another one.
   */
  transaction: PointsTransaction | null;
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAnswers(value: unknown): Record<number, string> {
  if (!isRecord(value)) {
    return {};
  }

  const answers: Record<number, string> = {};
  for (const [key, answer] of Object.entries(value)) {
    const step = Number(key);
    if (Number.isInteger(step) && step >= 0 && step <= 3 && typeof answer === "string") {
      answers[step] = answer;
    }
  }
  return answers;
}

function parseActivityInputs(value: string | null): ActivityInputs | null {
  if (value === null) {
    return null;
  }

  const parsed: unknown = JSON.parse(value);
  if (
    !isRecord(parsed) ||
    typeof parsed.carKmPerWeek !== "number" ||
    !Number.isFinite(parsed.carKmPerWeek) ||
    parsed.carKmPerWeek < 0 ||
    typeof parsed.electricityKwhPerWeek !== "number" ||
    !Number.isFinite(parsed.electricityKwhPerWeek) ||
    parsed.electricityKwhPerWeek < 0
  ) {
    throw new Error("Saved activity inputs are invalid. Please retry storage initialization.");
  }

  return {
    carKmPerWeek: parsed.carKmPerWeek,
    electricityKwhPerWeek: parsed.electricityKwhPerWeek,
  };
}

async function migrateLegacyAsyncStorage(db: SQLite.SQLiteDatabase): Promise<void> {
  const migration = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_meta WHERE key = ?",
    LEGACY_MIGRATION_KEY,
  );
  if (migration) {
    return;
  }

  const raw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
  let state: LegacyState = {};
  if (raw) {
    let envelope: unknown;
    try {
      envelope = JSON.parse(raw) as unknown;
    } catch (error) {
      throw new Error("Legacy app data could not be read; it was left unchanged.", {
        cause: error,
      });
    }

    if (!isRecord(envelope)) {
      throw new Error("Legacy app data has an unexpected format; it was left unchanged.");
    }
    const root = envelope as LegacyEnvelope;
    const candidate = isRecord(root.state) ? root.state : envelope;
    state = candidate as LegacyState;
  }

  const answers = parseAnswers(state.answers);
  const assessmentStep =
    typeof state.assessmentStep === "number" &&
    Number.isInteger(state.assessmentStep) &&
    state.assessmentStep >= 0 &&
    state.assessmentStep <= 3
      ? state.assessmentStep
      : 0;
  const onboardingComplete = state.hasCompletedOnboarding === true;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `      UPDATE app_profile
       SET answers_json = ?, assessment_step = ?, onboarding_complete = ?
       WHERE id = 1`,
      JSON.stringify(answers),
      assessmentStep,
      onboardingComplete ? 1 : 0,
    );
    await db.runAsync(
      "INSERT INTO app_meta (key, value) VALUES (?, ?)",
      LEGACY_MIGRATION_KEY,
      "1",
    );
  });
}

/**
 * v4: one participation per challenge per local calendar day, with a reward
 * transaction per completed participation. Existing challenge_progress rows
 * are copied (never completed or re-scored), existing activity_log rows keep a
 * NULL participation_id, and app_profile.green_points is not modified.
 * challenge_progress is left in place, unused.
 */
async function migrateToParticipations(
  db: SQLite.SQLiteDatabase,
  targetVersion = 4,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS participation (
        participation_id TEXT PRIMARY KEY NOT NULL,
        challenge_id TEXT NOT NULL,
        participation_date TEXT NOT NULL,
        status TEXT NOT NULL
          CHECK (status IN ('Joined', 'In Progress', 'Completed')),
        progress_count INTEGER NOT NULL DEFAULT 0,
        joined_at TEXT NOT NULL,
        completed_at TEXT,
        awarded_points INTEGER NOT NULL DEFAULT 0,
        UNIQUE (challenge_id, participation_date)
      );

      CREATE TABLE IF NOT EXISTS green_points_transaction (
        transaction_id TEXT PRIMARY KEY NOT NULL,
        participation_id TEXT NOT NULL UNIQUE,
        points INTEGER NOT NULL,
        reason TEXT NOT NULL,
        awarded_at TEXT NOT NULL,
        FOREIGN KEY (participation_id)
          REFERENCES participation(participation_id)
          ON DELETE CASCADE
      );

      ALTER TABLE activity_log ADD COLUMN participation_id TEXT
        REFERENCES participation(participation_id);
    `);

    const legacyRows = await db.getAllAsync<ProgressRow>(
      `SELECT challenge_id, progress_count, points_awarded, started_at, completed_at
       FROM challenge_progress`,
    );
    for (const legacy of legacyRows) {
      const migrated = mapLegacyProgress(legacy);
      const participationId = createId();
      await db.runAsync(
        `INSERT INTO participation
           (participation_id, challenge_id, participation_date, status,
            progress_count, joined_at, completed_at, awarded_points)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        participationId,
        legacy.challenge_id,
        migrated.participationDate,
        migrated.status,
        migrated.progressCount,
        migrated.joinedAt,
        migrated.completedAt,
        migrated.awardedPoints,
      );
      if (migrated.status === "Completed" && migrated.awardedPoints > 0) {
        await db.runAsync(
          `INSERT INTO green_points_transaction
             (transaction_id, participation_id, points, reason, awarded_at)
           VALUES (?, ?, ?, ?, ?)`,
          createId(),
          participationId,
          migrated.awardedPoints,
          "Migrated completion",
          migrated.completedAt ?? migrated.joinedAt,
        );
      }
    }

    await db.execAsync(`PRAGMA user_version = ${targetVersion};`);
  });
}

async function createDatabase(): Promise<SQLite.SQLiteDatabase> {
  // On web only one tab can open the database, so take ownership first and
  // never reach SQLite when another tab holds it. The lock stays held while the
  // connection is open; it is released only if initialization fails.
  await acquireDatabaseOwnership();
  let db: SQLite.SQLiteDatabase | undefined;
  try {
    db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    return await prepareDatabase(db);
  } catch (error) {
    await db?.closeAsync().catch(() => undefined);
    releaseDatabaseOwnership();
    throw error;
  }
}

/**
 * Schema 9: every accepted challenge has a persisted seven-day deadline and, once
 * it expires unfinished, a persisted failure time. Existing rows keep their data.
 * Deadlines are backfilled from the stored acceptance time, and the research event
 * table is rebuilt only to allow the new 'failure' kind.
 */
async function migrateToDeadlines(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(participation)");
  if (!columns.some(column => column.name === "deadline_at")) {
    await db.execAsync("ALTER TABLE participation ADD COLUMN deadline_at TEXT;");
  }
  if (!columns.some(column => column.name === "failed_at")) {
    await db.execAsync("ALTER TABLE participation ADD COLUMN failed_at TEXT;");
  }
  await db.execAsync(`UPDATE participation
    SET deadline_at = strftime('%Y-%m-%dT%H:%M:%fZ', joined_at, '+${CHALLENGE_PERIOD_DAYS} days')
    WHERE deadline_at IS NULL`);
  const events = await db.getFirstAsync<{ sql: string }>(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'research_event'");
  if (events && !events.sql.includes("'failure'")) {
    await db.execAsync(`
      CREATE TABLE research_event_v9 (
        id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
        opportunity TEXT NOT NULL REFERENCES research_opportunity(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('exposure','acceptance','skip','start','completion','failure')),
        occurred_at TEXT NOT NULL,
        UNIQUE(opportunity, kind)
      );
      INSERT INTO research_event_v9(rowid, id, opportunity, kind, occurred_at)
        SELECT rowid, id, opportunity, kind, occurred_at FROM research_event ORDER BY rowid;
      DROP TABLE research_event;
      ALTER TABLE research_event_v9 RENAME TO research_event;
    `);
  }
}

/**
 * Schema 11: one seven-day attempt can span several local days. Adds
 * participation.completed_date (the local day of completion; legacy completions
 * were same-day, so it is backfilled from participation_date) and a trigger that
 * refuses to create a second open attempt for a challenge. Existing rows are never
 * rewritten otherwise: legacy duplicate unfinished rows keep their deadlines and
 * expire normally, and only the newest row of a challenge is its current attempt.
 */
async function migrateToAttempts(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(participation)");
  if (!columns.some(column => column.name === "completed_date")) {
    await db.execAsync("ALTER TABLE participation ADD COLUMN completed_date TEXT;");
  }
  await db.execAsync(`
    UPDATE participation SET completed_date = participation_date
      WHERE status = 'Completed' AND completed_date IS NULL;
    CREATE TRIGGER IF NOT EXISTS participation_one_open_attempt BEFORE INSERT ON participation
    WHEN COALESCE((SELECT failed_at IS NULL AND status <> 'Completed'
                          AND (deadline_at IS NULL OR deadline_at > NEW.joined_at)
                     FROM participation WHERE challenge_id = NEW.challenge_id
                     ORDER BY joined_at DESC, rowid DESC LIMIT 1), 0)
    BEGIN SELECT RAISE(ABORT, 'This challenge already has an open attempt.'); END;
  `);
}

async function prepareDatabase(db: SQLite.SQLiteDatabase): Promise<SQLite.SQLiteDatabase> {
  await db.execAsync("PRAGMA foreign_keys = ON;");

  const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  if (!version) {
    throw new Error("Could not read the local database schema version.");
  }
  if (version.user_version > SCHEMA_VERSION) {
    throw new Error("The local database was created by a newer app version.");
  }

  if (version.user_version < 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS app_profile (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          answers_json TEXT NOT NULL DEFAULT '{}',
          assessment_step INTEGER NOT NULL DEFAULT 0,
          onboarding_complete INTEGER NOT NULL DEFAULT 0,
          active_challenge_id TEXT,
          green_points INTEGER NOT NULL DEFAULT 0
        );
        INSERT OR IGNORE INTO app_profile (id) VALUES (1);

        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS activity_assessment (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          car_km_per_week REAL NOT NULL,
          electricity_kwh_per_week REAL NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS challenge_progress (
          challenge_id TEXT PRIMARY KEY NOT NULL,
          progress_count INTEGER NOT NULL DEFAULT 0,
          points_awarded INTEGER NOT NULL DEFAULT 0,
          started_at TEXT NOT NULL,
          completed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS activity_log (
          id TEXT PRIMARY KEY NOT NULL,
          challenge_id TEXT NOT NULL,
          label TEXT NOT NULL,
          category TEXT NOT NULL,
          day_label TEXT NOT NULL,
          created_at TEXT NOT NULL,
          points_awarded INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS activity_log_created_at
          ON activity_log (created_at DESC);
      `);
      await db.execAsync("PRAGMA user_version = 1;");
    });
  }

  if (version.user_version < 2) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE app_profile ADD COLUMN anonymous_name TEXT;
        ALTER TABLE app_profile ADD COLUMN animal_avatar_id TEXT;
        PRAGMA user_version = 2;
      `);
    });
  }

  if (version.user_version < 3) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE app_profile ADD COLUMN user_name TEXT;
        ALTER TABLE app_profile ADD COLUMN user_age INTEGER;
        ALTER TABLE app_profile ADD COLUMN user_sex TEXT;
        ALTER TABLE app_profile ADD COLUMN user_photo_data_uri TEXT;
        PRAGMA user_version = 3;
      `);
    });
  }

  if (version.user_version < 4) {
    await migrateToParticipations(db);
  }

  if (version.user_version < 5) {
    const columns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(app_profile)",
    );
    const hasQuestionnaireColumn = columns.some(
      (column) => column.name === "lifestyle_questionnaire_json",
    );
    await db.withTransactionAsync(async () => {
      if (!hasQuestionnaireColumn) {
        await db.execAsync(
          "ALTER TABLE app_profile ADD COLUMN lifestyle_questionnaire_json TEXT;",
        );
      }
      await db.execAsync("PRAGMA user_version = 5;");
    });
  }

  // Repair: a database from 986cd62 reached v4 through the questionnaire
  // migration and so skipped the participation migration. The version number
  // cannot detect it (it may already be stamped 5), so check the table itself.
  const participationTable = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'participation'",
  );
  if (!participationTable) {
    await migrateToParticipations(db, 5);
  }
  if (version.user_version < 6) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(researchSchema);
      await db.execAsync("PRAGMA user_version = 6;");
    });
  }

  if (version.user_version < 7) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE prediction_cache (
          challenge_id TEXT PRIMARY KEY NOT NULL,
          fingerprint TEXT NOT NULL,
          schema_version TEXT NOT NULL,
          feature_version TEXT NOT NULL,
          model_version TEXT NOT NULL,
          expires INTEGER NOT NULL,
          easy REAL NOT NULL, medium REAL NOT NULL, hard REAL NOT NULL
        );
        PRAGMA user_version = 7;
      `);
    });
  }
  if (version.user_version < 8) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(roundSchema);
      await db.execAsync("PRAGMA user_version = 8;");
    });
  }
  if (version.user_version < 9) {
    await db.withTransactionAsync(async () => {
      await migrateToDeadlines(db);
      await db.execAsync("PRAGMA user_version = 9;");
    });
  }
  if (version.user_version < 10) {
    // Schema 10: historical carbon estimates. Only adds tables, indexes and triggers.
    await db.withTransactionAsync(async () => {
      await db.execAsync(impactEstimateSchema);
      await db.execAsync("PRAGMA user_version = 10;");
    });
  }
  if (version.user_version < 11) {
    await db.withTransactionAsync(async () => {
      await migrateToAttempts(db);
      await db.execAsync("PRAGMA user_version = 11;");
    });
  }
  await db.runAsync("DELETE FROM prediction_cache WHERE expires <= ?", Date.now());
  await migrateLegacyAsyncStorage(db);
  await ensureAnonymousProfile(db);
  return db;
}

async function ensureAnonymousProfile(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{
    anonymous_name: string | null;
    animal_avatar_id: string | null;
  }>(
    "SELECT anonymous_name, animal_avatar_id FROM app_profile WHERE id = 1",
  );
  if (!row) {
    throw new Error("The local app profile is missing.");
  }

  if (row.anonymous_name && isAnimalAvatarId(row.animal_avatar_id)) {
    return;
  }

  const anonymousProfile = createAnonymousProfile();
  await db.runAsync(
    `UPDATE app_profile
     SET anonymous_name = ?, animal_avatar_id = ?
     WHERE id = 1`,
    anonymousProfile.displayName,
    anonymousProfile.avatarId,
  );
}

function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = createDatabase().catch((error: unknown) => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

export async function saveOffer(offer: Round) {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    if (offer.day !== getLocalDateKey()) throw Error("Expired recommendation");
    await insertOffer(db, offer);
  });
  return readRounds(db);
}

export async function skipAction(day: string, categoryId: string) {
  const db = await getDatabase();
  await db.runAsync(`UPDATE round_action SET status='skipped'
    WHERE round_id=? AND category_id=? AND status='offered'`, "round:" + day, categoryId);
}

const PARTICIPATION_COLUMNS = `
  (SELECT variant_id FROM round_action WHERE participation_id=p.participation_id) AS variant_id,
  participation_id, challenge_id, participation_date, status,
  progress_count, joined_at, completed_at, awarded_points, deadline_at, failed_at, completed_date`;

function mapParticipation(row: ParticipationRow): ChallengeProgress {
  if (!isParticipationStatus(row.status)) {
    throw new Error(`Unknown participation status in local data: ${row.status}`);
  }

  return {
    ...(row.variant_id ? { variantId: row.variant_id } : {}),
    challengeId: row.challenge_id,
    participationId: row.participation_id,
    participationDate: row.participation_date,
    status: row.status,
    progressCount: row.progress_count,
    pointsAwarded: row.awarded_points,
    startedAt: row.joined_at,
    completedAt: row.completed_at,
    completedDate: row.completed_date,
    deadlineAt: row.deadline_at,
    failedAt: row.failed_at,
  };
}

/**
 * The attempt a challenge is currently on: its newest participation (by acceptance
 * time) when that is open, failed, or completed today. Older rows never take part,
 * so a legacy unfinished row cannot interfere with the newest attempt or a retry.
 * An attempt completed on an earlier day is history, so it returns null.
 */
async function getCurrentAttempt(
  db: SQLite.SQLiteDatabase,
  challengeId: string,
  todayKey: string,
): Promise<ParticipationRow | null> {
  const row = await db.getFirstAsync<ParticipationRow>(
    `SELECT ${PARTICIPATION_COLUMNS} FROM participation AS p
     WHERE challenge_id = ? ORDER BY joined_at DESC, rowid DESC LIMIT 1`,
    challengeId,
  );
  if (!row) return null;
  if (row.failed_at || row.status !== "Completed") return row;
  return row.completed_date === todayKey ? row : null;
}

// The profile balance is a cache. Repair it from the award ledger without
// creating another award or rewriting any participation or historical entry.
async function syncGreenPoints(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ total: number }>(
    "SELECT COALESCE(SUM(points), 0) AS total FROM green_points_transaction",
  );
  if (!row || !Number.isSafeInteger(row.total) || row.total < 0) {
    throw new Error("Invalid GreenPoints ledger total.");
  }
  await db.runAsync(
    "UPDATE app_profile SET green_points = ? WHERE id = 1 AND green_points <> ?",
    row.total, row.total,
  );
  return row.total;
}

function mapActivity(row: ActivityRow): ChallengeActivity {
  if (!["Mobility", "Food", "Energy", "Waste"].includes(row.category)) {
    throw new Error(`Unknown challenge category in local activity history: ${row.category}`);
  }

  return {
    id: row.id,
    challengeId: row.challenge_id,
    participationId: row.participation_id,
    label: row.label,
    category: row.category as ChallengeActivity["category"],
    day: row.day_label,
    createdAt: row.created_at,
    pointsAwarded: row.points_awarded,
  };
}

function mapTransaction(row: TransactionRow): PointsTransaction {
  return {
    transactionId: row.transaction_id,
    participationId: row.participation_id,
    points: row.points,
    reason: row.reason,
    awardedAt: row.awarded_at,
  };
}

export async function initializeDatabase(): Promise<void> {
  await getDatabase();
}

/**
 * Marks every accepted challenge whose persisted deadline has passed without
 * completion as failed, exactly once, and logs the research failure event when
 * research is on. Never fails a challenge before its deadline. Safe to repeat.
 */
async function expireParticipations(db: SQLite.SQLiteDatabase, now: Date): Promise<number> {
  const nowIso = now.toISOString();
  let expired = 0;
  await db.withTransactionAsync(async () => {
    const due = await db.getAllAsync<{ participation_id: string }>(
      `SELECT participation_id FROM participation
       WHERE failed_at IS NULL AND status <> 'Completed'
         AND deadline_at IS NOT NULL AND deadline_at <= ?
       ORDER BY deadline_at, participation_id`, nowIso);
    for (const { participation_id } of due) {
      const marked = await db.runAsync(
        `UPDATE participation SET failed_at = ?
         WHERE participation_id = ? AND failed_at IS NULL AND status <> 'Completed'`,
        nowIso, participation_id);
      if (marked.changes === 1) {
        expired++;
        await logParticipation(db, participation_id, "failure");
      }
    }
  });
  return expired;
}

/** Evaluates deadlines now. Returns how many challenges were newly marked failed. */
export async function evaluateChallengeDeadlines(now: Date = new Date()): Promise<number> {
  return expireParticipations(await getDatabase(), now);
}

export type ChallengeLifecycle = {
  participationId: string;
  challengeId: string;
  acceptedAt: string;
  deadlineAt: string | null;
  outcome: "open" | "completed" | "failed";
  status: string;
  completedAt: string | null;
  failedAt: string | null;
};

/** Acceptance time, deadline and final outcome of every accepted challenge. */
export async function loadChallengeLifecycle(): Promise<ChallengeLifecycle[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ParticipationRow>(
    `SELECT ${PARTICIPATION_COLUMNS} FROM participation AS p ORDER BY joined_at, participation_id`);
  return rows.map(row => ({
    participationId: row.participation_id,
    challengeId: row.challenge_id,
    acceptedAt: row.joined_at,
    deadlineAt: row.deadline_at,
    outcome: row.failed_at ? "failed" : row.status === "Completed" ? "completed" : "open",
    status: row.status,
    completedAt: row.completed_at,
    failedAt: row.failed_at,
  }));
}

export async function loadPersistedAppData(): Promise<PersistedAppData> {
  const db = await getDatabase();
  try {
    await expireParticipations(db, new Date());
  } catch {
    // A failed evaluation must never block the app. It is retried on the next load.
  }
  const profile = await db.getFirstAsync<ProfileRow>(
    `SELECT anonymous_name, animal_avatar_id, user_name, user_age, user_sex,
            user_photo_data_uri, answers_json, lifestyle_questionnaire_json,
            assessment_step, onboarding_complete, active_challenge_id, green_points
     FROM app_profile WHERE id = 1`,
  );
  if (!profile) {
    throw new Error("The local app profile is missing.");
  }
  if (!profile.anonymous_name || !isAnimalAvatarId(profile.animal_avatar_id)) {
    throw new Error("The anonymous profile is invalid. Please retry storage initialization.");
  }

  const assessment = await db.getFirstAsync<ActivityAssessmentRow>(
    `SELECT car_km_per_week, electricity_kwh_per_week
     FROM activity_assessment WHERE id = 1`,
  );
  const progressRows = await db.getAllAsync<ParticipationRow>(
    `SELECT ${PARTICIPATION_COLUMNS} FROM participation AS p
     WHERE p.rowid = (
       SELECT rowid FROM participation WHERE challenge_id = p.challenge_id
       ORDER BY joined_at DESC, rowid DESC LIMIT 1
     )`,
  );
  const completed = await db.getFirstAsync<{ total: number }>(
    "SELECT COUNT(*) AS total FROM participation WHERE status = 'Completed'",
  );
  const activityRows = await db.getAllAsync<ActivityRow>(
    `SELECT id, challenge_id, participation_id, label, category, day_label,
            created_at, points_awarded
     FROM activity_log ORDER BY created_at DESC`,
  );
  // Includes rows written by the participation migration ("Migrated completion").
  // rowid breaks ties between awards recorded in the same millisecond.
  const transactionRows = await db.getAllAsync<TransactionRow>(
    `SELECT transaction_id, participation_id, points, reason, awarded_at
     FROM green_points_transaction ORDER BY awarded_at DESC, rowid DESC`,
  );

  const greenPoints = sumLedger(transactionRows);
  if (profile.green_points !== greenPoints) {
    // Re-read inside the transaction so a concurrent award cannot be overwritten.
    await db.withTransactionAsync(async () => {
      await syncGreenPoints(db);
    });
  }

  return {
    anonymousProfile: {
      displayName: profile.anonymous_name,
      avatarId: profile.animal_avatar_id,
    } satisfies AnonymousProfile,
    userProfile: {
      name: profile.user_name,
      age:
        typeof profile.user_age === "number" &&
        Number.isInteger(profile.user_age) &&
        profile.user_age >= 1 &&
        profile.user_age <= 120
          ? profile.user_age
          : null,
      sex: isUserSex(profile.user_sex) ? profile.user_sex : null,
      photoDataUri:
        typeof profile.user_photo_data_uri === "string" &&
        profile.user_photo_data_uri.startsWith("data:image/jpeg;base64,")
          ? profile.user_photo_data_uri
          : null,
    },
    assessmentStep: profile.assessment_step,
    answers: parseAnswers(JSON.parse(profile.answers_json) as unknown),
    lifestyleQuestionnaire: parseStoredAssessment(profile.lifestyle_questionnaire_json),
    hasCompletedOnboarding: profile.onboarding_complete === 1,
    activityInputs: assessment
      ? {
          carKmPerWeek: assessment.car_km_per_week,
          electricityKwhPerWeek: assessment.electricity_kwh_per_week,
        }
      : null,
    activeChallengeId: profile.active_challenge_id,
    rounds: await readRounds(db),
    challengeProgress: Object.fromEntries(
      progressRows.map((row) => [row.challenge_id, mapParticipation(row)]),
    ),
    activities: activityRows.map(mapActivity),
    greenPoints,
    pointsTransactions: transactionRows.map(mapTransaction),
    completedCount: completed?.total ?? 0,
  };
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  // The store validates too. Storage refuses an invalid profile on its own.
  if (!isUserProfileComplete(profile) ||
      (profile.photoDataUri !== null && typeof profile.photoDataUri !== "string")) {
    throw new Error("Enter a valid name, age, and sex to save your profile.");
  }
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE app_profile
     SET user_name = ?, user_age = ?, user_sex = ?, user_photo_data_uri = ?
     WHERE id = 1`,
    profile.name,
    profile.age,
    profile.sex,
    profile.photoDataUri,
  );
}

export async function saveAssessment(
  answers: Record<number, string>,
  assessmentStep: number,
  hasCompletedOnboarding: boolean,
): Promise<void> {
  if (!Number.isInteger(assessmentStep) || assessmentStep < 0 || assessmentStep > 3 ||
      typeof hasCompletedOnboarding !== "boolean" ||
      !answers || typeof answers !== "object" || Array.isArray(answers) ||
      Object.values(answers).some(value => typeof value !== "string")) {
    throw new Error("Invalid assessment progress.");
  }
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE app_profile
     SET answers_json = ?, assessment_step = ?, onboarding_complete = ?
     WHERE id = 1`,
    JSON.stringify(answers),
    assessmentStep,
    hasCompletedOnboarding ? 1 : 0,
  );
}

export async function saveLifestyleQuestionnaire(
  questionnaire: LifestyleQuestionnaireV2,
): Promise<LifestyleQuestionnaireV2> {
  const json = JSON.stringify(questionnaire);
  const snapshot = parseStoredAssessment(json);
  if (!validV2(questionnaire) || !validV2(snapshot)) {
    throw new Error("Please review the assessment before saving.");
  }
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ lifestyle_questionnaire_json: string | null }>(
      "SELECT lifestyle_questionnaire_json FROM app_profile WHERE id = 1",
    );
    if (!row) throw new Error("Missing local profile.");
    const raw = row.lifestyle_questionnaire_json;
    const previous = decodeAssessment(parseStoredAssessment(raw));
    if (previous.kind === "unsupported") throw new Error("Unsupported assessment version.");
    const prior = previous.kind === "v2" ? previous.answers.answers : null;
    if (!prior || (["available_minutes_day", "existing_habits"] as const).some(field => {
      return JSON.stringify(prior[field]) !== JSON.stringify(snapshot.answers[field]);
    })) {
      await db.execAsync("DELETE FROM prediction_cache");
    }
    if (previous.kind === "legacy" || previous.kind === "malformed") {
      // Never replace a prior backup, even if an older app wrote another record.
      await db.runAsync(
        "INSERT INTO app_meta (key, value) VALUES (?, ?)",
        "assessment_backup_" + previous.kind + "_" + createId(),
        raw,
      );
    }
    const result = await db.runAsync(
      "UPDATE app_profile SET lifestyle_questionnaire_json = ?, onboarding_complete = 1 WHERE id = 1",
      json,
    );
    if (result.changes !== 1) throw new Error("Assessment was not saved.");
    // GQUEST-57: keep an immutable monthly estimate with the context that produced it.
    // Same transaction: either the assessment and its estimate are saved, or neither.
    await insertEstimate(db, buildEstimateRecord(snapshot, new Date().toISOString()));
  });
  return snapshot;
}

/** Saved carbon estimates, newest first. They never change when the registry does. */
export async function loadCarbonEstimateHistory(): Promise<StoredEstimate[]> {
  return readEstimates(await getDatabase());
}

/** Deletes the saved estimates (and, by cascade, their items). Assessment answers stay. */
export async function deleteCarbonEstimateHistory(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM impact_estimate");
}

export async function saveActivityAssessment(inputs: ActivityInputs): Promise<void> {
  const valid = (value: unknown, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
  if (!valid(inputs?.carKmPerWeek, INPUT_LIMITS.carKmPerWeek) ||
      !valid(inputs?.electricityKwhPerWeek, INPUT_LIMITS.electricityKwhPerWeek)) {
    throw new Error("Enter valid weekly activity amounts.");
  }
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO activity_assessment
       (id, car_km_per_week, electricity_kwh_per_week, updated_at)
     VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       car_km_per_week = excluded.car_km_per_week,
       electricity_kwh_per_week = excluded.electricity_kwh_per_week,
       updated_at = excluded.updated_at`,
    inputs.carKmPerWeek,
    inputs.electricityKwhPerWeek,
    new Date().toISOString(),
  );
}

/**
 * Joins a challenge for today's local date. Reuses today's participation if one
 * exists; a participation already completed today cannot be joined again. A new
 * local day creates a new participation and leaves earlier ones untouched.
 */
export async function setActiveChallenge(challengeId: string, opportunity?: string, variantId?: string): Promise<ChallengeProgress> {
  if (!challengeForLink(challengeId)) throw new Error("Unknown challenge.");
  const db = await getDatabase();
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  // Record an expiry first, so an attempt past its deadline is never reused.
  await expireParticipations(db, now);

  await db.withTransactionAsync(async () => {
    const existing = await getCurrentAttempt(db, challengeId, todayKey);
    const completedToday = !!(await db.getFirstAsync(
      "SELECT 1 FROM participation WHERE challenge_id = ? AND completed_date = ?",
      challengeId, todayKey));
    const plan = planAttempt(existing && {
      status: existing.status as ChallengeProgress["status"],
      failedAt: existing.failed_at, deadlineAt: existing.deadline_at,
    }, completedToday, now);
    if (plan === "reject-completed") {
      throw new Error("This challenge has already been completed today.");
    }

    if (plan === "create") {
      const id = createId();
      const inserted = await db.runAsync(
        `INSERT OR IGNORE INTO participation
           (participation_id, challenge_id, participation_date, status,
            progress_count, joined_at, deadline_at)
         VALUES (?, ?, ?, 'Joined', 0, ?, ?)`,
        id,
        challengeId,
        todayKey,
        now.toISOString(),
        challengeDeadline(now.toISOString()),
      );
      if (inserted.changes !== 1) throw new Error("This challenge was already accepted today.");
      if (variantId) {
        const linked = await db.runAsync(`UPDATE round_action SET participation_id=?, status='joined'
          WHERE round_id=? AND category_id=? AND variant_id=? AND status='offered'`,
          id, "round:" + todayKey, challengeId, variantId);
        if (linked.changes !== 1) throw Error("This variant is no longer offered");
      }
      if (opportunity) await logParticipation(db, id, "acceptance", opportunity);
    }
    await db.runAsync(
      "UPDATE app_profile SET active_challenge_id = ? WHERE id = 1",
      challengeId,
    );
  });

  const row = await getCurrentAttempt(db, challengeId, todayKey);
  if (!row) {
    throw new Error("Could not load challenge progress after joining.");
  }
  return mapParticipation(row);
}

/** Moves today's Joined participation to In Progress. No points are awarded. */
export async function startChallenge(challengeId: string): Promise<ChallengeProgress> {
  const db = await getDatabase();
  const todayKey = getLocalDateKey();
  await expireParticipations(db, new Date());

  await db.withTransactionAsync(async () => {
    const active = await db.getFirstAsync<{ active_challenge_id: string | null }>(
      "SELECT active_challenge_id FROM app_profile WHERE id = 1",
    );
    const row = await getCurrentAttempt(db, challengeId, todayKey);
    if (active?.active_challenge_id !== challengeId || !row) {
      throw new Error("Join this challenge before starting it.");
    }
    if (row.failed_at) throw new Error("This challenge has expired.");

    const { status } = mapParticipation(row);
    if (status === "In Progress") {
      return;
    }
    if (!canTransition(status, "In Progress")) {
      throw new Error(`A ${status} challenge cannot be started.`);
    }

    await db.runAsync(
      `UPDATE participation SET status = 'In Progress'
       WHERE participation_id = ? AND status = 'Joined'`,
      row.participation_id,
    );
    await logParticipation(db, row.participation_id, "start");
  });

  const row = await getCurrentAttempt(db, challengeId, todayKey);
  if (!row) {
    throw new Error("Could not load challenge progress after starting.");
  }
  return mapParticipation(row);
}

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Records one self-reported check-in for today's In Progress participation.
 * The check-in that reaches the target completes it and, in the same
 * transaction, writes the single reward transaction and raises green_points.
 * The conditional UPDATE (status and count must still match) plus the unique
 * participation_id on green_points_transaction prevent duplicate completion
 * and duplicate rewards, even if two check-ins overlap.
 */
export async function recordChallengeActivity(
  requested: Challenge,
  expected?: Pick<ChallengeProgress, "participationId" | "progressCount">,
): Promise<CheckInResult> {
  const challenge = challengeForLink(requested.id);
  if (!challenge) throw new Error("Unknown challenge.");
  const db = await getDatabase();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = getLocalDateKey(now);
  const day = now.toLocaleDateString("en", { weekday: "short" }).toUpperCase();
  let result: CheckInResult | undefined;
  // Persist an expiry before refusing, so a late check-in cannot hide the failure.
  await expireParticipations(db, now);

  await db.withTransactionAsync(async () => {
    const active = await db.getFirstAsync<{ active_challenge_id: string | null }>(
      "SELECT active_challenge_id FROM app_profile WHERE id = 1",
    );
    if (active?.active_challenge_id !== challenge.id) {
      throw new Error("Join this challenge before logging an activity.");
    }

    const row = await getCurrentAttempt(db, challenge.id, todayKey);
    if (!row) {
      throw new Error("Join this challenge before logging an activity.");
    }
    if (row.failed_at) throw new Error("This challenge has expired.");
    const current = mapParticipation(row);

    if (expected && expected.participationId !== current.participationId) {
      throw new Error("This check-in belongs to another participation.");
    }
    if (current.status === "In Progress" && (current.completedAt !== null || current.pointsAwarded !== 0)) {
      throw new Error("Inconsistent participation record.");
    }
    const outcome = applyCheckIn(current, challenge.targetCount, challenge.greenPoints);
    if (!outcome.accepted && outcome.reason === "not-started") {
      throw new Error("Start this challenge before logging an activity.");
    }
    if (!outcome.accepted || (expected && expected.progressCount !== current.progressCount)) {
      result = {
        logged: false,
        progress: current,
        activity: null,
        greenPoints: await syncGreenPoints(db),
        transaction: null,
      };
      return;
    }

    const completedAt = outcome.completed ? nowIso : null;
    const update = await db.runAsync(
      `UPDATE participation
       SET progress_count = ?, status = ?, completed_at = ?, awarded_points = ?, completed_date = ?
       WHERE participation_id = ? AND status = 'In Progress' AND progress_count = ?
         AND failed_at IS NULL`,
      outcome.progressCount,
      outcome.status,
      completedAt,
      outcome.pointsToAward,
      outcome.completed ? todayKey : null,
      row.participation_id,
      row.progress_count,
    );
    if (update.changes !== 1) {
      // Another check-in changed this participation first: log and award nothing.
      const latest = await db.getFirstAsync<ParticipationRow>(
        `SELECT ${PARTICIPATION_COLUMNS} FROM participation AS p WHERE participation_id = ?`,
        row.participation_id,
      );
      result = {
        logged: false,
        progress: latest ? mapParticipation(latest) : current,
        activity: null,
        greenPoints: await syncGreenPoints(db),
        transaction: null,
      };
      return;
    }

    const activity: ChallengeActivity = {
      id: createId(),
      challengeId: challenge.id,
      participationId: row.participation_id,
      label: challenge.mission,
      category: challenge.category,
      day,
      createdAt: nowIso,
      pointsAwarded: outcome.pointsToAward,
    };
    await db.runAsync(
      `INSERT INTO activity_log
         (id, challenge_id, participation_id, label, category, day_label,
          created_at, points_awarded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      activity.id,
      activity.challengeId,
      row.participation_id,
      activity.label,
      activity.category,
      activity.day,
      activity.createdAt,
      activity.pointsAwarded,
    );

    let transaction: PointsTransaction | null = null;
    if (outcome.pointsToAward > 0) {
      transaction = {
        transactionId: createId(),
        participationId: row.participation_id,
        points: outcome.pointsToAward,
        reason: `Completed ${challenge.title} (self-reported)`,
        awardedAt: nowIso,
      };
      await db.runAsync(
        `INSERT INTO green_points_transaction
           (transaction_id, participation_id, points, reason, awarded_at)
         VALUES (?, ?, ?, ?, ?)`,
        transaction.transactionId,
        transaction.participationId,
        transaction.points,
        transaction.reason,
        transaction.awardedAt,
      );
    }

    if (outcome.completed) {
      await db.runAsync("UPDATE round_action SET status='completed' WHERE participation_id=?", row.participation_id);
      await logParticipation(db, row.participation_id, "completion");
    }
    result = {
      logged: true,
      progress: {
        ...current,
        status: outcome.status,
        progressCount: outcome.progressCount,
        pointsAwarded: outcome.pointsToAward,
        completedAt,
        completedDate: outcome.completed ? todayKey : null,
      },
      activity,
      greenPoints: await syncGreenPoints(db),
      transaction,
    };
  });

  if (!result) {
    throw new Error("The activity check-in did not complete.");
  }
  return result;
}

export async function researchStatus() {
  const db = await getDatabase();
  if (!await researchEnabled(db)) return { enabled: false, skipped: [] as string[] };
  const skipped = await db.getAllAsync<{challenge:string}>(`
    SELECT o.challenge FROM research_opportunity o JOIN research_event e ON o.id=e.opportunity
    WHERE o.day=? AND e.kind='skip'`, getLocalDateKey());
  return { enabled: true, skipped: skipped.map(row => row.challenge) };
}

export async function changeResearchConsent(enabled: boolean) {
  const db = await getDatabase();
  await db.withTransactionAsync(() => setConsent(db, enabled));
}

export async function recordExposure(item: Exposure, skip = false): Promise<string | null> {
  const db = await getDatabase();
  let id: string | null = null;
  await db.withTransactionAsync(async () => { id = await expose(db, item, skip); });
  return id;
}

export async function exportResearch() {
  return exportInteractions(await getDatabase());
}

export async function resetLocalData() {
  const db = await getDatabase();
  // This obsolete copy has already been migrated. Abort before deleting SQLite
  // records if removing it fails. Keep the migration marker to prevent reimport.
  await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM prediction_cache;
      DELETE FROM research_event;
      DELETE FROM research_opportunity;
      DELETE FROM research_consent;
      DELETE FROM activity_log;
      DELETE FROM green_points_transaction;
      DELETE FROM round_action;
      DELETE FROM recommendation_round;
      DELETE FROM participation;
      DELETE FROM challenge_progress;
      DELETE FROM activity_assessment;
      DELETE FROM impact_estimate;
      DELETE FROM app_meta;
      DELETE FROM app_profile;
      INSERT INTO app_profile(id) VALUES(1);
    `);
    await db.runAsync("INSERT INTO app_meta(key,value) VALUES(?, '1')", LEGACY_MIGRATION_KEY);
    await ensureAnonymousProfile(db);
  });
}

export type CachedPrediction = {
  challenge_id: string;
  fingerprint: string;
  schema_version: string;
  feature_version: string;
  model_version: string;
  expires: number;
  easy: number;
  medium: number;
  hard: number;
};

export const predictionCache = {
  async read(schema: string, features: string, model: string) {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM prediction_cache WHERE expires <= ? OR schema_version <> ?
      OR feature_version <> ? OR model_version <> ?`, Date.now(), schema, features, model);
    return db.getAllAsync<CachedPrediction>("SELECT * FROM prediction_cache");
  },
  async write(rows: CachedPrediction[], signal: AbortSignal) {
    const db = await getDatabase();
    if (signal.aborted || !rows.length) return;
    // One SQLite statement keeps a partial-miss batch atomic.
    await db.runAsync(`INSERT OR REPLACE INTO prediction_cache
      (challenge_id,fingerprint,schema_version,feature_version,model_version,expires,easy,medium,hard)
      VALUES ${rows.map(() => "(?,?,?,?,?,?,?,?,?)").join(",")}`,
      ...rows.flatMap(r => [r.challenge_id, r.fingerprint, r.schema_version, r.feature_version,
        r.model_version, r.expires, r.easy, r.medium, r.hard]));
  },
  async clear() {
    await (await getDatabase()).execAsync("DELETE FROM prediction_cache");
  },
};
