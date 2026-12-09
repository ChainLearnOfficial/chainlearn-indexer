import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("001_initial.sql migration", () => {
  const sqlPath = path.resolve(
    import.meta.dirname ?? __dirname,
    "001_initial.sql"
  );
  const sql = fs.readFileSync(sqlPath, "utf-8");

  it("uses SERIAL PRIMARY KEY for index_cursor.id so multi-row INSERT succeeds", () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS index_cursor[\s\S]*?id\s+SERIAL PRIMARY KEY/i);
    expect(sql).not.toMatch(/id\s+INTEGER PRIMARY KEY DEFAULT 1/i);
  });

  it("seeds all three default cursors without duplicate primary keys", () => {
    expect(sql).toContain("('learn_token', 0)");
    expect(sql).toContain("('credential_nft', 0)");
    expect(sql).toContain("('progress_tracker', 0)");
    expect(sql).toContain("ON CONFLICT (cursor_name) DO NOTHING");
  });

  it("wraps all five table definitions in a single BEGIN/COMMIT transaction", () => {
    expect(sql).toMatch(/^\s*BEGIN;/m);
    expect(sql).toMatch(/^\s*COMMIT;/m);
    for (const table of [
      "index_cursor",
      "indexed_rewards",
      "indexed_credentials",
      "indexed_progress",
      "indexed_transfers",
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });
});
