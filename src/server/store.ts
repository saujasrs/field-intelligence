import { openDb, type Db } from "./db";
import { seed } from "./seed";

const globalStore = globalThis as typeof globalThis & { fieldIntelligenceDb?: Db };

export function store() {
  if (globalStore.fieldIntelligenceDb) return globalStore.fieldIntelligenceDb;
  const db = openDb();
  seed(db);
  globalStore.fieldIntelligenceDb = db;
  return db;
}
