import { describe, expect, it, vi } from "vitest";
import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import {
  classifyDenialCandidate,
  isFreeDesktopOffNetworkDenial,
  isFreeOffNetworkDenial,
  isPaidHoursCandidate,
  REMOTE_TIME_EXHAUSTED_REASON,
  resolveRemoteViewingDenial,
  type RemoteViewingDenialInput,
} from "./classify";

// An older host (or one that reports no plan) still meters Free viewing against the
// 30-minute pool, so the legacy paths are exercised with an unknown host tier.
const base: RemoteViewingDenialInput = {
  surface: "preview",
  code: "PREVIEW_PAID_REQUIRED",
  hostTier: null,
  viaRelay: true,
};

function usage(remaining: number | null, overrides: Partial<AccountUsage> = {}): AccountUsage {
  return {
    userId: "9f6d6e0e-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
    fetchedAt: "2026-10-27T12:00:00Z",
    tier: "free",
    meters: [],
    remoteViewing: {
      id: "remote-viewing",
      state: remaining === null ? "unavailable" : "available",
      used: remaining === null ? null : 1800 - remaining,
      limit: 1800,
      remaining,
      held: 0,
      period: "utc-month",
      resetAt: "2026-11-01T00:00:00Z",
      estimated: false,
    },
    ...overrides,
  } as AccountUsage;
}

describe("classifyDenialCandidate", () => {
  it("treats the paid-required preview denial as the allowance on a legacy host", () => {
    expect(classifyDenialCandidate(base)).toBe("probable");
    expect(classifyDenialCandidate({ ...base, hostTier: "free" })).toBe("probable");
  });

  it("ignores every code that is not a remote viewing refusal", () => {
    for (const code of [
      "PREVIEW_ACCESS_DENIED",
      "PREVIEW_ACCESS_REVOKED",
      "PREVIEW_CONNECTION_TIMEOUT",
      "PREVIEW_HOST_UNAVAILABLE",
      "STREAM_DESKTOP_BUSY",
    ])
      expect(classifyDenialCandidate({ ...base, code })).toBe("none");
    expect(
      classifyDenialCandidate({ ...base, surface: "desktop", code: "STREAM_DESKTOP_BUSY" }),
    ).toBe("none");
    expect(classifyDenialCandidate({ ...base, surface: "desktop", code: "STREAM_REVOKED" })).toBe(
      "none",
    );
  });

  it("never blames the Free pool for a paid host", () => {
    for (const hostTier of ["premium", "ai", "business"] as const)
      expect(classifyDenialCandidate({ ...base, hostTier })).toBe("none");
  });

  it("needs proof for the ambiguous codes and only on the relay", () => {
    const disconnected = { ...base, code: "PREVIEW_DISCONNECTED" };
    expect(classifyDenialCandidate(disconnected)).toBe("check");
    expect(classifyDenialCandidate({ ...disconnected, viaRelay: false })).toBe("none");
    // A host that reports no tier may still meter Free desktop sessions.
    const desktop = {
      ...base,
      surface: "desktop" as const,
      code: "STREAM_ACCESS_DENIED",
      hostTier: null,
    };
    expect(classifyDenialCandidate(desktop)).toBe("check");
    expect(classifyDenialCandidate({ ...desktop, viaRelay: false })).toBe("none");
  });

  it("does not count Free desktop sessions against the remote viewing allowance", () => {
    const desktop = {
      ...base,
      surface: "desktop" as const,
      code: "STREAM_ACCESS_DENIED",
      hostTier: "free" as const,
    };
    expect(classifyDenialCandidate(desktop)).toBe("none");
  });

  it("prefers a structured reason from a newer host", () => {
    expect(
      classifyDenialCandidate({
        ...base,
        code: "PREVIEW_ACCESS_DENIED",
        hostReason: REMOTE_TIME_EXHAUSTED_REASON,
      }),
    ).toBe("reported");
  });
});

describe("isFreeOffNetworkDenial", () => {
  const preview = {
    surface: "preview" as const,
    code: "PREVIEW_PAID_REQUIRED",
    hostTier: "free" as const,
    viaRelay: true,
  };

  it("recognizes a Free host refusing relayed desktop while allowing metered relayed preview", () => {
    expect(isFreeOffNetworkDenial(preview)).toBe(false);
    expect(
      isFreeOffNetworkDenial({
        ...preview,
        surface: "desktop",
        code: "STREAM_ACCESS_DENIED",
      }),
    ).toBe(true);
  });

  it("never claims it for paid or unknown hosts, local viewing or unrelated codes", () => {
    for (const hostTier of ["premium", "ai", "business", null] as const)
      expect(isFreeOffNetworkDenial({ ...preview, hostTier })).toBe(false);
    expect(isFreeOffNetworkDenial({ ...preview, viaRelay: false })).toBe(false);
    expect(isFreeOffNetworkDenial({ ...preview, code: "PREVIEW_ACCESS_REVOKED" })).toBe(false);
    expect(isFreeOffNetworkDenial({ ...preview, code: "STREAM_ACCESS_DENIED" })).toBe(false);
    expect(
      isFreeOffNetworkDenial({ ...preview, surface: "desktop", code: "PREVIEW_PAID_REQUIRED" }),
    ).toBe(false);
  });
});

