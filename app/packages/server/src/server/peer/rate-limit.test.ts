import { describe, expect, it } from "vitest";
import { createPeerRateLimiter } from "./rate-limit.js";

describe("createPeerRateLimiter", () => {
  it("allows up to the limit within a window and denies past it", () => {
    const limiter = createPeerRateLimiter({ now: () => 1_000, limit: 3, windowMs: 1_000 });
    expect(limiter.check("peer-1")).toBe(true);
    expect(limiter.check("peer-1")).toBe(true);
    expect(limiter.check("peer-1")).toBe(true);
    expect(limiter.check("peer-1")).toBe(false);
  });

  it("resets the window once it elapses", () => {
    let now = 1_000;
    const limiter = createPeerRateLimiter({ now: () => now, limit: 1, windowMs: 1_000 });
    expect(limiter.check("peer-1")).toBe(true);
    expect(limiter.check("peer-1")).toBe(false);
    now = 2_000;
    expect(limiter.check("peer-1")).toBe(true);
  });

  it("tracks keys independently", () => {
    const limiter = createPeerRateLimiter({ now: () => 1_000, limit: 1, windowMs: 1_000 });
    expect(limiter.check("peer-1")).toBe(true);
    expect(limiter.check("peer-1")).toBe(false);
    expect(limiter.check("peer-2")).toBe(true);
  });

  it("resets one key or every key", () => {
    const limiter = createPeerRateLimiter({ now: () => 1_000, limit: 1, windowMs: 1_000 });
    limiter.check("peer-1");
    limiter.check("peer-2");
    limiter.reset("peer-1");
    expect(limiter.check("peer-1")).toBe(true);
    expect(limiter.check("peer-2")).toBe(false);
    limiter.reset();
    expect(limiter.check("peer-2")).toBe(true);
  });

  it("defaults to five requests per minute", () => {
    const limiter = createPeerRateLimiter({ now: () => 0 });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(limiter.check("peer-1")).toBe(true);
    }
    expect(limiter.check("peer-1")).toBe(false);
  });
});
