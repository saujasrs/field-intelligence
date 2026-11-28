import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export const ORG = "aster";
export type Db = DatabaseSync;

export function run(db: Db, sql: string, ...args: SQLInputValue[]) {
  return db.prepare(sql).run(...args);
}
export function all<T>(db: Db, sql: string, ...args: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...args) as T[];
}
export function one<T>(db: Db, sql: string, ...args: SQLInputValue[]): T | undefined {
  return db.prepare(sql).get(...args) as T | undefined;
}
export function transaction<T>(db: Db, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function openDb(file = process.env.FIELD_DB_PATH || "./data/field-intelligence.sqlite"): Db {
  if (file !== ":memory:") mkdirSync(dirname(resolve(/* turbopackIgnore: true */ file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)");
  for (const name of readdirSync(resolve("migrations")).filter(file => file.endsWith(".sql")).sort()) {
    transaction(db, () => {
      if (one(db, "SELECT name FROM schema_migrations WHERE name = ?", name)) return;
      db.exec(readFileSync(resolve("migrations", name), "utf8").replace(/^\uFEFF/, ""));
      run(db, "INSERT INTO schema_migrations VALUES (?)", name);
    });
  }
  return db;
}

