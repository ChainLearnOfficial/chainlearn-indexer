import { describe, it, expect, vi } from "vitest";
import { closeRpcServer } from "../src/indexer/event-listener.js";

describe("closeRpcServer", () => {
  it("invokes close() and destroys HTTP/HTTPS agents on shutdown", () => {
    const close = vi.fn();
    const destroyHttp = vi.fn();
    const destroyHttps = vi.fn();
    closeRpcServer({
      close,
      httpClient: {
        defaults: {
          httpAgent: { destroy: destroyHttp },
          httpsAgent: { destroy: destroyHttps },
        },
      },
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(destroyHttp).toHaveBeenCalledTimes(1);
    expect(destroyHttps).toHaveBeenCalledTimes(1);
  });

  it("handles null or minimal server instances safely", () => {
    expect(() => closeRpcServer(null)).not.toThrow();
    expect(() => closeRpcServer({})).not.toThrow();
  });
});
