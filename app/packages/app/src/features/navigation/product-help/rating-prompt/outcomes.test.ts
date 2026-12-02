import { describe, expect, test, vi } from "vitest";
import {
  simulatorRatingOutcome,
  viewerRatingOutcome,
} from "@/features/mobile-viewer/client-preview/viewer-rating-outcome";
import { remoteAppRatingOutcome } from "@/features/remote-desktop/remote-app/rating-outcome";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

describe("preview outcomes for the rating prompt", () => {
  test("counts only a viewer the host reported ready", () => {
    const outcome = (state: string, error: string | null = null) =>
      viewerRatingOutcome({ error, viewerState: { state } });
    expect(outcome("ready")).toBe("live");
    expect(outcome("loading")).toBe("pending");
    expect(outcome("disconnected")).toBe("failed");
    expect(outcome("revoked")).toBe("failed");
    expect(outcome("ready", "PREVIEW_CLIENT_FAILED")).toBe("failed");
    expect(viewerRatingOutcome({ error: null, viewerState: null })).toBe("closed");
  });

  test("needs a picture from a connected simulator", () => {
    expect(simulatorRatingOutcome("connected", false)).toBe("pending");
    expect(simulatorRatingOutcome("connected", true)).toBe("live");
    expect(simulatorRatingOutcome("reconnecting", true)).toBe("pending");
    expect(simulatorRatingOutcome("failed", true)).toBe("failed");
    expect(simulatorRatingOutcome("stopped", false)).toBe("closed");
  });

  test("maps the remote app stream phases", () => {
    expect(remoteAppRatingOutcome({ phase: "connecting" })).toBe("pending");
    expect(remoteAppRatingOutcome({ phase: "reconnecting" })).toBe("pending");
    expect(remoteAppRatingOutcome({ phase: "error", code: "STREAM_UNAVAILABLE" })).toBe("failed");
    expect(
      remoteAppRatingOutcome({ phase: "ready", encoder: "vp8", softwareFallback: false } as never),
    ).toBe("live");
  });
});
