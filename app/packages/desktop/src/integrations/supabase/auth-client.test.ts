import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { createAuthPkce, createSupabaseAuthClient, type AuthProvider } from "./auth-client.js";

const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const config = { projectUrl, publishableKey: "sb_publishable_fixture_public_key_1234" };
const user = { id: "550e8400-e29b-41d4-a716-446655440000", email: "fixture@example.test" };
const tokens = {
  access_token: "fixture-access",
  refresh_token: "fixture-refresh",
  expires_in: 3600,
  token_type: "bearer",
  user,
};
const signal = () => new AbortController().signal;
function fixture() {
  const request = vi
    .fn<typeof fetch>()
    .mockImplementation(async (url) =>
      Response.json(String(url).endsWith("/user") ? user : tokens),
    );
  return { request, client: createSupabaseAuthClient(config, { fetch: request, now: () => 1000 }) };
}

test("host ownership uses a fixed authenticated endpoint and returns only ordered classifications", async () => {
  const { request, client } = fixture();
  request.mockResolvedValueOnce(Response.json([{ hostId: user.id, ownership: "owned" }]));
  expect(await client.hostOwnership([user.id], "fixture-access", signal())).toEqual([
    { hostId: user.id, ownership: "owned" },
  ]);
  expect(request.mock.calls[0]![0]).toBe(`${projectUrl}/rest/v1/rpc/amble_account_host_ownership`);
  const options = request.mock.calls[0]![1]!;
  expect(new Headers(options.headers).get("authorization")).toBe("Bearer fixture-access");
  expect(JSON.parse(options.body as string)).toEqual({ p_host_ids: [user.id] });
});

test("host ownership rejects ambiguous, oversized, reordered and extra-field responses", async () => {
  const { request, client } = fixture();
  for (const ids of [[], Array(65).fill(user.id), [user.id, user.id], ["bad-id"]]) {
    await expect(client.hostOwnership(ids, "fixture-access", signal())).rejects.toThrow(
      "ACCOUNT_AUTH_FAILED",
    );
  }
  expect(request).not.toHaveBeenCalled();
  for (const body of [
    null,
    [],
    [{ hostId: user.id, ownership: "admin" }],
    [{ hostId: user.id, ownership: "foreign", userId: "must-not-be-exposed" }],
    [{ hostId: "660e8400-e29b-41d4-a716-446655440000", ownership: "owned" }],
  ]) {
    request.mockResolvedValueOnce(Response.json(body));
    await expect(client.hostOwnership([user.id], "fixture-access", signal())).rejects.toThrow(
      "ACCOUNT_AUTH_FAILED",
    );
  }
});

test("OTP initiation and verification use fixed endpoints and verify stable identity with Auth", async () => {
  const { request, client } = fixture();
  await client.requestEmail(user.email, signal());
  expect(request.mock.calls[0]![0]).toBe(`${projectUrl}/auth/v1/otp`);
  expect(JSON.parse(request.mock.calls[0]![1]!.body as string)).toEqual({
    email: user.email,
    create_user: true,
  });
  const result = await client.verifyEmail(user.email, "123456", signal());
  expect(request.mock.calls[1]![0]).toBe(`${projectUrl}/auth/v1/verify`);
  expect(JSON.parse(request.mock.calls[1]![1]!.body as string)).toEqual({
    email: user.email,
    token: "123456",
    type: "email",
  });
  expect(request.mock.calls[2]![0]).toBe(`${projectUrl}/auth/v1/user`);
  expect(request.mock.calls[2]![1]!.headers).toMatchObject({
    Authorization: "Bearer fixture-access",
    apikey: config.publishableKey,
  });
  expect(result).toEqual({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresAt: 3601000,
    user,
  });
  for (const [, init] of request.mock.calls)
    expect(init).toMatchObject({ redirect: "error", credentials: "omit", cache: "no-store" });
});

