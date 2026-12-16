import { describe, expect, it, vi } from "vitest";

import {
  detectRemoteViewingDenial,
  registerRemoteViewingSources,
  type RemoteViewingSources,
} from "./facts";

function sources(overrides: Partial<RemoteViewingSources> = {}): RemoteViewingSources {
  return {
    // An older host (no reported plan) still meters Free viewing; legacy paths use it.
    hostTier: () => null,
    viaRelay: () => true,
    pairedAccount: async () => ({ userId: "user" }),
    readUsage: vi.fn(async () => {
      throw new Error("not reached");
    }),
    ...overrides,
  };
}

describe("detectRemoteViewingDenial", () => {
  it("claims nothing until the shell registers its sources", async () => {
    await expect(
      detectRemoteViewingDenial({
        surface: "preview",
        code: "PREVIEW_PAID_REQUIRED",
        serverId: "host",
      }),
    ).resolves.toBeNull();
    const unregister = registerRemoteViewingSources(sources());
    try {
      await expect(
        detectRemoteViewingDenial({
          surface: "preview",
          code: "PREVIEW_PAID_REQUIRED",
          serverId: "host",
        }),
      ).resolves.toMatchObject({ kind: "probable" });
    } finally {
      unregister();
    }
  });

  it("reports local-network-only for a Free host's desktop and reads no usage", async () => {
    const readUsage = vi.fn();
    await expect(
      detectRemoteViewingDenial(
        { surface: "desktop", code: "STREAM_ACCESS_DENIED", serverId: "host" },
        sources({ hostTier: () => "free", readUsage }),
      ),
    ).resolves.toMatchObject({
      kind: "localOnly",
      relation: "same",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(readUsage).not.toHaveBeenCalled();
  });

  it("claims a Free preview allowance is used up only when the account's meter says so", async () => {
    const request = {
      surface: "preview" as const,
      code: "PREVIEW_PAID_REQUIRED",
      serverId: "host",
    };
    const meter = (remaining: number) =>
      vi.fn(async () => ({
        userId: "user",
        tier: "free" as const,
        fetchedAt: "2026-11-01T00:00:00Z",
        meters: [],
        remoteViewingMonthly: {
          id: "remote-viewing" as const,
          state: "available" as const,
          used: 3600 - remaining,
          limit: 3600,
          remaining,
          held: 0,
          period: "utc-month" as const,
          resetAt: "2026-12-01T00:00:00Z",
          estimated: false,
        },
      }));
    await expect(
      detectRemoteViewingDenial(
        request,
        sources({ hostTier: () => "free", readUsage: meter(0) }),
      ),
    ).resolves.toMatchObject({ kind: "hoursUsed", resetAt: "2026-12-01T00:00:00Z" });
    await expect(
      detectRemoteViewingDenial(
        request,
        sources({ hostTier: () => "free", readUsage: meter(600) }),
      ),
    ).resolves.toBeNull();
  });

  it("does not report local-network-only for a Free host on the local network", async () => {
    expect(
      await detectRemoteViewingDenial(
        { surface: "preview", code: "PREVIEW_PAID_REQUIRED", serverId: "host" },
        sources({ hostTier: () => "free", viaRelay: () => false }),
      ),
    ).not.toMatchObject({ kind: "localOnly" });
  });

  it("reads only the account paired with the computer", async () => {
    const readUsage = vi.fn(async () => {
      throw new Error("ACCOUNT_REQUEST_FAILED");
    });
    const denial = await detectRemoteViewingDenial(
      { surface: "preview", code: "PREVIEW_PAID_REQUIRED", serverId: "host" },
      sources({ readUsage }),
    );
    expect(readUsage).toHaveBeenCalledWith("user");
    expect(denial).toMatchObject({ kind: "probable", relation: "same" });
  });

  it("is probable and asks nobody when the computer was paired another way", async () => {
    const readUsage = vi.fn();
    const denial = await detectRemoteViewingDenial(
      { surface: "preview", code: "PREVIEW_PAID_REQUIRED", serverId: "host" },
      sources({ pairedAccount: async () => null, readUsage }),
    );
    expect(denial).toMatchObject({ kind: "probable", relation: "unknown" });
    expect(readUsage).not.toHaveBeenCalled();
  });

  it("never throws and ignores unrelated codes", async () => {
    await expect(
      detectRemoteViewingDenial(
        { surface: "preview", code: "PREVIEW_ACCESS_REVOKED", serverId: "host" },
        sources(),
      ),
    ).resolves.toBeNull();
    await expect(
      detectRemoteViewingDenial(
        { surface: "preview", code: "PREVIEW_PAID_REQUIRED", serverId: "host" },
        sources({
          hostTier: () => {
            throw new Error("boom");
          },
        }),
      ),
    ).resolves.toBeNull();
    await expect(
      detectRemoteViewingDenial(
        { surface: "desktop", code: "STREAM_ACCESS_DENIED", serverId: undefined },
        sources(),
      ),
    ).resolves.toBeNull();
  });
});
