import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockReward } = vi.hoisted(() => ({
  mockReward: vi.fn(),
}));

vi.mock("../src/indexer/processors/reward-claimed.js", () => ({
  processRewardClaimed: mockReward,
}));

import {
  dispatchEvent,
  getEventProcessingMetrics,
  resetEventProcessingMetrics,
  type SorobanEvent,
} from "../src/indexer/event-listener.js";

const sampleEvent: SorobanEvent = {
  topic: "RewardClaimed",
  data: { learner: "GABC" },
  contractId: "C123",
  txHash: "tx-abc",
  ledgerSeq: 1001,
  timestamp: 1700000000,
};

describe("dispatchEvent structured error handling", () => {
  beforeEach(() => {
    mockReward.mockReset();
    resetEventProcessingMetrics();
  });

  it("records failed event for retry without crashing indexer", async () => {
    mockReward.mockRejectedValueOnce(new Error("DB timeout"));
    const ok = await dispatchEvent(sampleEvent);
    expect(ok).toBe(false);

    const metrics = getEventProcessingMetrics();
    expect(metrics.failed).toBe(1);
    expect(metrics.failedByTopic.RewardClaimed).toBe(1);
    expect(metrics.retryQueue).toHaveLength(1);
    expect(metrics.retryQueue[0]).toMatchObject({
      topic: "RewardClaimed",
      txHash: "tx-abc",
      error: "DB timeout",
    });
  });

  it("increments processed metric on success", async () => {
    mockReward.mockResolvedValueOnce(undefined);
    const ok = await dispatchEvent(sampleEvent);
    expect(ok).toBe(true);
    expect(getEventProcessingMetrics().processed).toBe(1);
    expect(getEventProcessingMetrics().failed).toBe(0);
  });
});
