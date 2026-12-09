import { describe, it, expect, vi } from "vitest";
import { nativeToScVal, Address } from "@stellar/stellar-sdk";

vi.mock("../src/database/queries.js", () => ({
  upsertReward: vi.fn().mockResolvedValue(undefined),
  upsertCredential: vi.fn().mockResolvedValue(undefined),
  upsertProgress: vi.fn().mockResolvedValue(undefined),
  upsertTransfer: vi.fn().mockResolvedValue(undefined),
}));

import { parseEvent } from "../src/indexer/event-listener.js";

const FROM = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const TO = "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGSNFHEYVXM3XOJMDS674JZ";

describe("parseEvent SEP-41 Transfer support", () => {
  it("parses standard SEP-41 transfer events from topics + scalar value", () => {
    const rawEvent = {
      id: "00001-00001",
      ledger: 12345,
      ledgerClosedAt: "2026-01-01T00:00:00Z",
      topic: [
        nativeToScVal("transfer", { type: "symbol" }),
        nativeToScVal(Address.fromString(FROM), { type: "address" }),
        nativeToScVal(Address.fromString(TO), { type: "address" }),
      ],
      value: nativeToScVal(500n, { type: "i128" }),
    } as any;

    const parsed = parseEvent(rawEvent, "C_TOKEN");
    expect(parsed).not.toBeNull();
    expect(parsed?.topic).toBe("Transfer");
    expect(parsed?.data.from).toBe(FROM);
    expect(parsed?.data.to).toBe(TO);
    expect(parsed?.data.amount).toBe(500n);
  });

  it("preserves custom map-valued Transfer events", () => {
    const rawEvent = {
      id: "00001-00002",
      ledger: 12346,
      ledgerClosedAt: "2026-01-01T00:00:05Z",
      topic: [nativeToScVal("Transfer", { type: "symbol" })],
      value: nativeToScVal({ from: FROM, to: TO, amount: "250" }),
    } as any;

    const parsed = parseEvent(rawEvent, "C_TOKEN");
    expect(parsed?.topic).toBe("Transfer");
    expect(parsed?.data).toEqual({ from: FROM, to: TO, amount: "250" });
  });
});