describe("isFreeDesktopOffNetworkDenial", () => {
  const input = { code: "STREAM_ACCESS_DENIED", hostTier: "free" as const, viaRelay: true };

  it("recognizes a Free host refusing the desktop on the relay", () => {
    expect(isFreeDesktopOffNetworkDenial(input)).toBe(true);
  });

  it("leaves paid hosts, unknown tiers, the local network and other codes alone", () => {
    expect(isFreeDesktopOffNetworkDenial({ ...input, hostTier: "premium" })).toBe(false);
    expect(isFreeDesktopOffNetworkDenial({ ...input, hostTier: null })).toBe(false);
    expect(isFreeDesktopOffNetworkDenial({ ...input, viaRelay: false })).toBe(false);
    expect(isFreeDesktopOffNetworkDenial({ ...input, code: "STREAM_REVOKED" })).toBe(false);
  });
});

describe("resolveRemoteViewingDenial", () => {
  const unknown = { relation: "unknown" as const, readUsage: vi.fn() };

  it("reports local-network-only for Free relayed desktop without reading any usage meter", async () => {
    const readUsage = vi.fn();
    const input = {
      ...base,
      surface: "desktop" as const,
      code: "STREAM_ACCESS_DENIED",
      hostTier: "free" as const,
    };
    await expect(
      resolveRemoteViewingDenial(input, { relation: "same", readUsage }),
    ).resolves.toEqual({ kind: "localOnly", relation: "same", code: input.code, resetAt: null });
    expect(readUsage).not.toHaveBeenCalled();
  });

  it("reports hoursUsed for Free relayed preview only when the owner's monthly meter is exhausted", async () => {
    const previewInput = { ...base, hostTier: "free" as const };
    const meter = {
      id: "remote-viewing" as const,
      state: "available" as const,
      used: 3600,
      limit: 3600,
      remaining: 0,
      held: 0,
      period: "utc-month" as const,
      resetAt: "2026-12-01T00:00:00Z",
      estimated: false,
    };
    await expect(
      resolveRemoteViewingDenial(previewInput, {
        relation: "same",
        readUsage: async () => ({ ...usage(0), remoteViewingMonthly: meter }),
      }),
    ).resolves.toEqual({
      kind: "hoursUsed",
      relation: "same",
      code: "PREVIEW_PAID_REQUIRED",
      resetAt: "2026-12-01T00:00:00Z",
    });
    await expect(
      resolveRemoteViewingDenial(previewInput, {
        relation: "same",
        readUsage: async () => ({
          ...usage(600),
          remoteViewingMonthly: { ...meter, used: 600, remaining: 3000 },
        }),
      }),
    ).resolves.toBeNull();
  });

  it("does not report local-network-only for a paid host or local viewing", async () => {
    await expect(
      resolveRemoteViewingDenial({ ...base, hostTier: "premium" }, unknown),
    ).resolves.toBeNull();
    // Off the relay a Free host is never the reason; the legacy hedged wording is all that remains.
    expect(
      await resolveRemoteViewingDenial({ ...base, hostTier: "free", viaRelay: false }, unknown),
    ).not.toMatchObject({ kind: "localOnly" });
  });

  it("stays probable when the account cannot be compared", async () => {
    await expect(resolveRemoteViewingDenial(base, unknown)).resolves.toEqual({
      kind: "probable",
      relation: "unknown",
      code: "PREVIEW_PAID_REQUIRED",
      resetAt: null,
    });
    expect(unknown.readUsage).not.toHaveBeenCalled();
  });

  it("confirms exhaustion from the same account's own meter and keeps its reset date", async () => {
    const denial = await resolveRemoteViewingDenial(base, {
      relation: "same",
      readUsage: async () => usage(0),
    });
    expect(denial).toEqual({
      kind: "exhausted",
      relation: "same",
      code: "PREVIEW_PAID_REQUIRED",
      resetAt: "2026-11-01T00:00:00Z",
    });
  });

  it("confirms an ambiguous disconnect only when the meter is empty", async () => {
    const input = { ...base, code: "PREVIEW_DISCONNECTED" };
    await expect(
      resolveRemoteViewingDenial(input, { relation: "same", readUsage: async () => usage(0) }),
    ).resolves.toMatchObject({ kind: "exhausted", code: "PREVIEW_DISCONNECTED" });
    await expect(
      resolveRemoteViewingDenial(input, { relation: "same", readUsage: async () => usage(600) }),
    ).resolves.toBeNull();
    await expect(resolveRemoteViewingDenial(input, unknown)).resolves.toBeNull();
    await expect(
      resolveRemoteViewingDenial(input, {
        relation: "same",
        readUsage: async () => {
          throw new Error("ACCOUNT_REQUEST_FAILED");
        },
      }),
    ).resolves.toBeNull();
  });

  it("does not blame the allowance when the same account still has time", async () => {
    await expect(
      resolveRemoteViewingDenial(base, { relation: "same", readUsage: async () => usage(900) }),
    ).resolves.toBeNull();
  });

  it("falls back to probable when the meter is unreadable or unavailable", async () => {
    for (const readUsage of [
      async () => usage(null),
      async () => usage(0, { tier: "premium" }),
      async () => {
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      },
    ])
      await expect(
        resolveRemoteViewingDenial(base, { relation: "same", readUsage }),
      ).resolves.toMatchObject({ kind: "probable", relation: "same" });
  });

  it("reports a host-supplied reason without asking any account", async () => {
    const readUsage = vi.fn();
    await expect(
      resolveRemoteViewingDenial(
        { ...base, hostTier: null, hostReason: REMOTE_TIME_EXHAUSTED_REASON },
        { relation: "unknown", readUsage },
      ),
    ).resolves.toMatchObject({ kind: "exhausted", relation: "unknown" });
    expect(readUsage).not.toHaveBeenCalled();
  });

  it("returns null for unrelated failures", async () => {
    await expect(
      resolveRemoteViewingDenial({ ...base, code: "PREVIEW_ACCESS_REVOKED" }, unknown),
    ).resolves.toBeNull();
  });
});

