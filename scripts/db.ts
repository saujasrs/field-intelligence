import { loadEnvConfig } from "@next/env";
import { openDb } from "../src/server/db";
import { seed } from "../src/server/seed";

loadEnvConfig(process.cwd());
const db = openDb();
try {
  if (process.argv.includes("--reset")) seed(db, true);
  console.log(process.argv.includes("--reset") ? "Synthetic dataset reset." : "SQLite migrations applied.");
} finally {
  db.close();
}
