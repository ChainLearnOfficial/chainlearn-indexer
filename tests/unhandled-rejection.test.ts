import { describe, it, expect, vi } from "vitest";

vi.mock("../src/database/connection.js", () => ({
  testConnection: vi.fn().mockResolvedValue(true),
  closePool: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../src/indexer/event-listener.js", () => ({
  startIndexer: vi.fn().mockResolvedValue(undefined),
  stopIndexer: vi.fn(),
}));

import { handleUnhandledRejection } from "../src/index.js";

describe("handleUnhandledRejection", () => {
  it("logs the rejection and exits with status code 1", () => {
    const exitMock = vi.fn();
    handleUnhandledRejection(new Error("boom"), exitMock);
    expect(exitMock).toHaveBeenCalledWith(1);
  });
});
