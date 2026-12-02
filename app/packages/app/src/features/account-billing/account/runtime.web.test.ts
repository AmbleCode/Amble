import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostDirectoryStatusSchema } from "@getpaseo/protocol/host-directory";

vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
vi.mock("@/features/host-presence/host-wake/runtime/index", () => ({
  clearHostWakeGrants: vi.fn(),
  rearmHostWakeSync: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const fixtureState = Buffer.from(new Uint8Array(32).fill(19)).toString("base64url");

it("account retirement snapshots starting subscribers during reentrant changes", async () => {
  const events = await import("./session-events");
  const calls: string[] = [];
  const later = () => calls.push("later");
  let unsubscribeLater: (() => void) | undefined;
  const unsubscribeFirst = events.subscribeAccountSession(() => {
    calls.push("first");
    unsubscribeSecond();
    unsubscribeLater = events.subscribeAccountSession(later);
  });
  const unsubscribeSecond = events.subscribeAccountSession(() => calls.push("second"));
  try {
    events.notifyAccountSession();
    expect(calls).toEqual(["first", "second"]);
    events.notifyAccountSession();
    expect(calls).toEqual(["first", "second", "first", "later"]);
  } finally {
    unsubscribeFirst();
    unsubscribeSecond();
    unsubscribeLater?.();
  }
});

const fixtureCode = "44444444-4444-4444-8444-444444444444";
const fixtureUser = "55555555-5555-4555-8555-555555555555";

it("browser logout retires account pairings", async () => {
  const lifecycle = await import("./pairing-lifecycle");
  const cleanup = vi.fn(async () => {});
  lifecycle.registerAccountPairingCleanup(cleanup);
  const runtime = await import("./runtime.web");
  await runtime.getAccountBridge()!.request({ action: "signOut" });
  expect(cleanup).toHaveBeenCalledOnce();
});
const directoryOffer = {
  serverId: "srv_browser_peer",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

interface FakeWindow {
  location: {
    origin: string;
    pathname: string;
    search: string;
    href: string;
    assign: (url: string) => void;
  };
  history: { replaceState: (data: unknown, title: string, url: string) => void };
  localStorage: Storage;
  sessionStorage: Storage;
  crypto: {
    getRandomValues: (bytes: Uint8Array) => Uint8Array;
    subtle: { digest: (alg: string, data: Uint8Array) => Promise<ArrayBuffer> };
  };
}

function memoryStorage(values = new Map<string, string>()): Storage {
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}

it.each(["account switch", "revoked session"])("revokes saved wake setup on %s", async (change) => {
  installWindow();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        access_token: "fixture-access",
        refresh_token: "fixture-refresh",
        expires_in: change === "revoked session" ? -1 : 3600,
        user: { id: fixtureUser },
      }),
    )
    .mockResolvedValueOnce(
      change === "account switch"
        ? Response.json({
            access_token: "fixture-access-b",
            refresh_token: "fixture-refresh-b",
            expires_in: 3600,
            user: { id: "66666666-6666-4666-8666-666666666666" },
          })
        : Response.json({ error_code: "invalid_grant" }, { status: 401 }),
    );
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.web");
  const lifecycle = await import("@/features/host-presence/host-wake/runtime/index");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  vi.mocked(lifecycle.clearHostWakeGrants).mockClear();
  if (change === "account switch")
    await bridge.signInWithPassword!({ email: "b@example.test", password: "fixture" });
  else await runtime.getAccountAccessToken();
  expect(lifecycle.clearHostWakeGrants).toHaveBeenCalledOnce();
});

function installWindow(search = "") {
  const assigned: string[] = [];
  const replaced: string[] = [];
  const local = memoryStorage();
  const session = memoryStorage();
  const origin = "https://app.example.test";
  const pathname = "/settings";
  const fake = {
    location: {
      origin,
      pathname,
      search,
      get href() {
        return `${origin}${pathname}${fake.location.search}`;
      },
      assign: (url: string) => {
        assigned.push(url);
      },
    },
    history: {
      replaceState: (_data: unknown, _title: string, url: string) => {
        replaced.push(url);
        fake.location.search = new URL(url).search;
      },
    },
    localStorage: local,
    sessionStorage: session,
    crypto: {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(19),
      subtle: {
        digest: async (_alg: string, data: Uint8Array) =>
          new Uint8Array(createHash("sha256").update(data).digest()).buffer as ArrayBuffer,
      },
    },
  };
  vi.stubGlobal("window", fake);
  return { assigned, replaced, local, session, fake: fake as unknown as FakeWindow };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co");
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
});

