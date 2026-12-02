import { describe, expect, it } from "vitest";
import { callUnavailableReason } from "./conversation-header-controls";

const ready = { hasVoice: true, agentId: "a1", consent: true, otherCall: false, readiness: null };

describe("callUnavailableReason", () => {
  it("allows a call when everything is ready", () => {
    expect(callUnavailableReason(ready)).toBeNull();
  });
  it("names the first blocker", () => {
    expect(callUnavailableReason({ ...ready, hasVoice: false })).toMatch(
      /unavailable on this device/,
    );
    expect(callUnavailableReason({ ...ready, agentId: null })).toMatch(/Send a message first/);
    expect(callUnavailableReason({ ...ready, otherCall: true })).toMatch(/End the active call/);
    expect(callUnavailableReason({ ...ready, consent: false })).toMatch(/Allow managed voice/);
    expect(callUnavailableReason({ ...ready, readiness: "Voice is off on this computer." })).toBe(
      "Voice is off on this computer.",
    );
  });
  it("checks a missing agent before consent", () => {
    expect(callUnavailableReason({ ...ready, agentId: null, consent: false })).toMatch(
      /Send a message first/,
    );
  });
});
