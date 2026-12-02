import { afterEach, expect, test, vi } from "vitest";
import { createAccountHostProofVerifier, createAccountSessionVerifier } from "./account-access.js";
const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_fixture_public_key_1234",
};
const context = {
  purpose: "local-host-owner-binding" as const,
  hostId: "actual-host",
  daemonPublicKeyB64: Buffer.alloc(32, 7).toString("base64"),
  challenge: "ab".repeat(32),
};
const credential = "cd".repeat(32);
const good = () => ({
  ...context,
  userId: "11111111-1111-4111-8111-111111111111",
  sessionId: "22222222-2222-4222-8222-222222222222",
  expiresAt: "2030-01-01T00:00:00Z",
});
afterEach(() => vi.useRealTimers());
test("only trusted hosted public config is accepted; no secret-key or origin override", () => {
  for (const change of [
    { projectUrl: "http://localhost" },
    { projectUrl: config.projectUrl + "/" },
    { publishableKey: "sb_secret_private_key" },
    { publishableKey: "unknown" },
  ])
    expect(() => createAccountHostProofVerifier({ ...config, ...change })).toThrow(
      "SETUP_REQUIRED",
    );
});
test("public key bounds match the bundled configuration and legacy anon keys remain supported", () => {
  for (const size of [16, 200, 256, 512])
    expect(() =>
      createAccountHostProofVerifier({
        ...config,
        publishableKey: "sb_publishable_" + "a".repeat(size),
      }),
    ).not.toThrow();
  for (const size of [15, 513])
    expect(() =>
      createAccountHostProofVerifier({
        ...config,
        publishableKey: "sb_publishable_" + "a".repeat(size),
      }),
    ).toThrow("SETUP_REQUIRED");
  for (const role of ["anon", "service_role"]) {
    const key =
      "eyJhbGciOiJIUzI1NiJ9." +
      Buffer.from(JSON.stringify({ role })).toString("base64url") +
      ".fixture";
    const make = () => createAccountHostProofVerifier({ ...config, publishableKey: key });
    if (role === "anon") expect(make).not.toThrow();
    else expect(make).toThrow("SETUP_REQUIRED");
  }
});
test("fixed service route and exact credential boundary, with terminal request abort", async () => {
  const fetcher = vi.fn(async () => Response.json(good()));
  const send = createAccountHostProofVerifier(config, fetcher);
  expect(await send(context, credential, new AbortController().signal)).toEqual(good());
  const [url, options] = fetcher.mock.calls[0]! as unknown as [string, RequestInit];
  expect(url).toBe(config.projectUrl + "/functions/v1/amble-account-access/consume");
  expect(options.redirect).toBe("error");
  expect(options.signal!.aborted).toBe(true);
  expect(JSON.parse(options.body as string)).toEqual(context);
  expect(options.headers).toEqual({
    apikey: config.publishableKey,
    "x-amble-account-proof": credential,
    // Previous-release (v0.1.11) backend reads the old spelling.
    "x-lyre-account-proof": credential,
    "Content-Type": "application/json",
  });
  expect(options.headers).not.toHaveProperty("Authorization");
});
test("already aborted lifetime does no network work", async () => {
  const fetcher = vi.fn(async () => Response.json(good()));
  const controller = new AbortController();
  controller.abort();
  await expect(
    createAccountHostProofVerifier(config, fetcher)(context, credential, controller.signal),
  ).rejects.toThrow("UNAVAILABLE");
  expect(fetcher).not.toHaveBeenCalled();
});
test.each(["mime", "header", "overflow", "json", "utf8", "redirect"])(
  "%s denial aborts underlying request and body",
  async (mode) => {
    let signal!: AbortSignal;
    let canceled = false;
    const fetcher: typeof fetch = async (_url, options) => {
      signal = options!.signal as AbortSignal;
      if (mode === "json")
        return new Response("{", { headers: { "content-type": "application/json" } });
      if (mode === "utf8")
        return new Response(new Uint8Array([0xc3, 0x28]), {
          headers: { "content-type": "application/json" },
        });
      const response = new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode("x".repeat(8193)));
          },
          cancel() {
            canceled = true;
          },
        }),
        {
          headers: {
            "content-type": mode === "mime" ? "text/plain" : "application/json",
            ...(mode === "header" ? { "content-length": "8193" } : {}),
          },
        },
      );
      if (mode === "redirect") Object.defineProperty(response, "redirected", { value: true });
      return response;
    };
    await expect(
      createAccountHostProofVerifier(config, fetcher)(
        context,
        credential,
        new AbortController().signal,
      ),
    ).rejects.toThrow("UNAVAILABLE");
    expect(signal.aborted).toBe(true);
    if (!["json", "utf8"].includes(mode)) expect(canceled).toBe(true);
  },
);
test("unknown success fields and upstream private errors never become authority", async () => {
  for (const response of [
    Response.json({ ...good(), role: "owner" }),
    Response.json({ code: "private upstream data" }, { status: 500 }),
  ])
    await expect(
      createAccountHostProofVerifier(config, async () => response)(
        context,
        credential,
        new AbortController().signal,
      ),
    ).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
  await expect(
    createAccountHostProofVerifier(config, async () =>
      Response.json({ code: "ACCOUNT_ACCESS_PROOF_INVALID" }, { status: 401 }),
    )(context, credential, new AbortController().signal),
  ).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
});
test("closing a request retires a late body even when native fetch ignores abort", async () => {
  let finish!: (response: Response) => void;
  let canceled = false;
  const controller = new AbortController();
  const fetcher: typeof fetch = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const promise = createAccountHostProofVerifier(config, fetcher)(
    context,
    credential,
    controller.signal,
  );
  const denied = expect(promise).rejects.toThrow("UNAVAILABLE");
  controller.abort();
  await denied;
  finish(
    new Response(
      new ReadableStream({
        cancel() {
          canceled = true;
        },
      }),
      { headers: { "content-type": "application/json" } },
    ),
  );
  await new Promise((resolve) => setImmediate(resolve));
  expect(canceled).toBe(true);
});
test("full HTTP deadline bounds stalled headers independently of native cancellation", async () => {
  vi.useFakeTimers();
  let signal!: AbortSignal;
  const promise = createAccountHostProofVerifier(config, async (_url, options) => {
    signal = options!.signal as AbortSignal;
    return new Promise<Response>(() => {});
  })(context, credential, new AbortController().signal);
  const denied = expect(promise).rejects.toThrow("UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(15000);
  await denied;
  expect(signal.aborted).toBe(true);
});

const session = {
  userId: "11111111-1111-4111-8111-111111111111",
  sessionId: "22222222-2222-4222-8222-222222222222",
};

test("account session verification uses the fixed RPC, forwards only a bounded bearer and returns identity", async () => {
  const fetcher = vi.fn(async () => Response.json(session));
  const token = "eyJhbGciOiJIUzI1NiJ9.fixture.signature";
  expect(
    await createAccountSessionVerifier(config, fetcher)(token, new AbortController().signal),
  ).toEqual(session);
  const [url, options] = fetcher.mock.calls[0]! as unknown as [string, RequestInit];
  expect(url).toBe(config.projectUrl + "/rest/v1/rpc/lyre_account_access_context");
  expect(options.redirect).toBe("error");
  expect(JSON.parse(options.body as string)).toEqual({});
  expect(options.headers).toEqual({
    apikey: config.publishableKey,
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  });
});

test("account session verification rejects malformed tokens without network work", async () => {
  const fetcher = vi.fn(async () => Response.json(session));
  const verify = createAccountSessionVerifier(config, fetcher);
  for (const token of ["short", "with space", "with/slash", "x".repeat(8193)])
    await expect(verify(token, new AbortController().signal)).rejects.toThrow(
      "ACCOUNT_AUTH_REQUIRED",
    );
  expect(fetcher).not.toHaveBeenCalled();
});

test("account session verification denies non-identity responses and maps the fixed auth code", async () => {
  await expect(
    createAccountSessionVerifier(config, async () =>
      Response.json({ ...session, userId: "not-a-uuid" }),
    )(credential, new AbortController().signal),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(
    createAccountSessionVerifier(config, async () =>
      Response.json({ message: "ACCOUNT_AUTH_REQUIRED" }, { status: 401 }),
    )(credential, new AbortController().signal),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
