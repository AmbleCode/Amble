import { describe, expect, it, vi } from "vitest";
import { elementTarget, surfaceTarget } from "@/features/app-development/visual-controls";
import {
  canReviewSource,
  isSourcePreviewPrivate,
  isSupportedSourceHost,
  sourceApplyAction,
} from "./integration";

describe("local visual source composition", () => {
  it.each(["directPipe", "directSocket"])("supports local %s", (type) => {
    expect(
      isSupportedSourceHost({
        connectionStatus: "online",
        activeConnection: { type, endpoint: "local" },
      }),
    ).toBe(true);
  });
  it.each(["127.0.0.1:1234", "localhost:1234"])("supports loopback %s", (endpoint) => {
    expect(
      isSupportedSourceHost({
        connectionStatus: "online",
        activeConnection: { type: "directTcp", endpoint },
      }),
    ).toBe(true);
  });
  it.each(["relay", "remoteSsh"])("denies %s", (type) => {
    expect(
      isSupportedSourceHost({
        connectionStatus: "online",
        activeConnection: { type, endpoint: "local" },
      }),
    ).toBe(false);
  });
  it("denies LAN, missing and disconnected hosts", () => {
    expect(
      isSupportedSourceHost({
        connectionStatus: "online",
        activeConnection: { type: "directTcp", endpoint: "192.168.1.2:1234" },
      }),
    ).toBe(false);
    expect(isSupportedSourceHost(null)).toBe(false);
    expect(
      isSupportedSourceHost({
        connectionStatus: "offline",
        activeConnection: { type: "directPipe", endpoint: "local" },
      }),
    ).toBe(false);
  });
  it("requires every project/host/element gate and retains copy fallback", () => {
    const allowed = {
      localHost: true,
      editingHost: true,
      cwd: "project",
      client: {},
      element: elementTarget("#selected"),
      browser: {},
    };
    expect(canReviewSource(allowed)).toBe(true);
    for (const patch of [
      { localHost: false },
      { editingHost: false },
      { cwd: null },
      { client: null },
      { element: null },
      { element: surfaceTarget("browser", "Browser") },
      { browser: { profilePartition: "private" } },
    ])
      expect(canReviewSource({ ...allowed, ...patch })).toBe(false);
    expect(isSourcePreviewPrivate(false, null)).toBe(true);
    expect(isSourcePreviewPrivate(true, { profilePartition: "private" })).toBe(true);
    const review = vi.fn();
    const copy = vi.fn();
    expect(sourceApplyAction(true, review, copy)).toEqual({
      onApply: review,
      label: "Review source edit",
    });
    expect(sourceApplyAction(false, review, copy)).toEqual({
      onApply: copy,
      label: "Copy confirmed change set",
    });
  });
});
