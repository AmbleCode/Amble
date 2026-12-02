import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearUploadPreviewCacheForTests,
  getCachedUploadPreview,
  getInFlightUploadPreview,
  setCachedUploadPreview,
  settleInFlightUploadPreview,
  trackInFlightUploadPreview,
} from "./preview-cache";
import type { UploadPreviewSource } from "./upload-preview-source";

const TTL = 5 * 60 * 1000;

describe("artifact preview cache expiration", () => {
  beforeEach(() => {
    clearUploadPreviewCacheForTests();
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    clearUploadPreviewCacheForTests();
  });

  it("reclaims expired heavy text references when unrelated new previews arrive", () => {
    const selected: UploadPreviewSource = { kind: "text", text: "unsent viewer selection" };
    setCachedUploadPreview("expired-selected", selected);
    for (let index = 0; index < 127; index += 1) {
      setCachedUploadPreview(`expired-${index}`, { kind: "text", text: "x".repeat(512 * 1024) });
    }
    const heldByViewer = getCachedUploadPreview("expired-selected");
    vi.setSystemTime(TTL + 1);
    const deletion = vi.spyOn(Map.prototype, "delete");
    setCachedUploadPreview("fresh", { kind: "text", text: "new" });
    const expiredDeleted = deletion.mock.calls.filter(([key]) =>
      String(key).startsWith("expired-"),
    );
    expect(expiredDeleted).toHaveLength(128);
    expect(heldByViewer).toBe(selected);
    expect(getCachedUploadPreview("fresh")).toEqual({ kind: "text", text: "new" });
  });

  it("preserves warm hits, the exact TTL boundary and replacement freshness", () => {
    const warm: UploadPreviewSource = { kind: "uri", uri: "blob:warm" };
    setCachedUploadPreview("warm", warm);
    vi.setSystemTime(TTL);
    setCachedUploadPreview("other", { kind: "text", text: "other" });
    expect(getCachedUploadPreview("warm")).toBe(warm);
    setCachedUploadPreview("warm", warm);
    vi.setSystemTime(TTL + 1);
    setCachedUploadPreview("new", { kind: "text", text: "new" });
    expect(getCachedUploadPreview("warm")).toBe(warm);
  });

  it("retains the entry cap and least recently used warm eviction", () => {
    for (let index = 0; index < 128; index += 1) {
      setCachedUploadPreview(`warm-${index}`, { kind: "text", text: `${index}` });
    }
    const first = getCachedUploadPreview("warm-0");
    setCachedUploadPreview("next", { kind: "text", text: "next" });
    expect(getCachedUploadPreview("warm-0")).toBe(first);
    expect(getCachedUploadPreview("warm-1")).toBeUndefined();
    expect(getCachedUploadPreview("warm-127")).toEqual({ kind: "text", text: "127" });
  });

  it("leaves pending loads and newer shared acquisitions intact during expiry", async () => {
    setCachedUploadPreview("expired", { kind: "uri", uri: "blob:still-mounted" });
    let resolve!: (source: UploadPreviewSource) => void;
    const pending = new Promise<UploadPreviewSource>((done) => {
      resolve = done;
    });
    const newer = Promise.resolve<UploadPreviewSource>({ kind: "text", text: "newer" });
    trackInFlightUploadPreview("loading", pending);
    vi.setSystemTime(TTL + 1);
    setCachedUploadPreview("fresh", { kind: "text", text: "fresh" });
    expect(getInFlightUploadPreview("loading")).toBe(pending);
    trackInFlightUploadPreview("loading", newer);
    resolve({ kind: "text", text: "late" });
    await pending;
    settleInFlightUploadPreview("loading", pending);
    expect(getInFlightUploadPreview("loading")).toBe(newer);
    settleInFlightUploadPreview("loading", newer);
    expect(getInFlightUploadPreview("loading")).toBeUndefined();
  });
});
