import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("001_initial.sql schema constraints", () => {
  it("defines exactly one UNIQUE constraint on index_cursor.cursor_name", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "src/database/migrations/001_initial.sql"),
      "utf8"
    );
    const match = sql.match(/CREATE TABLE IF NOT EXISTS index_cursor\s*\(([\s\S]*?)\);/);
    expect(match).not.toBeNull();
    const tableBody = match![1];
    const uniqueMatches = tableBody.match(/\bUNIQUE\b/gi) ?? [];
    expect(uniqueMatches).toHaveLength(1);
    expect(tableBody).toContain("CONSTRAINT single_cursor_per_name UNIQUE (cursor_name)");
  });
});
