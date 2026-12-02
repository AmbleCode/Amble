import { describe, expect, it, vi } from "vitest";
import {
  clearWatchRingSource,
  ringWatch,
  setWatchRingSource,
  type WatchRingTarget,
} from "./ring";

const target: WatchRingTarget = {
  targetKey: '["host","agent"]',
  identity: "connection:project",
  title: "Build my app",
  label: "Build my app · Garden · My Mac",
};

describe("watch ring control source", () => {
  it("rings through the phone owner only while a source is registered", () => {
    const handler = vi.fn(() => true);
    expect(ringWatch(target)).toBe(false);
    setWatchRingSource([target], handler, true);
    expect(ringWatch(target)).toBe(true);
    expect(handler).toHaveBeenCalledWith(target);
    clearWatchRingSource(handler);
    expect(ringWatch(target)).toBe(false);
  });

  it("does not let an old host clear a newer source", () => {
    const old = vi.fn(() => true);
    const next = vi.fn(() => true);
    setWatchRingSource([target], old, true);
    setWatchRingSource([target], next, true);
    clearWatchRingSource(old);
    expect(ringWatch(target)).toBe(true);
    clearWatchRingSource(next);
    expect(ringWatch(target)).toBe(false);
  });
});
