import { describe, expect, it } from "vitest";
import {
  hostUsesAccountVoice,
  managedVoiceAllowed,
  managedVoiceMessage,
  managedVoiceUsage,
} from "./access";

const now = Date.parse("2026-12-15T12:00:00Z");
function info(tier: "guest" | "free" | "pro", remainingMs: number | null = 300000) {
  return {
    capabilities: {
      ambleVoice: {
        version: 1,
        code: remainingMs === 0 ? "VOICE_QUOTA_EXHAUSTED" : "ready",
        usage: {
          tier,
          remainingMs,
          allowed: remainingMs !== 0,
          maxAudioMs: 120000,
          expiresAt: new Date(now + 90000).toISOString(),
          resetAt: new Date(now + 3 * 3600000).toISOString(),
        },
      },
    },
  };
}

describe("voice status", () => {
  it("allows the computer's own speech model", () => {
    expect(managedVoiceAllowed(info("guest"), now)).toBe(true);
    expect(managedVoiceMessage(info("guest"), now)).toBe("");
  });

  it("explains when its allowance resets", () => {
    expect(managedVoiceAllowed(info("guest", 0), now)).toBe(false);
    expect(managedVoiceMessage(info("guest", 0), now)).toBe("Voice usage will reset in 3 hours.");
  });

  it.each([
    ["free", 300000],
    ["free", 0],
    ["pro", null],
  ] as const)("refuses a computer that reports %s account voice (%s)", (tier, remaining) => {
    const value = info(tier, remaining);
    expect(hostUsesAccountVoice(value)).toBe(true);
    expect(managedVoiceUsage(value, now)).toBeNull();
    expect(managedVoiceAllowed(value, now)).toBe(false);
    expect(managedVoiceMessage(value, now)).toContain("no longer offers");
  });

  it("still refuses account voice after its report has expired", () => {
    expect(hostUsesAccountVoice(info("pro", null))).toBe(true);
    expect(managedVoiceAllowed(info("pro", null), now + 3600000)).toBe(false);
  });

  it("ignores missing or malformed status", () => {
    for (const value of [null, {}, { capabilities: {} }, { capabilities: { ambleVoice: 1 } }]) {
      expect(hostUsesAccountVoice(value)).toBe(false);
      expect(managedVoiceUsage(value, now)).toBeNull();
    }
  });
});
