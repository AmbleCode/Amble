import { describe, expect, it } from "vitest";
import { watchCapabilities } from "./capabilities";

const all = {
  connected: true,
  canWrite: true,
  thirdPartyAiAllowed: true,
  speechReady: true,
  liveCallsEnabled: true,
  liveRuntimeReady: true,
};

describe("watch capability readiness", () => {
  it("reports every capability ready when the phone's own gates are open", () => {
    expect(watchCapabilities(all)).toEqual({
      voiceNotes: { available: true },
      approvals: { available: true },
      fullCommand: { available: true },
      queuedSend: { available: true },
      liveCalls: { available: true },
    });
  });

  it("names the connection before any other reason", () => {
    const value = watchCapabilities({ ...all, connected: false, thirdPartyAiAllowed: false });
    expect(value.voiceNotes).toEqual({ available: false, reason: "connection" });
    expect(value.approvals).toEqual({ available: false, reason: "connection" });
    expect(value.queuedSend).toEqual({ available: false, reason: "connection" });
    expect(value.liveCalls).toEqual({ available: false, reason: "connection" });
    // Redaction is a phone policy, so it does not depend on the host link.
    expect(value.fullCommand).toEqual({ available: true });
  });

  it("separates a missing grant, consent, provider, build flag and runtime", () => {
    expect(watchCapabilities({ ...all, canWrite: false }).voiceNotes).toEqual({
      available: false,
      reason: "permission",
    });
    expect(watchCapabilities({ ...all, thirdPartyAiAllowed: false }).voiceNotes).toEqual({
      available: false,
      reason: "consent",
    });
    expect(watchCapabilities({ ...all, speechReady: false }).voiceNotes).toEqual({
      available: false,
      reason: "provider",
    });
    expect(watchCapabilities({ ...all, liveCallsEnabled: false }).liveCalls).toEqual({
      available: false,
      reason: "unavailable",
    });
    expect(watchCapabilities({ ...all, liveRuntimeReady: false }).liveCalls).toEqual({
      available: false,
      reason: "runtime",
    });
  });

  it("keeps live calls behind the phone's existing consent even with a runtime", () => {
    expect(
      watchCapabilities({ ...all, thirdPartyAiAllowed: false, liveRuntimeReady: true }).liveCalls,
    ).toEqual({ available: false, reason: "consent" });
  });
});