describe("a paid plan's monthly remote viewing hours", () => {
  const paid = { ...base, hostTier: "premium" as const };
  const hours = (remaining: number | null, overrides: Record<string, unknown> = {}) =>
    ({
      userId: "9f6d6e0e-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
      fetchedAt: "2026-11-18T12:00:00Z",
      tier: "premium",
      meters: [],
      remoteViewingMonthly: {
        id: "remote-viewing",
        state: remaining === null ? "unavailable" : "available",
        used: remaining === null ? null : 72000 - remaining,
        limit: 72000,
        remaining,
        held: 0,
        period: "utc-month",
        resetAt: "2026-12-01T00:00:00Z",
        estimated: false,
      },
      ...overrides,
    }) as AccountUsage;

  it("is only a candidate on a relayed host with a refusal code (including Free app preview, not Free desktop)", () => {
    expect(isPaidHoursCandidate(paid)).toBe(true);
    expect(isPaidHoursCandidate({ ...paid, code: "PREVIEW_DISCONNECTED" })).toBe(true);
    expect(
      isPaidHoursCandidate({ ...paid, surface: "desktop", code: "STREAM_ACCESS_DENIED" }),
    ).toBe(true);
    expect(isPaidHoursCandidate({ ...paid, viaRelay: false })).toBe(false);
    expect(isPaidHoursCandidate({ ...paid, code: "PREVIEW_ACCESS_REVOKED" })).toBe(false);
    expect(isPaidHoursCandidate({ ...paid, surface: "desktop" })).toBe(false);
    expect(isPaidHoursCandidate({ ...base, hostTier: null })).toBe(false);
    expect(isPaidHoursCandidate({ ...base, hostTier: "free" })).toBe(true);
    expect(
      isPaidHoursCandidate({
        ...base,
        surface: "desktop",
        code: "STREAM_ACCESS_DENIED",
        hostTier: "free",
      }),
    ).toBe(false);
  });

  it("says the hours are used up only when the owner's own meter shows it", async () => {
    await expect(
      resolveRemoteViewingDenial(paid, { relation: "same", readUsage: async () => hours(0) }),
    ).resolves.toEqual({
      kind: "hoursUsed",
      relation: "same",
      code: "PREVIEW_PAID_REQUIRED",
      resetAt: "2026-12-01T00:00:00Z",
    });
  });

  it("claims nothing when hours remain, the meter is unreadable, or the account is not the owner", async () => {
    const readUsage = vi.fn(async () => hours(0));
    await expect(
      resolveRemoteViewingDenial(paid, { relation: "unknown", readUsage }),
    ).resolves.toBeNull();
    expect(readUsage).not.toHaveBeenCalled();
    for (const read of [
      async () => hours(3600),
      async () => hours(null),
      async () => hours(0, { remoteViewingMonthly: undefined }),
      // A Free report carries no plan hours, even if the field were present.
      async () => hours(0, { tier: "free" }),
      async () => {
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      },
    ])
      await expect(
        resolveRemoteViewingDenial(paid, { relation: "same", readUsage: read }),
      ).resolves.toBeNull();
  });

  it("never reuses the Free pool wording for a paid host", async () => {
    // Legacy meter at zero, no plan hours reported: still nothing is claimed.
    await expect(
      resolveRemoteViewingDenial(paid, {
        relation: "same",
        readUsage: async () => usage(0, { tier: "premium" }),
      }),
    ).resolves.toBeNull();
  });
});
