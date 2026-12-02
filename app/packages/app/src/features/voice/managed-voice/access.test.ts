import { describe, expect, it } from "vitest";
import {
  managedVoiceAllowed,
  managedVoiceDaily,
  managedVoiceMessage,
  managedVoiceUsage,
} from "./access";
const now = Date.parse("2026-09-14T12:00:00Z");
function info(remainingMs: number | null = 300000) {
  return {
    capabilities: {
      ambleVoice: {
        version: 1,
        code: remainingMs === 0 ? "VOICE_QUOTA_EXHAUSTED" : "ready",
        usage: {
          tier: remainingMs === null ? "pro" : "free",
          remainingMs,
          allowed: remainingMs !== 0,
          expiresAt: new Date(now + 90000).toISOString(),
          resetAt: "2026-09-15T00:00:00Z",
          maxAudioMs: 120000,
        },
      },
    },
  };
}
describe("voice allowance presentation", () => {
  it.each([3_600_000, 18_000_000])(
    "uses the finite %i ms paid allowance and stops at exhaustion",
    (limitMs) => {
      const paid = {
        capabilities: {
          ...info(null).capabilities,
          ambleVoiceDaily: {
            version: 1,
            tier: "pro",
            limitMs,
            remainingMs: limitMs,
            resetAt: "2026-09-15T00:00:00Z",
            expiresAt: new Date(now + 90_000).toISOString(),
            allowed: true,
          },
        },
      };
      expect(managedVoiceDaily(paid, now)?.remainingMs).toBe(limitMs);
      expect(managedVoiceAllowed(paid, now)).toBe(true);
      expect(managedVoiceMessage(paid, now)).toBe("");
      paid.capabilities.ambleVoiceDaily.remainingMs = 0;
      paid.capabilities.ambleVoiceDaily.allowed = false;
      expect(managedVoiceUsage(paid, now)?.allowed).toBe(true);
      expect(managedVoiceAllowed(paid, now)).toBe(false);
      expect(managedVoiceMessage(paid, now)).toBe("Voice usage will reset in 12 hours.");
    },
  );
  it("preserves strict-v1 allowance when an older host omits daily reporting", () => {
    expect(managedVoiceDaily(info(null), now)).toBeNull();
    expect(managedVoiceAllowed(info(null), now)).toBe(true);
    expect(managedVoiceAllowed(info(0), now)).toBe(false);
    expect(managedVoiceAllowed(null, now)).toBe(false);
  });
  it("keeps available signed-out voice quiet and explains only exhaustion", () => {
    const guest = info(61000);
    guest.capabilities.ambleVoice.usage.tier = "guest";
    expect(managedVoiceUsage(guest, now)?.allowed).toBe(true);
    expect(managedVoiceMessage(guest, now)).toBe("");
    const exhausted = info(0);
    exhausted.capabilities.ambleVoice.usage.tier = "guest";
    expect(managedVoiceMessage(exhausted, now)).toBe("Voice usage will reset in 12 hours.");
    expect(managedVoiceUsage(exhausted, now + 86400000)).toBeNull();
  });
  it("keeps available Free voice quiet", () => {
    expect(managedVoiceUsage(info(123000), now)?.allowed).toBe(true);
    expect(managedVoiceMessage(info(123000), now)).toBe("");
    expect(managedVoiceMessage(info(), now)).toBe("");
  });
  it("keeps an exhausted Free state distinct from unavailable", () => {
    expect(managedVoiceUsage(info(0), now)?.allowed).toBe(false);
    expect(managedVoiceMessage(info(0), now)).toBe("Voice usage will reset in 12 hours.");
  });
  it("uses the host's stated reason instead of always implying an account is required", () => {
    const unavailable = (
      code: "VOICE_SETUP_REQUIRED" | "VOICE_AUTH_REQUIRED" | "VOICE_UNAVAILABLE",
    ) => ({ capabilities: { ambleVoice: { version: 1, code, usage: null } } });
    const setup = managedVoiceMessage(unavailable("VOICE_SETUP_REQUIRED"), now);
    expect(setup).toContain("local speech");
    expect(setup).not.toContain("Sign in for");
    expect(managedVoiceMessage(unavailable("VOICE_AUTH_REQUIRED"), now)).toContain("Sign in");
    expect(managedVoiceMessage(unavailable("VOICE_UNAVAILABLE"), now)).toContain("Local speech");
    // Legacy or malformed capabilities keep the combined fallback.
    expect(managedVoiceMessage({ capabilities: { voice: { enabled: true } } }, now)).toContain(
      "local speech setup",
    );
  });
  it("keeps available Pro voice quiet", () => {
    expect(managedVoiceUsage(info(null), now)?.allowed).toBe(true);
    expect(managedVoiceMessage(info(null), now)).toBe("");
  });
  it.each([
    [3600000, "1 hour"],
    [3600001, "2 hours"],
    [3540000, "59 minutes"],
    [60000, "1 minute"],
    [1000, "less than a minute"],
  ])("uses the host reset deadline with %i milliseconds remaining", (remaining, label) => {
    const exhausted = info(0);
    exhausted.capabilities.ambleVoice.usage.resetAt = new Date(now + remaining).toISOString();
    expect(managedVoiceMessage(exhausted, now)).toBe(`Voice usage will reset in ${label}.`);
    expect(managedVoiceUsage(exhausted, now + remaining)).toBeNull();
  });
  it("denies legacy, malformed and expired capabilities without predicting a reset", () => {
    expect(managedVoiceUsage({ capabilities: { voice: { enabled: true } } }, now)).toBeNull();
    const malformed = info();
    malformed.capabilities.ambleVoice.usage.allowed = false;
    expect(managedVoiceUsage(malformed, now)).toBeNull();
    expect(managedVoiceUsage(info(), now + 90000)).toBeNull();
    expect(managedVoiceUsage(info(0), now + 86400000)).toBeNull();
  });
});
