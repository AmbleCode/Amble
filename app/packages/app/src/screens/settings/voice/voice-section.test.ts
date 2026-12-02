import { describe, expect, it } from "vitest";
import { resolveHostedVoiceState } from "./voice-section";

describe("resolveHostedVoiceState", () => {
  it("reports no computer without one", () => {
    expect(resolveHostedVoiceState(null, false)).toEqual({ kind: "no-computer" });
  });
  it("reports unknown, never an assumed allowance, when the computer advertises none", () => {
    expect(resolveHostedVoiceState(null, true)).toEqual({ kind: "unknown" });
    expect(resolveHostedVoiceState({ capabilities: {} }, true)).toEqual({ kind: "unknown" });
  });
});
