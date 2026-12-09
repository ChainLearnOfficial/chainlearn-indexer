import { describe, it, expect, vi } from "vitest";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { parseEvent, fetchContractEvents } from "./event-listener.js";

function makeRawEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "0000012345678-00001-00000",
    txHash: "a".repeat(64),
    ledger: 1000,
    ledgerClosedAt: "2026-12-09T00:00:00Z",
    topic: [nativeToScVal("RewardClaimed", { type: "symbol" })],
    value: nativeToScVal({ amount: 50 }),
    ...overrides,
  } as any;
}

describe("event-listener txHash and pagination", () => {
  it("stores rawEvent.txHash instead of rawEvent.id", () => {
    const expectedHash = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
    const parsed = parseEvent(
      makeRawEvent({ id: "0000012345678-00001-00000", txHash: expectedHash }),
      "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4"
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.txHash).toBe(expectedHash);
    expect(parsed!.txHash).not.toBe("0000012345678-00001-00000");
  });

  it("skips events missing txHash and returns null", () => {
    const missing = parseEvent(
      makeRawEvent({ txHash: undefined }),
      "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4"
    );
    const empty = parseEvent(
      makeRawEvent({ txHash: "   " }),
      "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4"
    );
    expect(missing).toBeNull();
    expect(empty).toBeNull();
  });

  it("paginates through more than 100 events across batches without silent loss", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) =>
      makeRawEvent({
        id: `0000001000-${String(i).padStart(5, "0")}`,
        txHash: `${i.toString(16).padStart(64, "0")}`,
        ledger: 1000 + Math.floor(i / 25),
      })
    );
    const page2 = Array.from({ length: 35 }, (_, i) =>
      makeRawEvent({
        id: `0000001004-${String(i).padStart(5, "0")}`,
        txHash: `${(100 + i).toString(16).padStart(64, "0")}`,
        ledger: 1004,
      })
    );

    const getEvents = vi
      .fn()
      .mockResolvedValueOnce({ events: page1, cursor: "cursor-page-2" })
      .mockResolvedValueOnce({ events: page2 });

    const server = { getEvents } as any;
    const result = await fetchContractEvents(
      server,
      "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4",
      1000,
      1010
    );

    expect(getEvents).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(135);
    expect(result[0].txHash).toBe("0".repeat(64));
    expect(result[134].txHash).toBe((134).toString(16).padStart(64, "0"));
  });

  it("advances startLedger when response has no cursor and stops cleanly", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) =>
      makeRawEvent({
        id: `0000002000-${String(i).padStart(5, "0")}`,
        txHash: `${(200 + i).toString(16).padStart(64, "0")}`,
        ledger: 2000,
      })
    );
    const page2 = [
      makeRawEvent({
        id: "0000002001-00000",
        txHash: "f".repeat(64),
        ledger: 2001,
      }),
    ];

    const getEvents = vi
      .fn()
      .mockResolvedValueOnce({ events: page1 })
      .mockResolvedValueOnce({ events: page2 });

    const server = { getEvents } as any;
    const result = await fetchContractEvents(
      server,
      "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4",
      2000,
      2005
    );

    expect(getEvents).toHaveBeenCalledTimes(2);
    expect(getEvents.mock.calls[1][0].startLedger).toBe(2001);
    expect(result).toHaveLength(101);
  });
});
