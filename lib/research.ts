import type { SQLiteDatabase } from "expo-sqlite";
import { challengeForLink } from "./challenges";
import { getLocalDateKey } from "./participation";
import { approvedProtocol } from "./researchProtocol";

export const researchSchema = `
  CREATE TABLE research_consent (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    participant TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
    protocol TEXT NOT NULL, consented_at TEXT NOT NULL
  );
  CREATE TABLE research_opportunity (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    participant TEXT NOT NULL REFERENCES research_consent(participant) ON DELETE CASCADE,
    challenge TEXT NOT NULL, day TEXT NOT NULL,
    source TEXT NOT NULL CHECK(source IN ('rules','ml')),
    minutes INTEGER CHECK(minutes BETWEEN 0 AND 1440),
    habit INTEGER CHECK(habit IN (0,1)),
    participation TEXT UNIQUE REFERENCES participation(participation_id) ON DELETE CASCADE,
    UNIQUE(participant, challenge, day)
  );
  CREATE TABLE research_event (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    opportunity TEXT NOT NULL REFERENCES research_opportunity(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('exposure','acceptance','skip','start','completion','failure')),
    occurred_at TEXT NOT NULL,
    UNIQUE(opportunity, kind)
  );
`;

export type Exposure = {
  challenge: string;
  source: "rules" | "ml";
  minutes: number | null;
  habit: boolean | null;
  day: string;
};

type EventKind = "exposure" | "acceptance" | "skip" | "start" | "completion" | "failure";
// The event that must come immediately before. A failure follows an accepted
// challenge that was never completed, whether or not it was started.
const previous: Record<Exclude<EventKind, "exposure">, EventKind[]> = {
  acceptance: ["exposure"], skip: ["exposure"], start: ["acceptance"], completion: ["start"],
  failure: ["acceptance", "start"],
};

export async function researchEnabled(db: SQLiteDatabase) {
  return !!approvedProtocol && !!await db.getFirstAsync(
    "SELECT 1 FROM research_consent WHERE protocol = ?", approvedProtocol.version);
}

// All mutations run inside the caller's serialized transaction.
export async function setConsent(db: SQLiteDatabase, enabled: boolean) {
  if (enabled && !approvedProtocol) throw new Error("Research collection is unavailable.");
  if (enabled && await researchEnabled(db)) return;
  await db.execAsync("DELETE FROM research_consent");
  if (enabled && approvedProtocol) {
    await db.runAsync("INSERT INTO research_consent(singleton,protocol,consented_at) VALUES(1,?,?)",
      approvedProtocol.version, new Date().toISOString());
  }
}

async function append(db: SQLiteDatabase, id: string, kind: EventKind) {
  const last = await db.getFirstAsync<{kind: EventKind}>(
    "SELECT kind FROM research_event WHERE opportunity=? ORDER BY rowid DESC LIMIT 1", id);
  if (kind === "exposure" ? !!last : !last || !previous[kind].includes(last.kind)) return false;
  await db.runAsync("INSERT INTO research_event(opportunity,kind,occurred_at) VALUES(?,?,?)",
    id, kind, new Date().toISOString());
  return true;
}

export async function expose(db: SQLiteDatabase, item: Exposure, skip = false) {
  if (!approvedProtocol || item.day !== getLocalDateKey() || !challengeForLink(item.challenge) ||
      !await researchEnabled(db)) return null;
  if ((item.minutes !== null && (!Number.isSafeInteger(item.minutes) || item.minutes < 0 || item.minutes > 1440)) ||
      (item.habit !== null && typeof item.habit !== "boolean")) throw new Error("Invalid feature.");
  const allowed = approvedProtocol.features;
  const minutes = allowed.includes("minutes") ? item.minutes : null;
  const habit = allowed.includes("habit") && item.habit !== null ? Number(item.habit) : null;
  await db.runAsync(`INSERT INTO research_opportunity(participant,challenge,day,source,minutes,habit)
    SELECT participant,?,?,?,?,? FROM research_consent WHERE protocol=?
    ON CONFLICT(participant,challenge,day) DO NOTHING`,
    item.challenge, item.day, item.source, minutes, habit, approvedProtocol.version);
  const row = await db.getFirstAsync<{id:string}>(
    "SELECT id FROM research_opportunity WHERE challenge=? AND day=?", item.challenge, item.day);
  if (!row) return null;
  await append(db, row.id, "exposure");
  if (skip) await append(db, row.id, "skip");
  return row.id;
}

// Only the join made from a recommendation can bind an opportunity to gameplay.
export async function logParticipation(db: SQLiteDatabase, participation: string,
  kind: "acceptance" | "start" | "completion" | "failure", opportunity?: string) {
  if (!approvedProtocol || !await researchEnabled(db)) return;
  const row = await db.getFirstAsync<{id:string}>(`
    SELECT o.id FROM research_opportunity o JOIN participation p
      ON p.challenge_id=o.challenge AND p.participation_date=o.day
    WHERE p.participation_id=? AND
      ${kind === "failure" ? "p.status IN ('Joined','In Progress')" : "p.status=?"} AND
      ${kind === "acceptance" ? "o.id=? AND o.participation IS NULL" : "o.participation=?"}`,
    ...(kind === "failure" ? [participation] : [participation, { acceptance:"Joined", start:"In Progress", completion:"Completed" }[kind]]),
    kind === "acceptance" ? opportunity ?? null : participation);
  if (!row || !await append(db, row.id, kind)) return;
  if (kind === "acceptance") {
    await db.runAsync("UPDATE research_opportunity SET participation=? WHERE id=?", participation, row.id);
  }
}

type ExportRow = {
  participant: string; opportunity: string; event: string; challenge: string;
  kind: EventKind; timestamp: string; source: string; minutes: number | null; habit: number | null;
};

export async function exportInteractions(db: SQLiteDatabase) {
  const protocol = approvedProtocol;
  if (!protocol?.allowExport || !await researchEnabled(db)) throw new Error("Export unavailable.");
  const rows = await db.getAllAsync<ExportRow>(`
    SELECT o.participant, o.id AS opportunity, e.id AS event, o.challenge, e.kind,
      e.occurred_at AS timestamp, o.source, o.minutes, o.habit
    FROM research_event e JOIN research_opportunity o ON o.id=e.opportunity
    JOIN research_consent c ON c.participant=o.participant WHERE c.protocol=? ORDER BY e.rowid`, protocol.version);
  const events = rows.map(r => {
    if (![r.participant,r.opportunity,r.event].every(id => /^[a-f0-9]{32}$/.test(id)) ||
        !challengeForLink(r.challenge) || !["rules","ml"].includes(r.source) ||
        !["exposure","acceptance","skip","start","completion","failure"].includes(r.kind) ||
        new Date(r.timestamp).toISOString() !== r.timestamp ||
        (r.minutes !== null && (!Number.isInteger(r.minutes) || r.minutes < 0 || r.minutes > 1440)) ||
        (r.habit !== null && r.habit !== 0 && r.habit !== 1)) throw new Error("Invalid interaction record.");
    return {
      participantId: r.participant, opportunityId: r.opportunity, eventId: r.event,
      challengeId: r.challenge, type: r.kind, timestamp: r.timestamp, source: r.source,
      features: {
        minutes: protocol.features.includes("minutes") ? r.minutes : undefined,
        habit: protocol.features.includes("habit") ? (r.habit === null ? null : Boolean(r.habit)) : undefined,
      },
    };
  });
  return JSON.stringify({ schemaVersion: 1, protocolVersion: protocol.version, events });
}
