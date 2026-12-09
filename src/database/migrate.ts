import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pino from "pino";
import { config } from "../config.js";
import { pool, closePool } from "./connection.js";

const logger = pino({ level: config.logLevel });

export interface QueryExecutor {
  query: (sql: string) => Promise<unknown>;
}

export function getDefaultMigrationsDir(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, "migrations");
}

export async function runMigrations(
  executor: QueryExecutor = pool,
  migrationsDir: string = getDefaultMigrationsDir()
): Promise<string[]> {
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const applied: string[] = [];
  for (const file of files) {
    const fullPath = join(migrationsDir, file);
    const sql = readFileSync(fullPath, "utf8");
    logger.info({ file }, "Applying SQL migration");
    await executor.query(sql);
    applied.push(file);
  }

  logger.info({ count: applied.length }, "All SQL migrations applied");
  return applied;
}

const isDirectRun =
  process.argv[1]?.endsWith("migrate.ts") || process.argv[1]?.endsWith("migrate.js");

if (isDirectRun) {
  runMigrations()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.fatal({ err }, "Database migration failed");
      await closePool().catch(() => undefined);
      process.exit(1);
    });
}
