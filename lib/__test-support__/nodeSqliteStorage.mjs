// Test-only stand-ins for `expo-sqlite` and AsyncStorage, used by
// lib/database.test.mjs to run the real lib/database.ts under Node.
// Backed by Node's built-in SQLite (node:sqlite). Not imported by app code.
import { DatabaseSync } from "node:sqlite";

// The app module reaches this file through a compiled `require`, the test
// through `import`, and Node may load it once for each. Keep the shared state
// on globalThis so both copies see the same database file and connections.
const STATE_KEY = Symbol.for("greenquest.test.nodeSqliteStorage");
const state = (globalThis[STATE_KEY] ??= { databasePath: undefined, openHandles: new Set() });

/** Selects the database file the next openDatabaseAsync call opens. */
export function useDatabaseFile(path) {
  state.databasePath = path;
}

/** Closes every connection opened through this stand-in. */
export function closeAllDatabases() {
  for (const handle of state.openHandles) {
    if (handle.isOpen) {
      handle.close();
    }
  }
  state.openHandles.clear();
}

const normalize = (params) => params.map((value) => (value === undefined ? null : value));

// Mirrors the subset of the expo-sqlite async API that lib/database.ts uses.
export async function openDatabaseAsync() {
  if (!state.databasePath) {
    throw new Error("useDatabaseFile() must be called before opening the database.");
  }
  const db = new DatabaseSync(state.databasePath);
  state.openHandles.add(db);
  return {
    async execAsync(sql) {
      db.exec(sql);
    },
    async getFirstAsync(sql, ...params) {
      return db.prepare(sql).get(...normalize(params)) ?? null;
    },
    async getAllAsync(sql, ...params) {
      return db.prepare(sql).all(...normalize(params));
    },
    async runAsync(sql, ...params) {
      const result = db.prepare(sql).run(...normalize(params));
      return {
        changes: Number(result.changes),
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async withTransactionAsync(task) {
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async closeAsync() {
      state.openHandles.delete(db);
      if (db.isOpen) {
        db.close();
      }
    },
  };
}

// AsyncStorage stand-in: no legacy (pre-SQLite) app data exists.
export default {
  async removeItem() {},
  async getItem() {
    return null;
  },
};
