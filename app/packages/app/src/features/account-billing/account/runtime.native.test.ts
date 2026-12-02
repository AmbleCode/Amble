import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { HostDirectoryStatusSchema } from "@getpaseo/protocol/host-directory";
import { NATIVE_OAUTH_REDIRECT_BASE } from "./oauth-redirect";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const storage = vi.hoisted(() => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
}));
vi.mock("expo-secure-store", () => storage);
const preferences = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => preferences.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      preferences.set(key, value);
    },
    removeItem: async (key: string) => {
      preferences.delete(key);
    },
  },
}));
const files = vi.hoisted(() => ({ writeAsStringAsync: vi.fn() }));
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: null,
  EncodingType: { UTF8: "utf8" },
  writeAsStringAsync: files.writeAsStringAsync,
}));
vi.mock("expo-crypto", () => ({
  getRandomBytes: () => new Uint8Array(32).fill(19),
  getRandomBytesAsync: async (length: number) => new Uint8Array(length).fill(19),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: async (_algorithm: string, text: string) =>
    createHash("sha256").update(text).digest("hex"),
  randomUUID: () => "fixture-state",
}));
vi.mock("expo/fetch", () => ({ fetch: (...args: Parameters<typeof fetch>) => fetch(...args) }));
vi.mock("@/features/host-presence/host-wake/runtime/index", () => ({
  clearHostWakeGrants: vi.fn(),
  rearmHostWakeSync: vi.fn(),
}));
const linking = vi.hoisted(() => ({
  openURL: vi.fn(async (_url: string) => {}),
  listeners: new Set<(event: { url: string }) => void>(),
  initialURL: null as string | null,
}));
vi.mock("expo-linking", () => ({
  openURL: linking.openURL,
  getInitialURL: async () => linking.initialURL,
  addEventListener: (_event: string, handler: (event: { url: string }) => void) => {
    linking.listeners.add(handler);
    return {
      remove: () => {
        linking.listeners.delete(handler);
      },
    };
  },
}));

const webBrowser = vi.hoisted(() => ({
  openAuthSessionAsync: vi.fn(
    async (_url: string, _redirectUrl: string): Promise<{ type: string; url?: string }> => ({
      type: "opened",
    }),
  ),
}));
vi.mock("expo-web-browser", () => ({
  openAuthSessionAsync: webBrowser.openAuthSessionAsync,
}));

const apple = vi.hoisted(() => ({ requestAppleIdentity: vi.fn(), supportsAppleSignIn: true }));

it("logout retires account pairings as well as the native refresh credential", async () => {
  const lifecycle = await import("./pairing-lifecycle");
  const cleanup = vi.fn(async () => {});
  lifecycle.registerAccountPairingCleanup(cleanup);
  const runtime = await import("./runtime.native");
  await runtime.getAccountBridge().request({ action: "signOut" });
  expect(cleanup).toHaveBeenCalledOnce();
  expect(storage.deleteItemAsync).toHaveBeenCalled();
});
vi.mock("./apple-sign-in", () => apple);
const google = vi.hoisted(() => ({ requestGoogleIdentity: vi.fn() }));
vi.mock("./google-sign-in", () => google);
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  preferences.clear();
  // Keep the provider sheet open by default; individual tests settle it.
  webBrowser.openAuthSessionAsync.mockImplementation(async () => ({ type: "opened" }));
  google.requestGoogleIdentity.mockResolvedValue("unavailable");
  linking.listeners.clear();
  linking.initialURL = null;
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co");
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
});
const response = () => ({
  access_token: "access",
  refresh_token: "refresh",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "user@example.test",
    app_metadata: { provider: "apple", providers: ["apple"] },
  },
});
const accountResponse = (userId: string, refreshToken: string, expiresIn = 3600) => ({
  ...response(),
  access_token: `access-${userId}`,
  refresh_token: refreshToken,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { ...response().user, id: userId },
});

it("native startup restore announces initial discovery once without retiring its stored draft scope", async () => {
  storage.getItemAsync.mockResolvedValue("saved-refresh");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(response())),
  );
  const events = await import("./session-events");
  const observed = vi.fn();
  const stop = events.subscribeAccountSession(observed);
  const runtime = await import("./runtime.native");
  try {
    expect((await runtime.getAccountBridge().request({ action: "status" })).userId).toBe(
      response().user.id,
    );
    expect(observed).toHaveBeenCalledExactlyOnceWith("initial-discovery");
    await runtime.getAccountBridge().request({ action: "status" });
    expect(observed).toHaveBeenCalledOnce();
  } finally {
    stop();
  }
});

it("native cold-start signout and later sign-in cannot be misclassified as initial discovery", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(response())),
  );
  const runtime = await import("./runtime.native");
  const events = await import("./session-events");
  const observed = vi.fn();
  const stop = events.subscribeAccountSession(observed);
  try {
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signOut" });
    expect(observed).toHaveBeenCalledExactlyOnceWith("retirement");
    await pending;
    observed.mockClear();
    await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
    expect(observed.mock.calls).toEqual([["retirement"], ["retirement"]]);
  } finally {
    stop();
  }
});

it("publishes sign-out retirement synchronously before blocked storage/remote cleanup", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(response())),
  );
  const runtime = await import("./runtime.native");
  const events = await import("./session-events");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  const generation = runtime.getAccountSessionGeneration();
  let finish!: () => void;
  storage.deleteItemAsync.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const observed = vi.fn(() =>
    expect(runtime.isAccountSessionCurrent(response().user.id, generation)).toBe(false),
  );
  const stop = events.subscribeAccountSession(observed);
  try {
    const pending = bridge.request({ action: "signOut" });
    expect(observed).toHaveBeenCalledExactlyOnceWith("retirement");
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    finish();
    expect((await pending).phase).toBe("signed-out");
  } finally {
    stop();
  }
});

it("a throwing retirement subscriber cannot prevent native sign-out cleanup", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(response())),
  );
  const runtime = await import("./runtime.native");
  const events = await import("./session-events");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  const stop = events.subscribeAccountSession(() => {
    throw new Error("retired subscriber");
  });
  try {
    expect((await bridge.request({ action: "signOut" })).phase).toBe("signed-out");
    expect(storage.deleteItemAsync).toHaveBeenCalled();
    expect(await runtime.getAccountAccessToken()).toBeNull();
  } finally {
    stop();
  }
});

