import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("../src/database/connection.js", () => ({
  pool: { query: vi.fn().mockResolvedValue({ rows: [] }) },
  closePool: vi.fn().mockResolvedValue(undefined),
}));

import { runMigrations, getDefaultMigrationsDir } from "../src/database/migrate.js";

describe("runMigrations", () => {
  it("applies default 001_initial.sql migration", async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const applied = await runMigrations({ query }, getDefaultMigrationsDir());
    expect(applied).toContain("001_initial.sql");
    expect(query).toHaveBeenCalledTimes(applied.length);
    expect(query.mock.calls[0][0]).toContain("CREATE TABLE IF NOT EXISTS index_cursor");
  });

  it("executes multiple SQL files in lexicographical order", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cl-migrate-"));
    try {
      writeFileSync(join(dir, "002_second.sql"), "SELECT 2;");
      writeFileSync(join(dir, "001_first.sql"), "SELECT 1;");
      writeFileSync(join(dir, "README.md"), "ignored");
      const calls: string[] = [];
      const applied = await runMigrations(
        { query: async (sql) => { calls.push(sql); } },
        dir
      );
      expect(applied).toEqual(["001_first.sql", "002_second.sql"]);
      expect(calls).toEqual(["SELECT 1;", "SELECT 2;"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
