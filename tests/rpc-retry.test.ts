import { describe, it, expect, vi } from "vitest";

vi.mock("../src/database/queries.js", () => ({
  upsertReward: vi.fn().mockResolvedValue(undefined),
  upsertCredential: vi.fn().mockResolvedValue(undefined),
  upsertProgress: vi.fn().mockResolvedValue(undefined),
  upsertTransfer: vi.fn().mockResolvedValue(undefined),
}));

import {
  withExponentialBackoff,
  RpcCircuitBreaker,
  getLatestLedger,
} from "../src/indexer/event-listener.js";

describe("Soroban RPC retry, backoff & circuit breaker", () => {
  it("retries with exponential backoff and succeeds on later attempt", async () => {
    const delays: number[] = [];
    const op = vi
      .fn()
      .mockRejectedValueOnce(new Error("timeout 1"))
      .mockRejectedValueOnce(new Error("timeout 2"))
      .mockResolvedValueOnce(42);

    const res = await withExponentialBackoff(op, {
      maxAttempts: 3,
      baseDelayMs: 100,
      maxDelayMs: 1000,
      sleepFn: async (ms) => { delays.push(ms); },
    });
    expect(res).toBe(42);
    expect(delays).toEqual([100, 200]);
  });

  it("opens circuit breaker after threshold failures and resets after cooldown", async () => {
    let now = 1000;
    const breaker = new RpcCircuitBreaker(2, 5000, () => now);
    const server = { getHealth: vi.fn().mockRejectedValue(new Error("rpc down")) } as any;

    await expect(getLatestLedger(server, { maxAttempts: 1 }, breaker)).rejects.toThrow("rpc down");
    expect(breaker.isOpen()).toBe(false);
    await expect(getLatestLedger(server, { maxAttempts: 1 }, breaker)).rejects.toThrow("rpc down");
    expect(breaker.isOpen()).toBe(true);
    await expect(getLatestLedger(server, { maxAttempts: 1 }, breaker)).rejects.toThrow("circuit breaker is open");

    now += 6000;
    expect(breaker.isOpen()).toBe(false);
  });
});