test("Apple, Google and GitHub authorization and magic links bind the generated PKCE verifier", async () => {
  const { request, client } = fixture();
  const pkce = createAuthPkce();
  expect(pkce.challenge).toBe(createHash("sha256").update(pkce.verifier).digest("base64url"));
  const redirectUrl = "http://127.0.0.1:34567/callback?state=fixture";
  for (const provider of ["apple", "google", "github"] as const) {
    const url = new URL(client.authorizeUrl(provider, redirectUrl, pkce.challenge));
    expect(url.origin + url.pathname).toBe(`${projectUrl}/auth/v1/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      provider,
      redirect_to: redirectUrl,
      code_challenge: pkce.challenge,
      code_challenge_method: "s256",
    });
    expect(url.href).not.toContain(pkce.verifier);
  }
  expect(request).not.toHaveBeenCalled();
  await client.requestEmail(user.email, signal(), { redirectUrl, challenge: pkce.challenge });
  expect(new URL(String(request.mock.calls[0]![0])).searchParams.get("redirect_to")).toBe(
    redirectUrl,
  );
  expect(JSON.parse(request.mock.calls[0]![1]!.body as string)).toMatchObject({
    code_challenge: pkce.challenge,
    code_challenge_method: "s256",
  });
  await client.exchange(user.id, pkce.verifier, signal());
  expect(JSON.parse(request.mock.calls[1]![1]!.body as string)).toEqual({
    auth_code: user.id,
    code_verifier: pkce.verifier,
  });
});

test("password exchange uses the fixed grant endpoint and maps only bounded refusals", async () => {
  const { request, client } = fixture();
  const result = await client.signInWithPassword(user.email, "fixture-password", signal());
  expect(request.mock.calls[0]![0]).toBe(`${projectUrl}/auth/v1/token?grant_type=password`);
  expect(JSON.parse(request.mock.calls[0]![1]!.body as string)).toEqual({
    email: user.email,
    password: "fixture-password",
  });
  expect(result).toEqual({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresAt: 3601000,
    user,
  });
  expect(request).toHaveBeenCalledTimes(2);

  for (const [status, body, code] of [
    [400, { error_code: "invalid_credentials" }, "ACCOUNT_PASSWORD_INCORRECT"],
    [400, { error_code: "user_not_found" }, "ACCOUNT_PASSWORD_INCORRECT"],
    [400, { error_code: "email_not_confirmed" }, "ACCOUNT_EMAIL_UNCONFIRMED"],
    [400, { error_code: "no_password" }, "ACCOUNT_PASSWORD_NOT_SET"],
    [400, { error_code: "private failure text" }, "ACCOUNT_PASSWORD_INCORRECT"],
    [429, {}, "ACCOUNT_RATE_LIMITED"],
    [401, {}, "ACCOUNT_PASSWORD_INCORRECT"],
    [500, { error_code: "unexpected_error" }, "ACCOUNT_UNAVAILABLE"],
  ] as const) {
    const failing = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, { status }));
    const failingClient = createSupabaseAuthClient(config, { fetch: failing });
    await expect(
      failingClient.signInWithPassword(user.email, "fixture-password", signal()),
    ).rejects.toThrow(code);
    expect(failing).toHaveBeenCalledOnce();
  }

  await expect(client.signInWithPassword(user.email, "x".repeat(1025), signal())).rejects.toThrow(
    "ACCOUNT_PASSWORD_INVALID",
  );
  expect(request).toHaveBeenCalledTimes(2);
});

test("refresh rotation and local sign-out use owner-held credentials only", async () => {
  const { request, client } = fixture();
  await client.refresh("prior-refresh", signal());
  expect(request.mock.calls[0]![0]).toBe(`${projectUrl}/auth/v1/token?grant_type=refresh_token`);
  expect(JSON.parse(request.mock.calls[0]![1]!.body as string)).toEqual({
    refresh_token: "prior-refresh",
  });
  request.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await client.logout("fixture-access", signal());
  expect(request.mock.calls[2]![0]).toBe(`${projectUrl}/auth/v1/logout?scope=local`);
});

test("saves a rotated refresh token before a transient identity lookup failure", async () => {
  const { request, client } = fixture();
  request.mockImplementationOnce(async () => Response.json(tokens));
  request.mockRejectedValueOnce(new Error("offline"));
  const save = vi.fn(async (_token: string) => undefined);
  await expect(client.refresh("prior-refresh", signal(), save)).rejects.toThrow(
    "ACCOUNT_UNAVAILABLE",
  );
  expect(save).toHaveBeenCalledExactlyOnceWith("fixture-refresh");
  expect(request.mock.calls[1]![0]).toBe(`${projectUrl}/auth/v1/user`);
});

test("keeps a newly issued sign-in token recoverable when identity lookup is offline", async () => {
  const { request, client } = fixture();
  request.mockImplementationOnce(async () => Response.json(tokens));
  request.mockRejectedValueOnce(new Error("offline"));
  const save = vi.fn(async (_token: string) => undefined);
  await expect(client.signInWithPassword(user.email, "password", signal(), save)).rejects.toThrow(
    "ACCOUNT_UNAVAILABLE",
  );
  expect(save).toHaveBeenCalledExactlyOnceWith("fixture-refresh");
});

test("rejects unsafe configuration and invalid provider, redirect, OTP, code and token before transport", async () => {
  const { request, client } = fixture();
  for (const value of [
    "http://abcdefghijklmnopqrst.supabase.co",
    `${projectUrl}/evil`,
    "https://foreign.test",
  ]) {
    expect(() =>
      createSupabaseAuthClient({ ...config, projectUrl: value }, { fetch: request }),
    ).toThrow("ACCOUNT_SETUP_REQUIRED");
  }
  const serviceKey = `e30.${Buffer.from(JSON.stringify({ role: "service_role" })).toString(
    "base64url",
  )}.signature`;
  for (const publishableKey of ["sb_secret_abcdefghijklmnopqrst", serviceKey, "private\nkey"])
    expect(() =>
      createSupabaseAuthClient({ ...config, publishableKey }, { fetch: request }),
    ).toThrow("ACCOUNT_SETUP_REQUIRED");
  const pkce = createAuthPkce();
  expect(() =>
    client.authorizeUrl("unapproved" as AuthProvider, "https://callback.test", pkce.challenge),
  ).toThrow("ACCOUNT_AUTH_FAILED");
  for (const redirect of [
    "http://remote.test/callback",
    "file:///private",
    "https://user:secret@callback.test/",
    "https://callback.test/#token",
  ])
    expect(() => client.authorizeUrl("google", redirect, pkce.challenge)).toThrow(
      "ACCOUNT_AUTH_FAILED",
    );
  await expect(client.requestEmail("private\n@example.test", signal())).rejects.toThrow(
    "ACCOUNT_AUTH_FAILED",
  );
  await expect(client.verifyEmail(user.email, "private", signal())).rejects.toThrow(
    "ACCOUNT_AUTH_FAILED",
  );
  await expect(client.exchange("bad-code", pkce.verifier, signal())).rejects.toThrow(
    "ACCOUNT_AUTH_FAILED",
  );
  await expect(client.refresh("private\nheader", signal())).rejects.toThrow("ACCOUNT_AUTH_FAILED");
  expect(request).not.toHaveBeenCalled();
});

test("rejects redirects, malformed/oversized responses, provider errors and forged user identity without raw details", async () => {
  for (const response of [
    new Response("private error", { status: 401 }),
    new Response(null, { status: 302, headers: { location: "https://foreign.test" } }),
    new Response("private malformed JSON", { headers: { "content-type": "application/json" } }),
    new Response("x".repeat(65537), { headers: { "content-type": "application/json" } }),
    Response.json({ ...tokens, refresh_token: "" }),
    Response.json({ ...tokens, access_token: "private\rheader" }),
    Response.json({ ...tokens, expires_in: Infinity }),
    Response.json({ ...tokens, token_type: "private" }),
    Response.json({ ...tokens, user: { email: user.email } }),
  ]) {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response)
      .mockResolvedValue(Response.json(user));
    const client = createSupabaseAuthClient(config, { fetch: request });
    try {
      await client.refresh("fixture", signal());
      throw new Error("unexpected success");
    } catch (error) {
      expect((error as Error).message).toBe(
        "ACCOUNT_AUTH_FAILED: Account request could not be completed.",
      );
      expect((error as Error).cause).toBeUndefined();
    }
  }
  const { request, client } = fixture();
  request
    .mockResolvedValueOnce(Response.json(tokens))
    .mockResolvedValueOnce(Response.json({ ...user, id: "660e8400-e29b-41d4-a716-446655440000" }));
  await expect(client.refresh("fixture", signal())).rejects.toThrow("ACCOUNT_AUTH_FAILED");
});

test("a host-claim capacity refusal surfaces ACCOUNT_SERVER_CONFLICT, not a sign-in failure", async () => {
  const { request, client } = fixture();
  request.mockResolvedValueOnce(
    Response.json({ code: "P0001", message: "ACCOUNT_SERVER_CONFLICT" }, { status: 400 }),
  );
  await expect(client.claimHost(user.id, "fixture-access", signal())).rejects.toThrow(
    "ACCOUNT_SERVER_CONFLICT",
  );
  expect(request.mock.calls[0]![0]).toBe(`${projectUrl}/rest/v1/rpc/amble_server_connection_v2`);
  const other = fixture();
  other.request.mockResolvedValueOnce(
    Response.json({ code: "P0001", message: "ACCOUNT_SUSPENDED" }, { status: 403 }),
  );
  await expect(other.client.claimHost(user.id, "fixture-access", signal())).rejects.toThrow(
    "ACCOUNT_AUTH_FAILED",
  );
});

test("timeouts cover hung fetch and body reads; pre-aborted requests never invoke transport", async () => {
  for (const request of [
    vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => undefined)),
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new ReadableStream({ start() {} }), {
        headers: { "content-type": "application/json" },
      }),
    ),
  ]) {
    const client = createSupabaseAuthClient(config, { fetch: request, timeoutMs: 10 });
    await expect(client.refresh("fixture", signal())).rejects.toThrow("ACCOUNT_UNAVAILABLE");
    expect(request.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  }
  const { request, client } = fixture();
  const abort = new AbortController();
  abort.abort();
  await expect(client.refresh("fixture", abort.signal)).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  expect(request).not.toHaveBeenCalled();
});

test("cancels every rejected or unused streaming body before returning", async () => {
  for (const kind of [
    "status",
    "redirected",
    "content-type",
    "url",
    "no-content",
    "oversized",
  ] as const) {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        if (kind === "oversized") controller.enqueue(new Uint8Array(65537));
      },
      cancel,
    });
    const response = new Response(body, {
      status: kind === "status" ? 401 : 200,
      headers: { "content-type": kind === "content-type" ? "text/plain" : "application/json" },
    });
    if (kind === "redirected") Object.defineProperty(response, "redirected", { value: true });
    if (kind === "url")
      Object.defineProperty(response, "url", { value: "https://foreign.test/auth/v1/user" });
    // Fetch implementations normally disallow this; the injected response is still cleaned up.
    if (kind === "no-content") Object.defineProperty(response, "status", { value: 204 });
    const request = vi.fn<typeof fetch>().mockResolvedValue(response);
    const client = createSupabaseAuthClient(config, { fetch: request, timeoutMs: 100 });
    if (kind === "no-content") await client.logout("fixture", signal());
    else await expect(client.refresh("fixture", signal())).rejects.toThrow("ACCOUNT_AUTH_FAILED");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
  }
});

test("aborted body reads and late fetch responses are cancelled without parsing or further requests", async () => {
  const cancelReading = vi.fn();
  const client = createSupabaseAuthClient(config, {
    timeoutMs: 10,
    fetch: vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new ReadableStream({ cancel: cancelReading }), {
        headers: { "content-type": "application/json" },
      }),
    ),
  });
  await expect(client.refresh("fixture", signal())).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  expect(cancelReading).toHaveBeenCalledTimes(1);
  let resolve!: (response: Response) => void;
  const request = vi.fn<typeof fetch>().mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const late = createSupabaseAuthClient(config, { fetch: request, timeoutMs: 10 });
  await expect(late.refresh("fixture", signal())).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  const cancelled = new Promise<void>((done) => {
    resolve(
      new Response(new ReadableStream({ cancel: () => done() }), {
        headers: { "content-type": "application/json" },
      }),
    );
  });
  await cancelled;
  expect(request).toHaveBeenCalledTimes(1);
});

test("restored sessions expose only an unambiguous allowlisted provider from authenticated user metadata", async () => {
  for (const providers of [["apple"], ["apple", "google"]]) {
    const request = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      Response.json(
        String(url).endsWith("/user")
          ? {
              ...user,
              app_metadata: { provider: "apple", providers },
              user_metadata: { full_name: "Private name", provider: "google" },
            }
          : tokens,
      ),
    );
    const client = createSupabaseAuthClient(config, { fetch: request });
    const restored = await client.refresh("fixture-refresh", signal());
    expect(restored.user.provider).toBe(providers.length === 1 ? "apple" : undefined);
    expect(JSON.stringify(restored.user)).not.toMatch(/Private name|user_metadata|app_metadata/);
  }
});

test("Apple reconciliation uses only the fixed account-scoped authenticated status route", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      scope: "account",
      status: "active",
      verified: true,
      expiresAt: Date.now() + 60_000,
    }),
  );
  const client = createSupabaseAuthClient(config, { fetch: request });
  const result = await client.reconcileAppleSubscription!("fixture-main-access-token", signal());
  expect(request).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith(
    `${projectUrl}/functions/v1/amble-mobile-subscriptions`,
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ action: "status", store: "apple" }),
      headers: expect.objectContaining({ Authorization: "Bearer fixture-main-access-token" }),
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
    }),
  );
  expect(result).toEqual({
    scope: "account",
    status: "active",
    verified: true,
    expiresAt: expect.any(Number),
  });
  expect(result).not.toHaveProperty("tier");
  expect(JSON.stringify(result)).not.toContain("fixture-main-access-token");
});

test.each([
  { scope: "account", status: "free" },
  { scope: "account", status: "expired", verified: true, expiresAt: 1 },
  { scope: "account", status: "ending", verified: true, expiresAt: 1 },
  { scope: "account", status: "active", verified: false, expiresAt: 1 },
])("known nongranting Apple outcomes remain data, never a host lease: %j", async (raw) => {
  const client = createSupabaseAuthClient(config, { fetch: async () => Response.json(raw) });
  const result = await client.reconcileAppleSubscription!("fixture-main-access-token", signal());
  expect(result.scope).toBe("account");
  expect(result.status).toBe(raw.status);
  expect(result).not.toHaveProperty("tier");
  if (raw.status === "free") expect(result).toMatchObject({ verified: false, expiresAt: null });
});

test.each([
  null,
  [],
  {},
  { scope: "host", status: "free" },
  { hostId: user.id, status: "free" },
  { scope: "account", status: "pending" },
  { scope: "account", status: "free", verified: true },
  { scope: "account", status: "active", verified: true, expiresAt: "future" },
  { scope: "account", status: "active", verified: "true", expiresAt: 1 },
  { scope: "account", status: "active", verified: true, expiresAt: 1.5 },
  { scope: "account", status: "active", verified: true, expiresAt: 0 },
  { scope: "account", status: "active", verified: true, expiresAt: 1, hostId: user.id },
  { scope: "account", status: "active", verified: true, expiresAt: 1, proof: "private" },
])(
  "Apple status rejects wrong scope, unknown or malformed/proof-bearing results: %j",
  async (raw) => {
    const client = createSupabaseAuthClient(config, { fetch: async () => Response.json(raw) });
    await expect(
      client.reconcileAppleSubscription!("fixture-main-access-token", signal()),
    ).rejects.toThrow("ACCOUNT_AUTH_FAILED");
  },
);

test.each([401, 403, 409, 429, 500])(
  "Apple status HTTP %s never exposes store diagnostics or grants",
  async (status) => {
    const client = createSupabaseAuthClient(config, {
      fetch: async () =>
        Response.json(
          { error: "private store proof", code: "STORE_PURCHASE_MISMATCH" },
          { status },
        ),
    });
    await expect(
      client.reconcileAppleSubscription!("fixture-main-access-token", signal()),
    ).rejects.toThrow(/^ACCOUNT_AUTH_FAILED: Account request could not be completed\.$/);
  },
);

test("Apple status retains bounded JSON, destination and credential validation", async () => {
  for (const response of [
    Response.json({ scope: "account", status: "free", padding: "x".repeat(65_536) }),
    new Response("{", { headers: { "content-type": "application/json" } }),
    new Response("free", { headers: { "content-type": "text/plain" } }),
  ]) {
    const client = createSupabaseAuthClient(config, { fetch: async () => response });
    await expect(
      client.reconcileAppleSubscription!("fixture-main-access-token", signal()),
    ).rejects.toThrow("ACCOUNT_AUTH_FAILED");
  }
  const moved = Response.json({ scope: "account", status: "free" });
  Object.defineProperty(moved, "url", {
    value: "https://another.example.test/functions/v1/amble-mobile-subscriptions",
  });
  const request = vi.fn<typeof fetch>().mockResolvedValue(moved);
  const client = createSupabaseAuthClient(config, { fetch: request });
  await expect(client.reconcileAppleSubscription!("bad token", signal())).rejects.toThrow(
    "ACCOUNT_AUTH_FAILED",
  );
  expect(request).not.toHaveBeenCalled();
  await expect(
    client.reconcileAppleSubscription!("fixture-main-access-token", signal()),
  ).rejects.toThrow("ACCOUNT_AUTH_FAILED");
});

test.each(["caller-abort", "timeout"])(
  "Apple status cancels %s and discards a late response",
  async (kind) => {
    vi.useFakeTimers();
    try {
      let finish!: (response: Response) => void;
      let requestSignal: AbortSignal | undefined;
      const request = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
        requestSignal = init!.signal as AbortSignal;
        return new Promise((resolve) => {
          finish = resolve;
        });
      });
      const client = createSupabaseAuthClient(config, { fetch: request, timeoutMs: 100 });
      const owner = new AbortController();
      const pending = client.reconcileAppleSubscription!("fixture-main-access-token", owner.signal);
      const refused = expect(pending).rejects.toThrow("ACCOUNT_UNAVAILABLE");
      if (kind === "caller-abort") owner.abort();
      else await vi.advanceTimersByTimeAsync(100);
      await refused;
      expect(requestSignal?.aborted).toBe(true);
      const late = Response.json({
        scope: "account",
        status: "active",
        verified: true,
        expiresAt: Date.now() + 60_000,
      });
      const cancel = vi.spyOn(late.body!, "cancel");
      finish(late);
      await vi.advanceTimersByTimeAsync(0);
      expect(cancel).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  },
);

test("host claim prefers the v2 RPC, falls back only on a 404 and caches the miss", async () => {
  const v1 = `${projectUrl}/rest/v1/rpc/amble_server_connection`;
  const v2 = `${v1}_v2`;
  const lease = { tier: "premium", serverLimit: 1, expiresAt: "x", membershipExpiresAt: "y" };
  let clock = 1000;
  const request = vi
    .fn<typeof fetch>()
    .mockImplementation(async (url) =>
      String(url) === v2
        ? Response.json({ code: "PGRST202", message: "not found" }, { status: 404 })
        : Response.json(lease),
    );
  const client = createSupabaseAuthClient(config, { fetch: request, now: () => clock });
  await client.claimHost!(user.id, "fixture-access", signal());
  expect(request.mock.calls.map((call) => String(call[0]))).toEqual([v2, v1]);
  // Within 30 minutes the absent v2 is not probed again.
  await client.claimHost!(user.id, "fixture-access", signal());
  expect(request.mock.calls.map((call) => String(call[0]))).toEqual([v2, v1, v1]);
  clock += 31 * 60_000;
  await client.claimHost!(user.id, "fixture-access", signal());
  expect(request.mock.calls.map((call) => String(call[0])).slice(3)).toEqual([v2, v1]);
});

test("a host claim refusal on v2 is never retried against the original name", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({ code: "P0001", message: "ACCOUNT_SUSPENDED" }, { status: 403 }),
    );
  const client = createSupabaseAuthClient(config, { fetch: request, now: () => 1000 });
  await expect(client.claimHost!(user.id, "fixture-access", signal())).rejects.toThrow(
    "ACCOUNT_AUTH_FAILED",
  );
  expect(request).toHaveBeenCalledTimes(1);
  expect(String(request.mock.calls[0]![0])).toContain("amble_server_connection_v2");
});

test("a restored session names its method from the token only when that cannot be a guess", async () => {
  const cases = [
    { amr: "password", providers: ["google", "email"], expected: "email" },
    { amr: "otp", providers: ["google"], expected: "email" },
    { amr: "oauth", providers: ["email", "github"], expected: "github" },
    { amr: "oauth", providers: ["google", "github"], expected: undefined },
  ];
  for (const { amr, providers, expected } of cases) {
    const claims = Buffer.from(JSON.stringify({ amr: [{ method: amr }] })).toString("base64url");
    const request = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        Response.json(
          String(url).endsWith("/user")
            ? { ...user, app_metadata: { provider: "google", providers } }
            : { ...tokens, access_token: `header.${claims}.signature` },
        ),
      );
    const client = createSupabaseAuthClient(config, { fetch: request });
    expect((await client.refresh("fixture-refresh", signal())).user.provider).toBe(expected);
  }
});
