import { describe, expect, it } from "vitest";
import {
  WatchLiveRuntimeInstallRequestSchema,
  WatchLiveRuntimeRemoveRequestSchema,
  WatchLiveRuntimeResponseSchema,
  WatchLiveRuntimeStatusRequestSchema,
} from "./watch-live-runtime.js";

describe("watch live runtime protocol", () => {
  it("accepts the three owner requests", () => {
    expect(
      WatchLiveRuntimeStatusRequestSchema.parse({
        type: "speech.watch_runtime.status.request",
        requestId: "r1",
      }),
    ).toBeTruthy();
    expect(
      WatchLiveRuntimeInstallRequestSchema.parse({
        type: "speech.watch_runtime.install.request",
        requestId: "r2",
        ownerOptIn: true,
      }),
    ).toBeTruthy();
    expect(
      WatchLiveRuntimeRemoveRequestSchema.parse({
        type: "speech.watch_runtime.remove.request",
        requestId: "r3",
      }),
    ).toBeTruthy();
  });

  it("refuses an install without the literal owner opt-in", () => {
    expect(() =>
      WatchLiveRuntimeInstallRequestSchema.parse({
        type: "speech.watch_runtime.install.request",
        requestId: "r2",
        ownerOptIn: false,
      }),
    ).toThrow();
    expect(() =>
      WatchLiveRuntimeInstallRequestSchema.parse({
        type: "speech.watch_runtime.install.request",
        requestId: "r2",
      }),
    ).toThrow();
  });

  it("keeps the response strict", () => {
    const response = {
      type: "speech.watch_runtime.status.response" as const,
      payload: {
        requestId: "r1",
        status: "absent" as const,
        version: null,
        installedAt: null,
        error: null,
      },
    };
    expect(WatchLiveRuntimeResponseSchema.parse(response)).toEqual(response);
    expect(() =>
      WatchLiveRuntimeResponseSchema.parse({ ...response, extra: true }),
    ).toThrow();
  });
});
