import { describe, expect, test } from "vitest";
import {
  isRelayQuotaMessage,
  probeQuotaBlockedUntil,
  RELAY_QUOTA_PROBE_BACKOFF_MS,
} from "./probe-quota";

describe("relay quota probe backoff", () => {
  test("recognises relay quota refusals and nothing else", () => {
    expect(isRelayQuotaMessage("Unexpected server response: 429")).toBe(true);
    expect(isRelayQuotaMessage("Too Many Requests")).toBe(true);
    expect(isRelayQuotaMessage("request failed with status 429")).toBe(true);
    expect(isRelayQuotaMessage("Connection timed out")).toBe(false);
    expect(isRelayQuotaMessage("port 1429 refused")).toBe(false);
    expect(isRelayQuotaMessage(null)).toBe(false);
  });

  test("parks a candidate for the quota window on the observed refusal", () => {
    expect(
      probeQuotaBlockedUntil({
        now: 1_000,
        error: new Error("Unexpected server response: 429"),
      }),
    ).toBe(1_000 + RELAY_QUOTA_PROBE_BACKOFF_MS);
    expect(probeQuotaBlockedUntil({ now: 1_000, error: new Error("Connection timed out") })).toBe(
      0,
    );
    expect(probeQuotaBlockedUntil({ now: 1_000, error: "Too Many Requests" })).toBe(
      1_000 + RELAY_QUOTA_PROBE_BACKOFF_MS,
    );
    expect(probeQuotaBlockedUntil({ now: 1_000, error: { code: 429 } })).toBe(0);
  });
});