it("notifies subscribers after a replacement identity commits but not on same-account renewal", async () => {
  const a = response().user.id;
  const b = "22222222-2222-4222-8222-222222222222";
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(accountResponse(a, "refresh-a", 1)))
      .mockResolvedValueOnce(Response.json(accountResponse(a, "refresh-a2")))
      .mockResolvedValueOnce(Response.json(accountResponse(b, "refresh-b"))),
  );
  const runtime = await import("./runtime.native");
  const events = await import("./session-events");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  const notify = vi.fn();
  const stop = events.subscribeAccountSession(notify);
  try {
    await runtime.getAccountAccessToken();
    expect(notify).not.toHaveBeenCalled();
    expect(
      (await bridge.signInWithPassword!({ email: "b@example.test", password: "fixture" })).userId,
    ).toBe(b);
    // Attempt fencing retires the previous generation, then committed identity
    // publication lets observers read the new account scope.
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls).toEqual([["retirement"], ["retirement"]]);
  } finally {
    stop();
  }
});

it.each([400, 401])(
  "a revoked/expired refresh response (%s) retires account scope before deletion",
  async (statusCode) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(accountResponse(response().user.id, "refresh-a", -1)))
        .mockResolvedValueOnce(
          Response.json({ error_code: "invalid_grant" }, { status: statusCode }),
        ),
    );
    const runtime = await import("./runtime.native");
    const events = await import("./session-events");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
    let finish!: () => void;
    storage.deleteItemAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const retired = vi.fn();
    const stop = events.subscribeAccountSession(retired);
    try {
      const pending = runtime.getAccountAccessToken();
      await vi.waitFor(() => expect(retired).toHaveBeenCalledOnce());
      expect(retired).toHaveBeenCalledExactlyOnceWith("retirement");
      finish();
      expect(await pending).toBeNull();
      expect((await bridge.request({ action: "status" })).phase).toBe("signed-out");
    } finally {
      stop();
    }
  },
);

it.each([true, false])("native account reads its server bot-check flag (%s)", async (required) => {
  const fetcher = vi.fn(async (url: string, input?: RequestInit) => {
    if (url.includes("/auth/v1/token")) return Response.json(response());
    expect(url).toBe(
      "https://abcdefghijklmnopqrst.supabase.co/rest/v1/rpc/lyre_voice_verification_status",
    );
    expect(input?.body).toBe("{}");
    expect(new Headers(input?.headers).get("Authorization")).toBe("Bearer access");
    return Response.json({ required, verifiedUntil: null });
  });
  vi.stubGlobal("fetch", fetcher);
  const bridge = (await import("./runtime.native")).getAccountBridge();
  await expect(bridge.verificationRequired!()).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fetcher).not.toHaveBeenCalled();
  await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
  expect(await bridge.verificationRequired!()).toBe(required);
});

it.each(["account switch", "revoked session"])("revokes saved wake setup on %s", async (change) => {
  storage.deleteItemAsync.mockResolvedValue(undefined);
  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(accountResponse(userA, "refresh-a", change === "revoked session" ? -1 : 3600)),
    )
    .mockResolvedValueOnce(
      change === "account switch"
        ? Response.json(accountResponse(userB, "refresh-b"))
        : Response.json({ error_code: "invalid_grant" }, { status: 401 }),
    );
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.native");
  const lifecycle = await import("@/features/host-presence/host-wake/runtime/index");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  vi.mocked(lifecycle.clearHostWakeGrants).mockClear();
  if (change === "account switch")
    await bridge.signInWithPassword!({ email: "b@example.test", password: "fixture" });
  else await runtime.getAccountAccessToken();
  expect(lifecycle.clearHostWakeGrants).toHaveBeenCalledOnce();
});
describe("native Google sign-in", () => {
  it("exchanges the nonce-bound Google identity with Supabase and stores only its refresh token", async () => {
    google.requestGoogleIdentity.mockResolvedValue({
      idToken: "private-google-token",
      nonce: "raw-nonce",
    });
    const fetcher = vi.fn(async () => Response.json(response()));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const result = await runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "google" });
    expect(result).toMatchObject({ phase: "connected", provider: "google" });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=id_token");
    expect(JSON.parse(options.body as string)).toEqual({
      provider: "google",
      id_token: "private-google-token",
      nonce: "raw-nonce",
    });
    expect(webBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
    expect(storage.setItemAsync).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      "refresh",
      expect.any(Object),
    );
    expect(JSON.stringify(result)).not.toMatch(
      /private-google-token|raw-nonce|access_token|refresh_token/,
    );
    expect(await runtime.getAccountAccessToken()).toBe("access");
  });

  it("denies backend token/nonce rejection without storage or browser fallback", async () => {
    google.requestGoogleIdentity.mockResolvedValue({
      idToken: "invalid-token",
      nonce: "wrong-nonce",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ msg: "private-token-detail" }, { status: 400 })),
    );
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().request({ action: "signInWithProvider", value: "google" }),
    ).rejects.toThrow("ACCOUNT_REQUEST_FAILED");
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    expect(webBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
    expect(await runtime.getAccountAccessToken()).toBeNull();
  });

  it("returns a dismissed native sheet to signed out without starting browser sign-in", async () => {
    google.requestGoogleIdentity.mockResolvedValue(null);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    expect(
      await runtime.getAccountBridge().request({ action: "signInWithProvider", value: "google" }),
    ).toMatchObject({ phase: "signed-out" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(webBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it.each(["signOut", "cancelSignIn"] as const)(
    "ignores a native credential returned after %s",
    async (action) => {
      let resolve!: (identity: { idToken: string; nonce: string }) => void;
      google.requestGoogleIdentity.mockImplementation(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      );
      const fetcher = vi.fn();
      vi.stubGlobal("fetch", fetcher);
      const runtime = await import("./runtime.native");
      const bridge = runtime.getAccountBridge();
      const pending = bridge.request({ action: "signInWithProvider", value: "google" });
      expect((await bridge.request({ action: "status" })).phase).toBe("signing-in");
      await bridge.request({ action });
      expect(google.requestGoogleIdentity.mock.calls[0]![0]()).toBe(false);
      resolve({ idToken: "retired-token", nonce: "retired-nonce" });
      expect((await pending).phase).toBe("signed-out");
      expect(fetcher).not.toHaveBeenCalled();
      expect(storage.setItemAsync).not.toHaveBeenCalled();
    },
  );

  it("aborts an in-flight Google exchange and rejects its late account response after signout", async () => {
    google.requestGoogleIdentity.mockResolvedValue({
      idToken: "private-token",
      nonce: "raw-nonce",
    });
    let resolve!: (response: Response) => void;
    const fetcher = vi.fn(
      (_url: string, _options: RequestInit) =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "google" });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const signal = fetcher.mock.calls[0]![1].signal;
    await bridge.request({ action: "signOut" });
    expect(signal?.aborted).toBe(true);
    resolve(Response.json(response()));
    expect((await pending).phase).toBe("signed-out");
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });

  it("blocks duplicate Google requests and preserves a newer password sign-in", async () => {
    let resolve!: (identity: { idToken: string; nonce: string }) => void;
    google.requestGoogleIdentity.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(response())),
    );
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "google" });
    await expect(bridge.request({ action: "signInWithProvider", value: "google" })).rejects.toThrow(
      "ACCOUNT_REQUEST_INVALID",
    );
    await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture" });
    resolve({ idToken: "retired-token", nonce: "retired-nonce" });
    expect(await pending).toMatchObject({ phase: "connected", provider: "email" });
    expect(storage.setItemAsync).toHaveBeenCalledOnce();
  });

  it("reports browser fallback failure instead of swallowing its newer generation", async () => {
    webBrowser.openAuthSessionAsync.mockRejectedValue(new Error("private-open-error"));
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().request({ action: "signInWithProvider", value: "google" }),
    ).rejects.toThrow("ACCOUNT_OAUTH_OPEN_FAILED");
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
});

