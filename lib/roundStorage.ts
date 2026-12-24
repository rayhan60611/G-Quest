import type { SQLiteDatabase } from "expo-sqlite";
import { challengeForLink } from "./challenges";
import { calendarDay, categorySet, variant, type Decision, type Round } from "./rounds";

export const roundSchema = `
  CREATE TABLE IF NOT EXISTS recommendation_round (
    id TEXT PRIMARY KEY NOT NULL,
    local_day TEXT UNIQUE NOT NULL,
    set_key TEXT
  );
  CREATE INDEX IF NOT EXISTS round_history ON recommendation_round(set_key, local_day);
  CREATE TABLE IF NOT EXISTS round_action (
    round_id TEXT NOT NULL REFERENCES recommendation_round(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 2),
    category_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK(difficulty IN ('Easy','Medium','Hard')),
    status TEXT NOT NULL CHECK(status IN ('offered','skipped','joined','completed')),
    participation_id TEXT UNIQUE REFERENCES participation(participation_id),
    PRIMARY KEY(round_id,category_id), UNIQUE(round_id,position)
  );
`;

export async function readRounds(db: SQLiteDatabase): Promise<Round[]> {
  const rows = await db.getAllAsync<Omit<Round,"items"> & Decision>(`
    SELECT r.id, r.local_day AS day, r.set_key AS key, a.category_id AS categoryId,
      a.variant_id AS variantId, a.difficulty, a.status
    FROM recommendation_round r JOIN round_action a ON a.round_id=r.id
    ORDER BY r.local_day DESC, a.position`);
  const rounds = new Map<string, Round>();
  for (const { id, day, key, ...item } of rows) {
    if (!rounds.has(id)) rounds.set(id, { id, day, key, items: [] });
    rounds.get(id)!.items.push(item);
  }
  return [...rounds.values()];
}

// The caller owns the transaction and serializes offers with gameplay writes.
export async function insertOffer(db: SQLiteDatabase, offer: Round) {
  const { id, day, key, items } = offer;
  calendarDay(day);
  if (!items.length || items.length > 3 || id !== "round:" + day ||
      key !== categorySet(items.map(item => item.categoryId))) throw Error("Invalid offer");
  const existing = await db.getFirstAsync("SELECT id FROM recommendation_round WHERE local_day=?", day);
  if (existing) return; // the first committed offer owns this local day
  if (key && await db.getFirstAsync(`SELECT id FROM recommendation_round
    WHERE set_key=? AND local_day > date(?, '-21 days') AND local_day < ?`, key, day, day)) {
    throw Error("Recently offered category set");
  }
  await db.runAsync("INSERT INTO recommendation_round(id,local_day,set_key) VALUES(?,?,?)", id, day, key);
  for (const [position, item] of items.entries()) {
    const base = challengeForLink(item.categoryId);
    if (!base || item.status !== "offered" || !item.variantId ||
        variant(base, item.variantId).difficulty !== item.difficulty) throw Error("Invalid action");
    const result = await db.runAsync(`INSERT INTO round_action
      (round_id, position, category_id, variant_id, difficulty, status)
      SELECT ?,?,?,?,?,'offered' WHERE NOT EXISTS (
        SELECT 1 FROM participation WHERE participation_date=? AND challenge_id=?
      )`, id, position, item.categoryId, item.variantId, item.difficulty, day, item.categoryId);
    if (!result.changes) throw Error("Participation already exists");
  }
}
