import { describe, it, expect, vi } from "vitest";
import { withTransaction } from "../src/database/connection.js";

describe("withTransaction", () => {
  it("wraps callback in BEGIN / COMMIT and releases client", async () => {
    const queries: string[] = [];
    const release = vi.fn();
    const fakePool = {
      connect: vi.fn().mockResolvedValue({
        query: async (sql: string) => { queries.push(sql); },
        release,
      }),
    };

    const res = await withTransaction(async (client) => {
      await client.query("INSERT INTO indexed_rewards ...");
      await client.query("UPDATE index_cursor ...");
      return "ok";
    }, fakePool);

    expect(res).toBe("ok");
    expect(queries).toEqual([
      "BEGIN",
      "INSERT INTO indexed_rewards ...",
      "UPDATE index_cursor ...",
      "COMMIT",
    ]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("rolls back and releases client on error", async () => {
    const queries: string[] = [];
    const release = vi.fn();
    const fakePool = {
      connect: vi.fn().mockResolvedValue({
        query: async (sql: string) => { queries.push(sql); },
        release,
      }),
    };

    await expect(
      withTransaction(async () => {
        throw new Error("write failed");
      }, fakePool)
    ).rejects.toThrow("write failed");

    expect(queries).toEqual(["BEGIN", "ROLLBACK"]);
    expect(release).toHaveBeenCalledTimes(1);
  });
});