describe("plain-browser web account bridge", () => {
  it("browser startup refresh announces discovery while signout and subsequent sign-in retire", async () => {
    const page = installWindow();
    page.local.setItem("lyre.account.abcdefghijklmnopqrst.supabase.co.refresh", "saved-refresh");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          access_token: "web-access",
          refresh_token: "web-refresh",
          expires_in: 3600,
          user: { id: fixtureUser },
        }),
      ),
    );
    const events = await import("./session-events");
    const observed = vi.fn();
    const stop = events.subscribeAccountSession(observed);
    const runtime = await import("./runtime.web");
    try {
      await runtime.getAccountAccessToken();
      expect(observed).toHaveBeenCalledExactlyOnceWith("initial-discovery");
      await runtime.getAccountBridge().request({ action: "signOut" });
      observed.mockClear();
      await runtime.getAccountBridge().signInWithPassword!({
        email: "fixture@example.test",
        password: "fixture",
      });
      expect(observed.mock.calls).toEqual([["retirement"], ["retirement"]]);
      expect(JSON.stringify(observed.mock.calls)).not.toContain(fixtureUser);
    } finally {
      stop();
    }
  });

  it.each([true, false])(
    "reads the current account's server bot-check flag (%s)",
    async (required) => {
      installWindow();
      const fetcher = vi.fn(async (url: string, input?: RequestInit) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        expect(url).toBe(
          "https://abcdefghijklmnopqrst.supabase.co/rest/v1/rpc/lyre_voice_verification_status",
        );
        expect(input?.body).toBe("{}");
        expect(new Headers(input?.headers).get("Authorization")).toBe("Bearer web-access");
        return Response.json({ required, verifiedUntil: null });
      });
      vi.stubGlobal("fetch", fetcher);
      const bridge = (await import("./runtime.web")).getAccountBridge();
      await expect(bridge.verificationRequired!()).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
      expect(fetcher).not.toHaveBeenCalled();
      await bridge.signInWithPassword!({
        email: "user@example.test",
        password: "fixture-password",
      });
      expect(await bridge.verificationRequired!()).toBe(required);
    },
  );
  it("embedded Studio completes PKCE without navigating or sharing its verifier", async () => {
    const { assigned } = installWindow();
    const startProvider = vi.fn(async () => fixtureCode);
    const cancel = vi.fn();
    const { installWebAccountOAuthPort } = await import("./oauth-port");
    const retire = installWebAccountOAuthPort({ startProvider, cancel });
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
      expect(JSON.parse(options?.body as string)).toMatchObject({
        auth_code: fixtureCode,
        code_verifier: fixtureState,
      });
      return Response.json({
        access_token: "fixture-access",
        refresh_token: "fixture-refresh",
        expires_in: 3600,
        user: { id: fixtureUser },
      });
    });
    vi.stubGlobal("fetch", fetcher);
    try {
      const bridge = (await import("./runtime.web")).getAccountBridge();
      await bridge.request({ action: "signInWithProvider", value: "google" });
      expect(startProvider).toHaveBeenCalledWith({
        provider: "google",
        state: fixtureState,
        challenge: expect.any(String),
      });
      expect(assigned).toEqual([]);
      expect((await bridge.request({ action: "status" })).userId).toBe(fixtureUser);
    } finally {
      retire();
    }
  });
  it("opens only a verified Stripe checkout for the signed-in account's billing host", async () => {
    const { assigned } = installWindow();
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.includes("/auth/v1/token"))
        return Response.json({
          access_token: "web-access",
          refresh_token: "web-refresh",
          expires_in: 3600,
          user: { id: fixtureUser },
        });
      expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer web-access");
      expect(options?.credentials).toBe("omit");
      if (url.endsWith("/rpc/lyre_billing_account_host"))
        return Response.json("11111111-1111-4111-8111-111111111111");
      expect(url).toContain("/functions/v1/amble-billing");
      expect(JSON.parse(options?.body as string)).toEqual({
        hostId: "11111111-1111-4111-8111-111111111111",
        action: "checkout",
        interval: "month",
        tier: "premium",
      });
      return Response.json({ kind: "checkout", url: "https://checkout.stripe.com/c/pay/fixture" });
    });
    vi.stubGlobal("fetch", fetcher);
    const bridge = (await import("./runtime.web")).getAccountBridge();
    expect(
      (await bridge.billing!({ action: "checkout", interval: "month", tier: "premium" })).code,
    ).toBe("ACCOUNT_AUTH_REQUIRED");
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect(
      (await bridge.billing!({ action: "checkout", interval: "month", tier: "premium" })).code,
    ).toBeNull();
    expect(assigned).toEqual(["https://checkout.stripe.com/c/pay/fixture"]);
  });

  it("refuses a non-Stripe checkout URL and never navigates", async () => {
    const { assigned } = installWindow();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        if (url.endsWith("/rpc/lyre_billing_account_host"))
          return Response.json("11111111-1111-4111-8111-111111111111");
        return Response.json({ kind: "checkout", url: "https://attacker.example/pay" });
      }),
    );
    const bridge = (await import("./runtime.web")).getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect(
      (await bridge.billing!({ action: "checkout", interval: "month", tier: "premium" })).code,
    ).toBe("BILLING_UNAVAILABLE");
    expect(assigned).toEqual([]);
  });

  it("embedded Studio opens verified billing externally and reports a failed editor open", async () => {
    const { assigned } = installWindow();
    const openBilling = vi.fn(async (_url: string) => {});
    const { installWebAccountOAuthPort } = await import("./oauth-port");
    const retire = installWebAccountOAuthPort({
      startProvider: async () => fixtureCode,
      openBilling,
      cancel: () => {},
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        if (url.endsWith("/rpc/lyre_billing_account_host"))
          return Response.json("11111111-1111-4111-8111-111111111111");
        return Response.json({
          kind: "checkout",
          url: "https://checkout.stripe.com/c/pay/fixture",
        });
      }),
    );
    try {
      const bridge = (await import("./runtime.web")).getAccountBridge();
      await bridge.signInWithPassword!({
        email: "user@example.test",
        password: "fixture-password",
      });
      expect(
        (await bridge.billing!({ action: "checkout", interval: "month", tier: "premium" })).code,
      ).toBeNull();
      expect(openBilling).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/fixture");
      expect(assigned).toEqual([]);
      openBilling.mockRejectedValueOnce(new Error("ACCOUNT_PROVIDER_UNAVAILABLE"));
      expect(
        (await bridge.billing!({ action: "checkout", interval: "month", tier: "premium" })).code,
      ).toBe("BILLING_UNAVAILABLE");
      expect(assigned).toEqual([]);
    } finally {
      retire();
    }
  });

  it("names a signed-in account without a billing host and never starts checkout", async () => {
    installWindow();
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("/auth/v1/token"))
        return Response.json({
          access_token: "web-access",
          refresh_token: "web-refresh",
          expires_in: 3600,
          user: { id: fixtureUser },
        });
      if (url.endsWith("/rpc/lyre_billing_account_host")) return Response.json(null);
      throw new Error("billing should not be called");
    });
    vi.stubGlobal("fetch", fetcher);
    const bridge = (await import("./runtime.web")).getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect(
      (await bridge.billing!({ action: "checkout", interval: "month", tier: "premium" })).code,
    ).toBe("BILLING_HOST_REQUIRED");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("prepares and saves a browser account deletion request", async () => {
    const { local } = installWindow();
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, options?: RequestInit) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        sent.push(url);
        expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer web-access");
        const input = JSON.parse(options?.body as string);
        if (input.action === "prepare")
          return Response.json({
            phase: "review",
            hostCount: 1,
            stripeSubscriptions: 0,
            externalStores: [],
            billingWaitUntil: null,
            policy: {
              version: "fixture",
              stripeDisposition: "cancel-renewal",
              replayDenial: "permanent-source-digest",
              billingDays: 0,
              replayDays: 0,
              receiptDays: 1,
              backupNotice: "Fixture policy.",
            },
          });
        expect(input).toMatchObject({
          action: "request",
          confirm: true,
          policyVersion: "fixture",
          receipt: expect.stringMatching(/^[a-f0-9]{64}$/),
        });
        return Response.json({ phase: "requested" });
      }),
    );
    const bridge = (await import("./runtime.web")).getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect((await bridge.deletion!({ action: "prepare" })).phase).toBe("review");
    expect(
      (await bridge.deletion!({ action: "request", confirm: true, policyVersion: "fixture" }))
        .phase,
    ).toBe("requested");
    expect(sent).toEqual(
      Array(2).fill("https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-account-deletion"),
    );
    expect(local.getItem("lyre.account.abcdefghijklmnopqrst.supabase.co.deletions")).toContain(
      fixtureUser,
    );
  });
  it("reads the signed-in account directory without exposing lease IDs", async () => {
    installWindow();
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.includes("/auth/v1/token"))
        return Response.json({
          access_token: "web-access",
          refresh_token: "web-refresh",
          expires_in: 3600,
          user: { id: fixtureUser },
        });
      if (url.endsWith("/rpc/lyre_host_directory_list")) {
        expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer web-access");
        return Response.json({
          entries: [
            {
              leaseId: "a".repeat(64),
              offer: directoryOffer,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
          ],
        });
      }
      throw new Error("unexpected request");
    });
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.web");
    await runtime.getAccountBridge().signInWithPassword!({
      email: "user@example.test",
      password: "fixture-password",
    });
    const sessionEvents = await import("./session-events");
    const retired = vi.fn();
    const unsubscribe = sessionEvents.subscribeAccountSession(retired);
    const generation = runtime.getAccountSessionGeneration();
    const status = await runtime.getAccountBridge().directory!({ action: "refresh" });
    expect(retired).not.toHaveBeenCalled();
    expect(runtime.getAccountSessionGeneration()).toBe(generation);
    expect(runtime.isAccountSessionCurrent(fixtureUser, generation)).toBe(true);
    unsubscribe();
    expect(status).toMatchObject({ phase: "available", userId: fixtureUser });
    expect(status.entries).toHaveLength(1);
    expect(status.entries[0]).not.toHaveProperty("leaseId");
    expect(HostDirectoryStatusSchema.safeParse(status).success).toBe(true);
    expect(new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers).get("Authorization")).toBe(
      "Bearer web-access",
    );
    expect(fetcher.mock.calls.at(-1)?.[1]?.credentials).toBe("omit");
  });
  it("keeps unconfigured, signed-out, and failed directory reads distinct", async () => {
    installWindow();
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "signed-out",
      code: "ACCOUNT_AUTH_REQUIRED",
      entries: [],
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        throw new Error("private service detail");
      }),
    );
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "unavailable",
      code: "ACCOUNT_ACCESS_UNAVAILABLE",
      userId: fixtureUser,
      entries: [],
    });
    await bridge.request({ action: "signOut" });
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "signed-out",
      entries: [],
    });
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "");
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "unconfigured",
      code: "ACCOUNT_ACCESS_SETUP_REQUIRED",
    });
  });

  it("sees a newly published computer on the next picker refresh while coalescing immediate reads", async () => {
    installWindow();
    let monotonic = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => monotonic);
    let directoryReads = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        directoryReads++;
        return Response.json({
          entries:
            directoryReads === 1
              ? []
              : [
                  {
                    leaseId: "a".repeat(64),
                    offer: directoryOffer,
                    expiresAt: new Date(Date.now() + 60000).toISOString(),
                  },
                ],
        });
      }),
    );
    const { getAccountBridge } = await import("./runtime.web");
    const bridge = getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect((await bridge.directory!({ action: "refresh" })).entries).toEqual([]);
    await bridge.directory!({ action: "refresh" });
    expect(directoryReads).toBe(1);
    monotonic += 2000;
    expect((await bridge.directory!({ action: "refresh" })).entries).toHaveLength(1);
    expect(directoryReads).toBe(2);
  });
  it("refreshes an expired bearer before directory access", async () => {
    installWindow();
    let authCount = 0;
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.includes("/auth/v1/token")) {
        authCount++;
        return Response.json({
          access_token: authCount === 1 ? "expired" : "renewed",
          refresh_token: "web-refresh",
          expires_at: Math.floor(Date.now() / 1000) + (authCount === 1 ? -1 : 3600),
          user: { id: fixtureUser },
        });
      }
      expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer renewed");
      return Response.json({ entries: [] });
    });
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect((await bridge.directory!({ action: "refresh" })).phase).toBe("available");
    expect(authCount).toBe(2);
  });
  it("reports a refresh outage as unavailable for the still signed-in account", async () => {
    installWindow();
    let authCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/v1/token")) {
          authCount++;
          if (authCount > 1) throw new Error("private Auth outage");
          return Response.json({
            access_token: "expired",
            refresh_token: "web-refresh",
            expires_at: Math.floor(Date.now() / 1000) - 1,
            user: { id: fixtureUser },
          });
        }
        throw new Error("directory must not receive an expired bearer");
      }),
    );
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "unavailable",
      userId: fixtureUser,
      code: "ACCOUNT_ACCESS_UNAVAILABLE",
      entries: [],
    });
    expect((await bridge.request({ action: "status" })).phase).toBe("connected");
  });
  it("expires cached leases and retries using monotonic time after a clock rollback", async () => {
    installWindow();
    const originalWall = Date.now();
    let wall = originalWall;
    let monotonic = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => wall);
    vi.spyOn(performance, "now").mockImplementation(() => monotonic);
    let directoryReads = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/v1/token"))
          return Response.json({
            access_token: "web-access",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: fixtureUser },
          });
        directoryReads++;
        return Response.json({
          entries:
            directoryReads === 1
              ? [
                  {
                    leaseId: "a".repeat(64),
                    offer: directoryOffer,
                    expiresAt: new Date(originalWall + 500).toISOString(),
                  },
                ]
              : [],
        });
      }),
    );
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    expect((await bridge.directory!({ action: "refresh" })).entries).toHaveLength(1);
    wall -= 3_600_000;
    monotonic += 750;
    expect((await bridge.directory!({ action: "status" })).entries).toEqual([]);
    expect(directoryReads).toBe(1);
    monotonic += 4_000;
    expect((await bridge.directory!({ action: "refresh" })).entries).toEqual([]);
    expect(directoryReads).toBe(2);
  });
  it("drops a directory response that completes after sign-out", async () => {
    installWindow();
    let resolveDirectory!: (response: Response) => void;
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("/auth/v1/token"))
        return Response.json({
          access_token: "web-access",
          refresh_token: "web-refresh",
          expires_in: 3600,
          user: { id: fixtureUser },
        });
      if (url.endsWith("/rpc/lyre_host_directory_list"))
        return new Promise<Response>((resolve) => {
          resolveDirectory = resolve;
        });
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
    const pending = bridge.directory!({ action: "refresh" });
    await vi.waitFor(() => expect(resolveDirectory).toBeTypeOf("function"));
    await bridge.request({ action: "signOut" });
    resolveDirectory(
      Response.json({
        entries: [
          {
            leaseId: "a".repeat(64),
            offer: directoryOffer,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          },
        ],
      }),
    );
    expect(await pending).toMatchObject({ phase: "signed-out", entries: [] });
    expect((await bridge.directory!({ action: "status" })).entries).toEqual([]);
  });
  it("does not let a retired account read extend another account's retry delay", async () => {
    installWindow();
    const otherUser = "66666666-6666-4666-8666-666666666666";
    let monotonic = 1_000;
    vi.spyOn(performance, "now").mockImplementation(() => monotonic);
    let signIns = 0;
    let rejectFirstDirectory!: (error: Error) => void;
    let otherDirectoryReads = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, options?: RequestInit) => {
        if (url.includes("/auth/v1/token")) {
          signIns++;
          return Response.json({
            access_token: signIns === 1 ? "token-a" : "token-b",
            refresh_token: "web-refresh",
            expires_in: 3600,
            user: { id: signIns === 1 ? fixtureUser : otherUser },
          });
        }
        if (url.endsWith("/rpc/lyre_host_directory_list")) {
          if (new Headers(options?.headers).get("Authorization") === "Bearer token-a")
            return new Promise<Response>((_resolve, reject) => {
              rejectFirstDirectory = reject;
            });
          otherDirectoryReads++;
          if (otherDirectoryReads === 1) throw new Error("temporary outage");
          return Response.json({ entries: [] });
        }
        return Response.json({});
      }),
    );
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "first@example.test", password: "fixture-password" });
    const first = bridge.directory!({ action: "refresh" });
    await vi.waitFor(() => expect(rejectFirstDirectory).toBeTypeOf("function"));
    await bridge.signInWithPassword!({
      email: "second@example.test",
      password: "fixture-password",
    });
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "unavailable",
      userId: otherUser,
    });
    rejectFirstDirectory(new Error("retired read"));
    expect(await first).toMatchObject({ phase: "signed-out", entries: [] });
    monotonic += 5_001;
    expect(await bridge.directory!({ action: "refresh" })).toMatchObject({
      phase: "available",
      userId: otherUser,
    });
    expect(otherDirectoryReads).toBe(2);
  });
  it("reports unconfigured without public credentials", async () => {
    installWindow();
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const runtime = await import("./runtime.web");
    expect(runtime.accountServiceConfiguration()).toBeNull();
    expect((await runtime.getAccountBridge().request({ action: "status" })).phase).toBe(
      "unconfigured",
    );
  });
  it("completes email-code sign-in and persists only the refresh token", async () => {
    const { local } = installWindow();
    const fetcher = vi.fn(async (url: string) =>
      Response.json(
        url.endsWith("/otp")
          ? {}
          : {
              access_token: "web-access",
              refresh_token: "web-refresh",
              expires_in: 3600,
              user: { id: fixtureUser, email: "user@example.test" },
            },
      ),
    );
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.web");
    const bridge = runtime.getAccountBridge();
    await bridge.request({ action: "startEmail", value: "user@example.test" });
    const result = await bridge.request({ action: "verifyEmail", value: "123456" });
    expect(result).toMatchObject({ phase: "connected", provider: "email" });
    expect([...localValues(local)].some((value) => value === "web-refresh")).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/web-access|web-refresh/);
    expect(await runtime.getAccountAccessToken()).toBe("web-access");
  });
  it("redirects provider sign-in to Supabase with the current origin as callback", async () => {
    const { assigned, session, fake } = installWindow();
    vi.stubGlobal("fetch", vi.fn());
    const runtime = await import("./runtime.web");
    const pending = runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(assigned).toHaveLength(1));
    const authorize = new URL(assigned[0]!);
    expect(`${authorize.origin}${authorize.pathname}`).toBe(
      "https://abcdefghijklmnopqrst.supabase.co/auth/v1/authorize",
    );
    expect(authorize.searchParams.get("provider")).toBe("github");
    const redirect = new URL(authorize.searchParams.get("redirect_to")!);
    expect(redirect.origin).toBe("https://app.example.test");
    expect(redirect.pathname).toBe(fake.location.pathname);
    expect(redirect.searchParams.get("state")).toBe(fixtureState);
    const stored = JSON.parse(session.getItem("lyre.account.oauth")!);
    expect(stored).toMatchObject({ state: fixtureState, provider: "github" });
    expect(typeof stored.verifier).toBe("string");
    // The redirect leaves the page; the request never resolves in this context.
    await expect(Promise.race([pending, Promise.resolve("redirected")])).resolves.toBe(
      "redirected",
    );
  });
  it("exchanges the provider callback on return and cleans the URL", async () => {
    const { replaced, local, session } = installWindow(
      `?code=${fixtureCode}&state=${fixtureState}`,
    );
    session.setItem(
      "lyre.account.oauth",
      JSON.stringify({ state: fixtureState, verifier: fixtureState, provider: "google" }),
    );
    const fetcher = vi.fn(async () =>
      Response.json({
        access_token: "web-access",
        refresh_token: "web-refresh",
        expires_in: 3600,
        user: { id: fixtureUser, email: "user@example.test" },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.web");
    const result = await runtime.getAccountBridge().request({ action: "status" });
    expect(result).toMatchObject({ phase: "connected", provider: "google" });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=pkce");
    expect(JSON.parse(options.body as string)).toEqual({
      auth_code: fixtureCode,
      code_verifier: fixtureState,
    });
    expect([...localValues(local)]).toContain("web-refresh");
    expect(session.getItem("lyre.account.oauth")).toBeNull();
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).not.toMatch(/code=|state=/);
  });
  it("drops a callback with mismatched state without contacting Auth", async () => {
    const { replaced } = installWindow(`?code=${fixtureCode}&state=foreign`);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.web");
    expect((await runtime.getAccountBridge().request({ action: "status" })).phase).toBe(
      "signed-out",
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(replaced).toHaveLength(1);
  });
});

function localValues(storage: Storage): string[] {
  const values: string[] = [];
  for (let index = 0; index < storage.length; index++)
    values.push(storage.getItem(storage.key(index)!)!);
  return values;
}

const linkedSession = (providers: string[]) => () =>
  Response.json({
    access_token: "web-access",
    refresh_token: "web-refresh",
    expires_in: 3600,
    user: { id: fixtureUser, app_metadata: { provider: providers[0], providers } },
  });

describe("web sign-in method", () => {
  it("survives a reload for an account with several linked methods", async () => {
    installWindow();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => linkedSession(["email", "google"])()),
    );
    const first = (await import("./runtime.web")).getAccountBridge();
    await first.signInWithPassword!({ email: "user@example.test", password: "fixture" });
    vi.resetModules();
    const reloaded = (await import("./runtime.web")).getAccountBridge();
    expect(await reloaded.request({ action: "status" })).toMatchObject({
      phase: "connected",
      provider: "email",
    });
  });

  it("restores the only linked method of a session saved without one", async () => {
    const page = installWindow();
    page.local.setItem("lyre.account.abcdefghijklmnopqrst.supabase.co.refresh", "saved-refresh");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => linkedSession(["github"])()),
    );
    const bridge = (await import("./runtime.web")).getAccountBridge();
    expect(await bridge.request({ action: "status" })).toMatchObject({ provider: "github" });
  });
});
