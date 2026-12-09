import { describe, it, expect, vi, afterEach } from "vitest";
import { buildRedisConnectionUrl, getRedisConfig } from "./connection.js";
import { loadConfig } from "../config.js";

describe("Redis authentication support", () => {
  const origRedisUrl = process.env.REDIS_URL;
  const origRedisPassword = process.env.REDIS_PASSWORD;

  afterEach(() => {
    if (origRedisUrl === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = origRedisUrl;
    if (origRedisPassword === undefined) delete process.env.REDIS_PASSWORD;
    else process.env.REDIS_PASSWORD = origRedisPassword;
    vi.restoreAllMocks();
  });

  it("keeps Redis URL unchanged when REDIS_PASSWORD is omitted (backward compatible)", () => {
    expect(buildRedisConnectionUrl("redis://localhost:6379")).toBe("redis://localhost:6379");
    expect(buildRedisConnectionUrl("redis://localhost:6379", undefined)).toBe("redis://localhost:6379");
    expect(buildRedisConnectionUrl("redis://localhost:6379", "")).toBe("redis://localhost:6379");
  });

  it("injects REDIS_PASSWORD into connection URL for AUTH", () => {
    expect(buildRedisConnectionUrl("redis://redis.internal:6379", "s3cr3t")).toBe(
      "redis://:s3cr3t@redis.internal:6379"
    );
  });

  it("percent-encodes special characters in REDIS_PASSWORD", () => {
    const url = buildRedisConnectionUrl("redis://redis.internal:6379/0", "p@ss:w/rd#1");
    expect(url).toContain("p%40ss%3Aw%2Frd%231@redis.internal:6379/0");
  });

  it("parses REDIS_URL and optional REDIS_PASSWORD in loadConfig()", () => {
    process.env.REDIS_URL = "redis://cache.example.com:6380";
    process.env.REDIS_PASSWORD = "prod-password";
    const cfg = loadConfig();
    expect(cfg.redisUrl).toBe("redis://cache.example.com:6380");
    expect(cfg.redisPassword).toBe("prod-password");

    delete process.env.REDIS_PASSWORD;
    const cfgNoAuth = loadConfig();
    expect(cfgNoAuth.redisPassword).toBeUndefined();
  });

  it("exposes getRedisConfig() with current environment settings", () => {
    const redisCfg = getRedisConfig();
    expect(redisCfg.url).toMatch(/^redis:\/\//);
  });
});