describe("native password sign-in", () => {
  it("authenticates with the configured backend and stores only the refresh token", async () => {
    const fetcher = vi.fn(async () => Response.json(response()));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const result = await runtime.getAccountBridge().signInWithPassword!({
      email: " user@example.test ",
      password: " fixture-password-with-spaces ",
    });
    expect(result).toMatchObject({ phase: "connected", provider: "email" });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=password");
    expect(JSON.parse(options.body as string)).toEqual({
      email: "user@example.test",
      password: " fixture-password-with-spaces ",
    });
    expect(new Headers(options.headers).get("apikey")).toBe("sb_publishable_fixture");
    expect(new Headers(options.headers).has("Authorization")).toBe(false);
    expect(storage.setItemAsync).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      "refresh",
      expect.any(Object),
    );
    expect(JSON.stringify(result)).not.toMatch(/fixture-password|access_token|refresh_token/);
    expect(await runtime.getAccountAccessToken()).toBe("access");
  });

  it.each([
    { email: "bad-email", password: "fixture", code: "ACCOUNT_EMAIL_INVALID" },
    {
      email: `${"a".repeat(320)}@example.test`,
      password: "fixture",
      code: "ACCOUNT_EMAIL_INVALID",
    },
    { email: "user@example.test", password: "", code: "ACCOUNT_PASSWORD_INVALID" },
    { email: "user@example.test", password: "a".repeat(1025), code: "ACCOUNT_PASSWORD_INVALID" },
  ])(
    "denies malformed or unbounded credentials before network access ($code)",
    async ({ email, password, code }) => {
      const fetcher = vi.fn();
      vi.stubGlobal("fetch", fetcher);
      const runtime = await import("./runtime.native");
      await expect(
        runtime.getAccountBridge().signInWithPassword!({ email, password }),
      ).rejects.toThrow(code);
      expect(fetcher).not.toHaveBeenCalled();
      expect(storage.setItemAsync).not.toHaveBeenCalled();
    },
  );

  it("rejects a wrong password without accepting a session or exposing the response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error_code: "invalid_credentials", msg: "private backend detail" },
          { status: 400 },
        ),
      ),
    );
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().signInWithPassword!({
        email: "user@example.test",
        password: "wrong",
      }),
    ).rejects.toThrow("ACCOUNT_PASSWORD_INCORRECT");
    expect(await runtime.getAccountAccessToken()).toBeNull();
    expect((await runtime.getAccountBridge().request({ action: "status" })).phase).toBe(
      "signed-out",
    );
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "unconfirmed email",
      status: 400,
      body: { error_code: "email_not_confirmed" },
      code: "ACCOUNT_EMAIL_UNCONFIRMED",
    },
    {
      label: "rate limit",
      status: 429,
      body: { error_code: "over_request_rate_limit" },
      code: "ACCOUNT_RATE_LIMITED",
    },
    {
      label: "rate limit without a body code",
      status: 429,
      body: {},
      code: "ACCOUNT_RATE_LIMITED",
    },
    {
      label: "no password set",
      status: 400,
      body: { error_code: "no_password" },
      code: "ACCOUNT_PASSWORD_NOT_SET",
    },
    {
      label: "unknown account",
      status: 400,
      body: { error_code: "user_not_found" },
      code: "ACCOUNT_PASSWORD_INCORRECT",
    },
  ])("maps $label to a distinct bounded code", async ({ status, body, code }) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ ...body, msg: "private backend detail" }, { status })),
    );
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().signInWithPassword!({
        email: "user@example.test",
        password: "fixture-password",
      }),
    ).rejects.toThrow(code);
    expect(await runtime.getAccountAccessToken()).toBeNull();
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });

  it("reports a transport failure as a network error, never as an object", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Network request failed");
      }),
    );
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().signInWithPassword!({
        email: "user@example.test",
        password: "fixture-password",
      }),
    ).rejects.toThrow("ACCOUNT_NETWORK_UNAVAILABLE");
  });

  it("collapses a non-Error rejection to a bounded code without object text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw { message: { nested: "object" } };
      }),
    );
    const runtime = await import("./runtime.native");
    const failure = await runtime.getAccountBridge().signInWithPassword!({
      email: "user@example.test",
      password: "fixture-password",
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe("ACCOUNT_NETWORK_UNAVAILABLE");
    expect(String(failure)).not.toContain("[object Object]");
  });

  it("aborts a cancelled attempt and rejects overlapping password requests", async () => {
    const fetcher = vi.fn(stalledRequest);
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const input = { email: "user@example.test", password: "fixture-password" };
    const pending = bridge.signInWithPassword!(input);
    await expect(bridge.signInWithPassword!(input)).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
    expect(await runtime.getAccountAccessToken()).toBeNull();
    await bridge.request({ action: "cancelSignIn" });
    expect((await pending).phase).toBe("signed-out");
    expect(fetcher.mock.calls[0][1].signal!.aborted).toBe(true);
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });

  it("discards a successful response that arrives after sign-out", async () => {
    let complete!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            complete = resolve;
          }),
      ),
    );
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.signInWithPassword!({
      email: "user@example.test",
      password: "fixture-password",
    });
    await bridge.request({ action: "signOut" });
    complete(Response.json(response()));
    expect((await pending).phase).toBe("signed-out");
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    expect(await runtime.getAccountAccessToken()).toBeNull();
  });

  it("fails closed if secure token storage is unavailable", async () => {
    storage.setItemAsync.mockRejectedValue(new Error("storage unavailable"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(response())),
    );
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().signInWithPassword!({
        email: "user@example.test",
        password: "fixture-password",
      }),
    ).rejects.toThrow("storage unavailable");
    expect(await runtime.getAccountAccessToken()).toBeNull();
  });
});

