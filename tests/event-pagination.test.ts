import { describe, it, expect, vi } from "vitest";
import { nativeToScVal } from "@stellar/stellar-sdk";

vi.mock("../src/database/queries.js", () => ({
  upsertReward: vi.fn().mockResolvedValue(undefined),
  upsertCredential: vi.fn().mockResolvedValue(undefined),
  upsertProgress: vi.fn().mockResolvedValue(undefined),
  upsertTransfer: vi.fn().mockResolvedValue(undefined),
}));

import { fetchContractEvents } from "../src/indexer/event-listener.js";

function makeRaw(idx: number, ledger: number) {
  return {
    id: `evt-${idx}`,
    pagingToken: `cursor-${idx}`,
    ledger,
    ledgerClosedAt: "2026-01-01T00:00:00Z",
    topic: [nativeToScVal("ProgressUpdated", { type: "symbol" })],
    value: nativeToScVal({ learner: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", idx }),
  };
}

describe("fetchContractEvents cursor pagination", () => {
  it("follows response cursor across multiple pages until exhausted", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => makeRaw(i, 100));
    const page2 = Array.from({ length: 25 }, (_, i) => makeRaw(100 + i, 101));

    const getEvents = vi
      .fn()
      .mockResolvedValueOnce({ events: page1, cursor: "cursor-99" })
      .mockResolvedValueOnce({ events: page2, cursor: "cursor-124" });

    const server = { getEvents } as any;
    const events = await fetchContractEvents(server, "C_CONTRACT", 100, 105);

    expect(getEvents).toHaveBeenCalledTimes(2);
    expect(getEvents.mock.calls[0][0]).toMatchObject({ startLedger: 100, endLedger: 105, limit: 100 });
    expect(getEvents.mock.calls[1][0]).toMatchObject({ cursor: "cursor-99", limit: 100 });
    expect(events).toHaveLength(125);
  });
});
