import { describe, it, expect } from "vitest";
import { runContractsCycle } from "../src/indexer/event-listener.js";

describe("runContractsCycle error isolation", () => {
  it("continues processing remaining contracts when one contract throws", async () => {
    const contracts = [
      { address: "C1", cursorName: "learn_token" },
      { address: "C2", cursorName: "credential_nft" },
      { address: "C3", cursorName: "progress_tracker" },
    ];
    const visited: string[] = [];

    const result = await runContractsCycle(contracts, async (c) => {
      visited.push(c.cursorName);
      if (c.cursorName === "credential_nft") {
        throw new Error("RPC failure");
      }
    });

    expect(visited).toEqual(["learn_token", "credential_nft", "progress_tracker"]);
    expect(result.succeeded).toEqual(["learn_token", "progress_tracker"]);
    expect(result.failed).toEqual(["credential_nft"]);
  });
});