it("maps directory lease entries to the strict account-status contract, as desktop does", async () => {
  const offer = {
    serverId: "srv_host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  };
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes("/auth/v1/token")) return Response.json(response());
    if (url.includes("/rest/v1/rpc/lyre_host_directory_list"))
      return Response.json({
        entries: [
          {
            leaseId: "a".repeat(64),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            offer,
          },
        ],
      });
    throw new Error("unexpected request " + url);
  });
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.native");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
  const status = await bridge.directory!({ action: "refresh" });
  expect(status.phase).toBe("available");
  expect(status.entries).toHaveLength(1);
  expect(status.entries[0]).not.toHaveProperty("leaseId");
  expect(status.entries[0]!.offer.serverId).toBe("srv_host");
  // This strict parse is what discovery.tsx performs; a lease id would fail it.
  expect(HostDirectoryStatusSchema.safeParse(status).success).toBe(true);
});

it("attributes directory hosts to an account restored from SecureStore", async () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  storage.getItemAsync.mockResolvedValue("refresh-a");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("grant_type=refresh_token"))
        return Response.json(accountResponse(userId, "refresh-a"));
      if (url.includes("/rest/v1/rpc/lyre_host_directory_list")) {
        expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer access-${userId}`);
        return Response.json({
          entries: [
            {
              leaseId: "a".repeat(64),
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
              offer: {
                serverId: "restored-host",
                daemonPublicKeyB64: "A".repeat(43) + "=",
                relayEndpoint: "relay.example.test:443",
                relayUseTls: true,
              },
            },
          ],
        });
      }
      throw new Error("unexpected request");
    }),
  );
  const runtime = await import("./runtime.native");
  const status = await runtime.getAccountBridge().directory!({ action: "refresh" });
  expect(status).toMatchObject({
    phase: "available",
    userId,
    entries: [{ offer: { serverId: "restored-host" } }],
  });
  expect(HostDirectoryStatusSchema.safeParse(status).success).toBe(true);
});

it("does not clear a newer account when an old refresh is rejected, including after restart", async () => {
  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";
  const saved = new Map<string, string>();
  storage.getItemAsync.mockImplementation(async (key: string) => saved.get(key) ?? null);
  storage.setItemAsync.mockImplementation(async (key: string, value: string) => {
    saved.set(key, value);
  });
  storage.deleteItemAsync.mockImplementation(async (key: string) => {
    saved.delete(key);
  });
  let rejectOldRefresh!: (response: Response) => void;
  const oldRefresh = new Promise<Response>((resolve) => {
    rejectOldRefresh = resolve;
  });
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { email?: string; refresh_token?: string };
    if (url.includes("grant_type=password"))
      return Response.json(
        body.email === "a@example.test"
          ? accountResponse(userA, "refresh-a", -1)
          : accountResponse(userB, "refresh-b"),
      );
    if (url.includes("grant_type=refresh_token"))
      return body.refresh_token === "refresh-a"
        ? oldRefresh
        : Response.json(accountResponse(userB, "refresh-b"));
    throw new Error("unexpected request");
  });
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.native");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  const pending = runtime.getAccountAccessToken();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  await bridge.signInWithPassword!({ email: "b@example.test", password: "fixture" });
  rejectOldRefresh(Response.json({ error_code: "invalid_grant" }, { status: 401 }));
  expect(await pending).toBeNull();
  expect((await bridge.request({ action: "status" })).userId).toBe(userB);
  expect([...saved.values()]).toEqual(["refresh-b"]);

  vi.resetModules();
  const restarted = await import("./runtime.native");
  expect(await restarted.getAccountAccessToken()).toBe(`access-${userB}`);
  expect((await restarted.getAccountBridge().request({ action: "status" })).userId).toBe(userB);
});

it("serializes revoked-token cleanup before saving a replacement account", async () => {
  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";
  const saved = new Map<string, string>();
  storage.getItemAsync.mockImplementation(async (key: string) => saved.get(key) ?? null);
  storage.setItemAsync.mockImplementation(async (key: string, value: string) => {
    saved.set(key, value);
  });
  let finishDelete!: () => void;
  const deletePending = new Promise<void>((resolve) => {
    finishDelete = resolve;
  });
  storage.deleteItemAsync.mockImplementation(async (key: string) => {
    await deletePending;
    saved.delete(key);
  });
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { email?: string; refresh_token?: string };
    if (url.includes("grant_type=password"))
      return Response.json(
        body.email === "a@example.test"
          ? accountResponse(userA, "refresh-a", -1)
          : accountResponse(userB, "refresh-b"),
      );
    if (url.includes("grant_type=refresh_token"))
      return Response.json({ error_code: "invalid_grant" }, { status: 401 });
    throw new Error("unexpected request");
  });
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.native");
  const bridge = runtime.getAccountBridge();
  await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
  const stale = runtime.getAccountAccessToken();
  await vi.waitFor(() => expect(storage.deleteItemAsync).toHaveBeenCalledOnce());
  const replacement = bridge.signInWithPassword!({ email: "b@example.test", password: "fixture" });
  finishDelete();
  await Promise.all([stale, replacement]);
  expect((await bridge.request({ action: "status" })).userId).toBe(userB);
  expect([...saved.values()]).toEqual(["refresh-b"]);
});

it.each(["sign-out", "account switch"] as const)(
  "discards an old directory response after %s",
  async (change) => {
    const userA = "11111111-1111-4111-8111-111111111111";
    const userB = "22222222-2222-4222-8222-222222222222";
    let resolveDirectory!: (response: Response) => void;
    const oldDirectory = new Promise<Response>((resolve) => {
      resolveDirectory = resolve;
    });
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("grant_type=password")) {
        const body = JSON.parse(String(init?.body)) as { email: string };
        return Response.json(
          body.email === "a@example.test"
            ? accountResponse(userA, "refresh-a")
            : accountResponse(userB, "refresh-b"),
        );
      }
      if (url.includes("/rest/v1/rpc/lyre_host_directory_list")) return oldDirectory;
      if (url.includes("/auth/v1/logout")) return new Response(null, { status: 204 });
      throw new Error("unexpected request");
    });
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await bridge.signInWithPassword!({ email: "a@example.test", password: "fixture" });
    const pending = bridge.directory!({ action: "refresh" });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    if (change === "sign-out") await bridge.request({ action: "signOut" });
    else await bridge.signInWithPassword!({ email: "b@example.test", password: "fixture" });
    resolveDirectory(
      Response.json({
        entries: [
          {
            leaseId: "a".repeat(64),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            offer: {
              serverId: "old-host",
              daemonPublicKeyB64: "A".repeat(43) + "=",
              relayEndpoint: "relay.example.test:443",
              relayUseTls: true,
            },
          },
        ],
      }),
    );
    const status = await pending;
    expect(status.entries).toEqual([]);
    expect(status.userId).not.toBe(userA);
    if (change === "sign-out") expect(status.phase).toBe("signed-out");
    else expect((await bridge.request({ action: "status" })).userId).toBe(userB);
  },
);

it("native deletion uses a stored receipt and clears only matching local credentials after confirmed completion", async () => {
  const values = new Map<string, string>([["unrelated-pairing", "keep"]]);
  storage.getItemAsync.mockImplementation(async (key: string) => values.get(key));
  storage.setItemAsync.mockImplementation(async (key: string, value: string) => {
    values.set(key, value);
  });
  storage.deleteItemAsync.mockImplementation(async (key: string) => {
    values.delete(key);
  });
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.includes("/functions/v1/amble-account-deletion")) {
      const input = JSON.parse(options?.body as string);
      if (input.action === "prepare")
        return Response.json({
          phase: "review",
          policy: {
            version: "fixture",
            stripeDisposition: "cancel-renewal",
            replayDenial: "permanent-source-digest",
            billingDays: 1,
            replayDays: 2,
            receiptDays: 3,
            backupNotice: "Fixture only.",
          },
          hostCount: 1,
          stripeSubscriptions: 0,
          externalStores: ["google"],
          billingWaitUntil: null,
        });
      if (input.action === "request") {
        expect(input.receipt).toBe("13".repeat(32));
        expect([...values.values()].some((value) => value.includes(input.receipt))).toBe(true);
        return Response.json({ phase: "requested" });
      }
      expect(url.endsWith("/receipt")).toBe(true);
      expect(new Headers(options?.headers).get("x-amble-deletion-receipt")).toBe("13".repeat(32));
      return Response.json({ phase: "completed" });
    }
    return Response.json(url.endsWith("/otp") ? {} : response());
  });
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.native");
  const bridge = runtime.getAccountBridge();
  await bridge.request({ action: "startEmail", value: "user@example.test" });
  await bridge.request({ action: "verifyEmail", value: "123456" });
  await bridge.deletion!({ action: "prepare" });
  expect(
    await bridge.deletion!({ action: "request", confirm: true, policyVersion: "fixture" }),
  ).toEqual({ phase: "requested" });
  expect(await bridge.deletion!({ action: "status" })).toEqual({ phase: "completed" });
  expect((await bridge.request({ action: "status" })).phase).toBe("signed-out");
  expect(values.get("unrelated-pairing")).toBe("keep");
  expect([...values.values()].some((value) => value.includes("13".repeat(32)))).toBe(false);
});

function stalledRequest(_url: string, options: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    options.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  });
}
describe("mobile account sessions", () => {
  it("exchanges the Apple identity token and raw nonce for a Supabase session", async () => {
    // The native AbortSignal polyfill lacks timeout(), unlike Node's test runtime.
    vi.stubGlobal("AbortSignal", {});
    apple.requestAppleIdentity.mockResolvedValue({
      idToken: "private-apple-token",
      nonce: "raw-nonce",
    });
    const { expires_at: _expiry, ...tokens } = response();
    const fetcher = vi.fn().mockResolvedValue(Response.json({ ...tokens, expires_in: 3600 }));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const result = await runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "apple" });
    expect(result.phase).toBe("connected");
    expect(result.provider).toBe("apple");
    expect(fetcher.mock.calls[0][0]).toBe(
      "https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=id_token",
    );
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      provider: "apple",
      id_token: "private-apple-token",
      nonce: "raw-nonce",
    });
    expect(JSON.stringify(result)).not.toMatch(
      /private-apple-token|raw-nonce|access_token|refresh_token/,
    );
    expect(storage.setItemAsync).toHaveBeenCalledWith(
      expect.any(String),
      "refresh",
      expect.any(Object),
    );
    expect(await runtime.getAccountAccessToken()).toBe("access");
  });
  it("aborts a stalled native Auth request and clears its timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("AbortSignal", {});
    const fetcher = vi.fn(stalledRequest);
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const failed = expect(
      runtime.getAccountBridge().request({ action: "startEmail", value: "user@example.test" }),
    ).rejects.toThrow("aborted");
    await vi.advanceTimersByTimeAsync(15000);
    await failed;
    expect(fetcher.mock.calls[0][1].signal!.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("cancelling Apple's sheet returns signed out without contacting Supabase", async () => {
    apple.requestAppleIdentity.mockResolvedValue(null);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    expect(
      (await runtime.getAccountBridge().request({ action: "signInWithProvider", value: "apple" }))
        .phase,
    ).toBe("signed-out");
    expect(fetcher).not.toHaveBeenCalled();
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("signout discards a pending Apple credential before token exchange", async () => {
    let resolve!: (value: { idToken: string; nonce: string }) => void;
    apple.requestAppleIdentity.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "apple" });
    await bridge.request({ action: "signOut" });
    resolve({ idToken: "stale", nonce: "stale" });
    expect((await pending).phase).toBe("signed-out");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("signout invalidates a pending Apple token exchange and unknown providers are denied", async () => {
    apple.requestAppleIdentity.mockResolvedValue({ idToken: "apple", nonce: "nonce" });
    let resolve!: (value: Response) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await expect(
      bridge.request({ action: "signInWithProvider", value: "dropbox" as "google" }),
    ).rejects.toThrow("ACCOUNT_PROVIDER_UNAVAILABLE");
    const pending = bridge.request({ action: "signInWithProvider", value: "apple" });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await bridge.request({ action: "signOut" });
    resolve(Response.json(response()));
    expect((await pending).phase).toBe("signed-out");
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("keeps access tokens in memory and persists only refresh token in SecureStore", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => Response.json(url.endsWith("/otp") ? {} : response())),
    );
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await bridge.request({ action: "startEmail", value: "user@example.test" });
    const result = await bridge.request({ action: "verifyEmail", value: "123456" });
    expect(result.phase).toBe("connected");
    expect(result.provider).toBe("email");
    expect(JSON.stringify(result)).not.toContain("access_token");
    expect(storage.setItemAsync).toHaveBeenCalledWith(
      expect.any(String),
      "refresh",
      expect.any(Object),
    );
    expect(await runtime.getAccountAccessToken()).toBe("access");
    const generation = runtime.getAccountSessionGeneration();
    expect(runtime.isAccountSessionCurrent(result.userId!, generation)).toBe(true);
    await bridge.request({ action: "signOut" });
    expect(runtime.isAccountSessionCurrent(result.userId!, generation)).toBe(false);
  });
  it("retries a transient restore failure without losing the stored session", async () => {
    storage.getItemAsync.mockResolvedValue("refresh");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(Response.json(response())),
    );
    const runtime = await import("./runtime.native");
    await expect(runtime.getAccountAccessToken()).rejects.toThrow();
    expect(await runtime.getAccountAccessToken()).toBe("access");
    expect((await runtime.getAccountBridge().request({ action: "status" })).provider).toBe("apple");
  });
  it("backs off automatic status retries while allowing explicit refresh immediately", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(1);
    storage.getItemAsync.mockResolvedValue("refresh");
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await expect(bridge.request({ action: "status" })).rejects.toThrow();
    for (let i = 0; i < 11; i++) {
      await vi.advanceTimersByTimeAsync(5000);
      await expect(bridge.request({ action: "status" })).rejects.toThrow();
    }
    expect(fetcher).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(bridge.request({ action: "status" })).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(119_999);
    await expect(bridge.request({ action: "status" })).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockResolvedValueOnce(Response.json(response()));
    expect((await bridge.request({ action: "refresh" })).phase).toBe("connected");
    expect(fetcher).toHaveBeenCalledTimes(3);
    await bridge.request({ action: "status" });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("signout invalidates an in-flight verification", async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({}))
        .mockImplementationOnce(
          () =>
            new Promise((r) => {
              resolve = r;
            }),
        ),
    );
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await bridge.request({ action: "startEmail", value: "user@example.test" });
    const pending = bridge.request({ action: "verifyEmail", value: "123456" });
    await bridge.request({ action: "signOut" });
    resolve(Response.json(response()));
    await pending;
    expect(await runtime.getAccountAccessToken()).toBeNull();
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("rejects a secret key or non-project endpoint as build configuration", async () => {
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_never_public");
    const runtime = await import("./runtime.native");
    expect(runtime.accountServiceConfiguration()).toBeNull();
    expect((await runtime.getAccountBridge().request({ action: "status" })).phase).toBe(
      "unconfigured",
    );
  });
});

describe("native OAuth providers", () => {
  const fixtureState = Buffer.from(new Uint8Array(32).fill(19)).toString("base64url");
  const fixtureCode = "22222222-2222-4222-8222-222222222222";
  const callbackFor = (state: string, code = fixtureCode) =>
    `lyre://account/callback?state=${state}&code=${code}`;
  it("cleans up a failed browser launch and permits a fresh attempt", async () => {
    webBrowser.openAuthSessionAsync.mockRejectedValueOnce(new Error("private OS detail"));
    const fetcher = vi.fn(async () => Response.json(response()));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await expect(bridge.request({ action: "signInWithProvider", value: "github" })).rejects.toThrow(
      "ACCOUNT_OAUTH_OPEN_FAILED",
    );
    expect(linking.listeners.size).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await bridge.request({ action: "status" })).phase).toBe("signed-out");
    const next = bridge.request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(2));
    runtime.submitOAuthCallback({ state: fixtureState, code: fixtureCode });
    expect((await next).phase).toBe("connected");
    expect(linking.listeners.size).toBe(0);
  });
  it("times out an unreturned OAuth flow and removes its callback listener", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn());
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "github" });
    const rejected = expect(pending).rejects.toThrow("ACCOUNT_OAUTH_TIMEOUT");
    await vi.advanceTimersByTimeAsync(0);
    expect(linking.listeners.size).toBe(1);
    await vi.advanceTimersByTimeAsync(180_000);
    await rejected;
    expect(linking.listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect((await bridge.request({ action: "status" })).phase).toBe("signed-out");
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("accepts an initial return link once and ignores route redelivery after settlement", async () => {
    linking.initialURL = callbackFor(fixtureState);
    const fetcher = vi.fn(async () => Response.json(response()));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const result = await runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "github" });
    expect(result.phase).toBe("connected");
    runtime.submitOAuthCallback({ state: fixtureState, code: fixtureCode });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(storage.setItemAsync).toHaveBeenCalledTimes(1);
    expect(linking.listeners.size).toBe(0);
  });
  it("rejects failed OAuth exchange without retaining tokens or callback listeners", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ detail: "private failure" }, { status: 400 }),
    );
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "github" });
    const rejected = expect(pending).rejects.toThrow("ACCOUNT_OAUTH_EXCHANGE_FAILED");
    await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce());
    runtime.submitOAuthCallback({ state: fixtureState, code: fixtureCode });
    await rejected;
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    expect(linking.listeners.size).toBe(0);
    expect((await bridge.request({ action: "status" })).phase).toBe("signed-out");
  });
  it("advertises provider sign-in for the native build", async () => {
    const runtime = await import("./runtime.native");
    expect(runtime.supportsAccountProviders).toBe(true);
  });
  it("settles a matching route-submitted callback and ignores missing or mismatched input", async () => {
    const { expires_at: _expiry, ...tokens } = response();
    const fetcher = vi.fn(async () => Response.json({ ...tokens, expires_in: 3600 }));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    // No pending attempt yet: a submitted callback is a no-op.
    runtime.submitOAuthCallback({ state: fixtureState, code: fixtureCode });
    const pending = bridge.request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce());
    // Missing state, a foreign state and a malformed code must not settle the
    // attempt or reach the token endpoint.
    runtime.submitOAuthCallback({ code: fixtureCode });
    runtime.submitOAuthCallback({ state: "foreign-oauth-state-0123456789", code: fixtureCode });
    runtime.submitOAuthCallback({ state: fixtureState, code: "not a code" });
    expect(fetcher).not.toHaveBeenCalled();
    expect((await bridge.request({ action: "status" })).phase).toBe("signing-in");
    runtime.submitOAuthCallback({ state: fixtureState, code: fixtureCode });
    expect(await pending).toMatchObject({ phase: "connected", provider: "github" });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("ignores a route-submitted callback after the pending attempt is retired", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce());
    await bridge.request({ action: "signOut" });
    runtime.submitOAuthCallback({ state: fixtureState, code: fixtureCode });
    expect((await pending).phase).toBe("signed-out");
    expect(fetcher).not.toHaveBeenCalled();
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it.each(["github", "google"] as const)(
    "exchanges a %s deep-link callback with PKCE and stores only the refresh token",
    async (provider) => {
      const { expires_at: _expiry, ...tokens } = response();
      const fetcher = vi.fn(async () => Response.json({ ...tokens, expires_in: 3600 }));
      vi.stubGlobal("fetch", fetcher);
      const runtime = await import("./runtime.native");
      const bridge = runtime.getAccountBridge();
      const pending = bridge.request({ action: "signInWithProvider", value: provider });
      await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce());
      const opened = webBrowser.openAuthSessionAsync.mock.calls[0]![0] as string;
      const authorize = new URL(opened);
      expect(`${authorize.origin}${authorize.pathname}`).toBe(
        "https://abcdefghijklmnopqrst.supabase.co/auth/v1/authorize",
      );
      expect(authorize.searchParams.get("provider")).toBe(provider);
      expect(authorize.searchParams.get("code_challenge_method")).toBe("s256");
      expect(authorize.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
      const redirect = new URL(authorize.searchParams.get("redirect_to")!);
      expect(`${redirect.protocol}//${redirect.host}${redirect.pathname}`).toBe(
        "lyre://account/callback",
      );
      expect(redirect.searchParams.get("state")).toBe(fixtureState);
      // The sheet is told which redirect belongs to this attempt, and signing in
      // never hands the person to the system browser.
      expect(webBrowser.openAuthSessionAsync.mock.calls[0]![1]).toBe(NATIVE_OAUTH_REDIRECT_BASE);
      expect(linking.openURL).not.toHaveBeenCalled();
      expect((await bridge.request({ action: "status" })).phase).toBe("signing-in");
      // Foreign deep links and mismatched state never settle this attempt.
      for (const url of [
        "lyre://other/path?state=foreign&code=22222222-2222-4222-8222-222222222222",
        `lyre://account/callback?state=foreign&code=${fixtureCode}`,
        `lyre://account/callback?state=${fixtureState}&code=not a code`,
        `${callbackFor(fixtureState)}&extra=1`,
      ])
        linking.listeners.forEach((handler) => handler({ url }));
      expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce();
      linking.listeners.forEach((handler) => handler({ url: callbackFor(fixtureState) }));
      const result = await pending;
      expect(result).toMatchObject({ phase: "connected", provider });
      const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe("https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=pkce");
      expect(JSON.parse(options.body as string)).toEqual({
        auth_code: fixtureCode,
        code_verifier: fixtureState,
      });
      expect(storage.setItemAsync).toHaveBeenCalledExactlyOnceWith(
        expect.any(String),
        "refresh",
        expect.any(Object),
      );
      expect(JSON.stringify(result)).not.toMatch(/access_token|refresh_token/);
      expect(await runtime.getAccountAccessToken()).toBe("access");
    },
  );
  it("completes sign-in from the sheet redirect without a separate deep link", async () => {
    const { expires_at: _expiry, ...tokens } = response();
    const fetcher = vi.fn(async () => Response.json({ ...tokens, expires_in: 3600 }));
    vi.stubGlobal("fetch", fetcher);
    // iOS hands the redirect to the session completion handler instead of routing
    // it back through the app's URL scheme.
    webBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: "success",
      url: callbackFor(fixtureState),
    });
    const runtime = await import("./runtime.native");
    const result = await runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "github" });
    expect(result).toMatchObject({ phase: "connected", provider: "github" });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=pkce");
    expect(JSON.parse(options.body as string)).toEqual({
      auth_code: fixtureCode,
      code_verifier: fixtureState,
    });
    expect(linking.openURL).not.toHaveBeenCalled();
    expect(linking.listeners.size).toBe(0);
  });
  it("returns signed out when the person dismisses the provider sheet", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    webBrowser.openAuthSessionAsync.mockResolvedValueOnce({ type: "cancel" });
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    expect(await bridge.request({ action: "signInWithProvider", value: "github" })).toMatchObject({
      phase: "signed-out",
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(linking.listeners.size).toBe(0);
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("rejects a sheet redirect for another state without exchanging it", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    webBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: "success",
      url: `lyre://account/callback?state=foreign-oauth-state-0123456789&code=${fixtureCode}`,
    });
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().request({ action: "signInWithProvider", value: "github" }),
    ).rejects.toThrow("ACCOUNT_OAUTH_CALLBACK_INVALID");
    expect(fetcher).not.toHaveBeenCalled();
    expect(linking.listeners.size).toBe(0);
    expect(storage.setItemAsync).not.toHaveBeenCalled();
  });
  it("reports a locked Custom Tab as a browser launch failure", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    webBrowser.openAuthSessionAsync.mockResolvedValueOnce({ type: "locked" });
    const runtime = await import("./runtime.native");
    await expect(
      runtime.getAccountBridge().request({ action: "signInWithProvider", value: "github" }),
    ).rejects.toThrow("ACCOUNT_OAUTH_OPEN_FAILED");
    expect(fetcher).not.toHaveBeenCalled();
    expect(linking.listeners.size).toBe(0);
  });
  it("keeps a deep-link code when the sheet reports dismissal afterwards", async () => {
    const { expires_at: _expiry, ...tokens } = response();
    const fetcher = vi.fn(async () => Response.json({ ...tokens, expires_in: 3600 }));
    vi.stubGlobal("fetch", fetcher);
    let dismiss!: (result: { type: string }) => void;
    webBrowser.openAuthSessionAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          dismiss = resolve;
        }),
    );
    const runtime = await import("./runtime.native");
    const pending = runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(linking.listeners.size).toBe(1));
    // Android can deliver the redirect as a deep link and close the Custom Tab
    // afterwards; that late dismissal must not discard the code already received.
    linking.listeners.forEach((handler) => handler({ url: callbackFor(fixtureState) }));
    dismiss({ type: "dismiss" });
    expect(await pending).toMatchObject({ phase: "connected", provider: "github" });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("accepts an opaque authorization code and ignores correlation parameters", async () => {
    const { expires_at: _expiry, ...tokens } = response();
    const fetcher = vi.fn(async () => Response.json({ ...tokens, expires_in: 3600 }));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const pending = runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(linking.listeners.size).toBe(1));
    // The code is opaque and Supabase may add a flow correlation id; neither is
    // part of the state binding, so both must still complete sign-in.
    linking.listeners.forEach((handler) =>
      handler({
        url: `lyre://account/callback?state=${fixtureState}&flow_id=6a1b&code=opaque_code.6f1c2d9b`,
      }),
    );
    expect(await pending).toMatchObject({ phase: "connected", provider: "github" });
    expect(fetcher).toHaveBeenCalledOnce();
    const [, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(options.body as string)).toEqual({
      auth_code: "opaque_code.6f1c2d9b",
      code_verifier: fixtureState,
    });
  });
  it("treats an access-denied return as cancellation", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(linking.listeners.size).toBe(1));
    linking.listeners.forEach((handler) =>
      handler({ url: `lyre://account/callback?error=access_denied&state=${fixtureState}` }),
    );
    expect(await pending).toMatchObject({ phase: "signed-out" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(linking.listeners.size).toBe(0);
  });
  it("reports a provider failure from the callback", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const pending = runtime
      .getAccountBridge()
      .request({ action: "signInWithProvider", value: "github" });
    const rejected = expect(pending).rejects.toThrow("ACCOUNT_OAUTH_PROVIDER_FAILED");
    await vi.waitFor(() => expect(linking.listeners.size).toBe(1));
    linking.listeners.forEach((handler) =>
      handler({
        url: `lyre://account/callback?error=server_error&error_description=denied&state=${fixtureState}`,
      }),
    );
    await rejected;
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("returns signed out when the sheet reports a denied provider redirect", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    webBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: "success",
      url: `lyre://account/callback?error=access_denied&state=${fixtureState}`,
    });
    const runtime = await import("./runtime.native");
    expect(
      await runtime.getAccountBridge().request({ action: "signInWithProvider", value: "github" }),
    ).toMatchObject({ phase: "signed-out" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("cancelling OAuth returns signed out without exchanging a late callback", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const pending = bridge.request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce());
    await bridge.request({ action: "cancelSignIn" });
    expect((await pending).phase).toBe("signed-out");
    linking.listeners.forEach((handler) => handler({ url: callbackFor(fixtureState) }));
    expect(fetcher).not.toHaveBeenCalled();
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    expect(await runtime.getAccountAccessToken()).toBeNull();
  });
  it("rejects overlapping OAuth attempts and superseded callbacks", async () => {
    const { expires_at: _expiry, ...tokens } = response();
    const fetcher = vi.fn(async () => Response.json({ ...tokens, expires_in: 3600 }));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    const first = bridge.request({ action: "signInWithProvider", value: "github" });
    await vi.waitFor(() => expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledOnce());
    await expect(bridge.request({ action: "signInWithProvider", value: "google" })).rejects.toThrow(
      "ACCOUNT_REQUEST_INVALID",
    );
    await bridge.request({ action: "signOut" });
    expect((await first).phase).toBe("signed-out");
    linking.listeners.forEach((handler) => handler({ url: callbackFor(fixtureState) }));
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it.each(["cancel", "replace"] as const)(
  "a failed email verification retired by %s never submits the old code as a password",
  async (retirement) => {
    let rejectVerification!: (failure: Error) => void;
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((_resolve, reject) => {
            rejectVerification = reject;
          }),
      )
      .mockImplementation(async () => Response.json(response()));
    vi.stubGlobal("fetch", fetcher);
    const runtime = await import("./runtime.native");
    const bridge = runtime.getAccountBridge();
    await bridge.request({ action: "startEmail", value: "first@example.test" });
    const verification = bridge.request({ action: "verifyEmail", value: "old-code" });
    if (retirement === "cancel") await bridge.request({ action: "cancelSignIn" });
    else await bridge.request({ action: "startEmail", value: "second@example.test" });
    const callsBeforeRejection = fetcher.mock.calls.length;
    rejectVerification(new Error("late network failure"));
    await verification;
    expect(fetcher).toHaveBeenCalledTimes(callsBeforeRejection);
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    expect((await bridge.request({ action: "status" })).phase).toBe(
      retirement === "cancel" ? "signed-out" : "signing-in",
    );
  },
);

it("a retired email password fallback cannot report failure into a newer sign-in attempt", async () => {
  let rejectPassword!: (failure: Error) => void;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({}, { status: 400 }))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((_resolve, reject) => {
          rejectPassword = reject;
        }),
    )
    .mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetcher);
  const runtime = await import("./runtime.native");
  const bridge = runtime.getAccountBridge();
  await bridge.request({ action: "startEmail", value: "first@example.test" });
  const verification = bridge.request({ action: "verifyEmail", value: "fixture-password" });
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  expect(JSON.parse(fetcher.mock.calls[2]![1].body)).toEqual({
    email: "first@example.test",
    password: "fixture-password",
  });
  await bridge.request({ action: "startEmail", value: "second@example.test" });
  rejectPassword(new Error("late fallback failure"));
  expect((await verification).phase).toBe("signing-in");
  expect(storage.setItemAsync).not.toHaveBeenCalled();
});

it("keeps the sign-in method across a restart when several methods are linked", async () => {
  const saved = new Map<string, string>();
  storage.getItemAsync.mockImplementation(async (key: string) => saved.get(key) ?? null);
  storage.setItemAsync.mockImplementation(async (key: string, value: string) => {
    saved.set(key, value);
  });
  const linked = {
    ...response(),
    user: {
      ...response().user,
      app_metadata: { provider: "email", providers: ["email", "google"] },
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(linked)),
  );
  const first = (await import("./runtime.native")).getAccountBridge();
  await first.signInWithPassword!({ email: "user@example.test", password: "fixture" });
  vi.resetModules();
  const restarted = (await import("./runtime.native")).getAccountBridge();
  expect(await restarted.request({ action: "status" })).toMatchObject({ provider: "email" });
});
