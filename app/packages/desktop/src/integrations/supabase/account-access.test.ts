import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { createAccountHostProofIssuer } from "./account-access.js";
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
const credential = "private-account-access-token".repeat(2);
const good = () => ({ proof: "ab".repeat(32), expiresAt: "2030-01-01T00:00:00Z" });
afterEach(() => vi.useRealTimers());
test("only trusted hosted public config is accepted; no secret-key or origin override", () => {
  for (const change of [
    { projectUrl: "http://localhost" },
    { projectUrl: config.projectUrl + "/" },
    { publishableKey: "sb_secret_private_key" },
    { publishableKey: "unknown" },
  ])
    expect(() => createAccountHostProofIssuer({ ...config, ...change })).toThrow("SETUP_REQUIRED");
});
test("public key bounds match the bundled configuration and legacy anon keys remain supported", () => {
  for (const size of [16, 200, 256, 512])
    expect(() =>
      createAccountHostProofIssuer({
        ...config,
        publishableKey: "sb_publishable_" + "a".repeat(size),
      }),
    ).not.toThrow();
  for (const size of [15, 513])
    expect(() =>
      createAccountHostProofIssuer({
        ...config,
        publishableKey: "sb_publishable_" + "a".repeat(size),
      }),
    ).toThrow("SETUP_REQUIRED");
  for (const role of ["anon", "service_role"]) {
    const key =
      "eyJhbGciOiJIUzI1NiJ9." +
      Buffer.from(JSON.stringify({ role })).toString("base64url") +
      ".fixture";
    const make = () => createAccountHostProofIssuer({ ...config, publishableKey: key });
    if (role === "anon") expect(make).not.toThrow();
    else expect(make).toThrow("SETUP_REQUIRED");
  }
});
test("issue uses the authenticated RPC first with a locally minted proof and hash", async () => {
  const expiresAt = new Date(Date.now() + 300_000).toISOString();
  const requests: Array<[string, RequestInit]> = [];
  const fetcher: typeof fetch = async (url, options) => {
    requests.push([String(url), options!]);
    return Response.json({ expiresAt });
  };
  const send = createAccountHostProofIssuer(config, fetcher);
  const issued = await send(context, credential, new AbortController().signal);
  expect(issued.proof).toMatch(/^[a-f0-9]{64}$/);
  expect(issued.expiresAt).toBe(expiresAt);
  const [url, options] = requests[0]!;
  expect(url).toBe(config.projectUrl + "/rest/v1/rpc/amble_account_access_issue");
  expect(options.redirect).toBe("error");
  expect(options.signal!.aborted).toBe(true);
  const body = JSON.parse(options.body as string) as {
    p_context: unknown;
    p_proof_hash: string;
  };
  expect(body.p_context).toEqual(context);
  expect(body.p_proof_hash).toBe(createHash("sha256").update(issued.proof).digest("hex"));
  expect(options.headers).toEqual({
    apikey: config.publishableKey,
    Authorization: "Bearer " + credential,
    "Content-Type": "application/json",
  });
});
test("a missing issue RPC falls back to the fixed Edge route once and re-probes later", async () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: "PGRST202" }, { status: 404 }))
      .mockImplementation(async () => Response.json(good()));
    const send = createAccountHostProofIssuer(config, fetcher);
    expect(await send(context, credential, new AbortController().signal)).toEqual(good());
    expect(await send(context, credential, new AbortController().signal)).toEqual(good());
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      config.projectUrl + "/rest/v1/rpc/amble_account_access_issue",
      config.projectUrl + "/functions/v1/amble-account-access/issue",
      config.projectUrl + "/functions/v1/amble-account-access/issue",
    ]);
    const [url, options] = fetcher.mock.calls[1]! as unknown as [string, RequestInit];
    expect(url).toBe(config.projectUrl + "/functions/v1/amble-account-access/issue");
    expect(JSON.parse(options.body as string)).toEqual(context);
    expect(options.signal!.aborted).toBe(true);
    vi.setSystemTime(Date.now() + 31 * 60_000);
    await send(context, credential, new AbortController().signal).catch(() => undefined);
    expect(fetcher.mock.calls.at(-1)![0]).toBe(
      config.projectUrl + "/rest/v1/rpc/amble_account_access_issue",
    );
  } finally {
    vi.useRealTimers();
  }
});
test("a database denial is final and never becomes an Edge retry", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ denied: "auth" }));
  await expect(
    createAccountHostProofIssuer(config, fetcher)(
      context,
      credential,
      new AbortController().signal,
    ),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fetcher).toHaveBeenCalledTimes(1);
  for (const [denied, code] of [
    ["rate", "ACCOUNT_ACCESS_BUSY"],
    ["proof", "ACCOUNT_ACCESS_PROOF_INVALID"],
    ["request", "ACCOUNT_ACCESS_REQUEST_INVALID"],
  ] as const) {
    const rejected = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ denied }));
    await expect(
      createAccountHostProofIssuer(config, rejected)(
        context,
        credential,
        new AbortController().signal,
      ),
    ).rejects.toThrow(code);
    expect(rejected).toHaveBeenCalledTimes(1);
  }
});
test("the RPC expiry must be live and inside the ten-minute proof bound", async () => {
  for (const expiresAt of [
    new Date(Date.now() - 1).toISOString(),
    new Date(Date.now() + 900_000).toISOString(),
  ]) {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ expiresAt }));
    await expect(
      createAccountHostProofIssuer(config, fetcher)(
        context,
        credential,
        new AbortController().signal,
      ),
    ).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
    expect(fetcher).toHaveBeenCalledTimes(1);
  }
});
test("already aborted lifetime does no network work", async () => {
  const fetcher = vi.fn(async () => Response.json(good()));
  const controller = new AbortController();
  controller.abort();
  await expect(
    createAccountHostProofIssuer(config, fetcher)(context, credential, controller.signal),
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
      createAccountHostProofIssuer(config, fetcher)(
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
      createAccountHostProofIssuer(config, async () => response)(
        context,
        credential,
        new AbortController().signal,
      ),
    ).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
  await expect(
    createAccountHostProofIssuer(config, async () =>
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
  const promise = createAccountHostProofIssuer(config, fetcher)(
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
  const promise = createAccountHostProofIssuer(config, async (_url, options) => {
    signal = options!.signal as AbortSignal;
    return new Promise<Response>(() => {});
  })(context, credential, new AbortController().signal);
  const denied = expect(promise).rejects.toThrow("UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(15000);
  await denied;
  expect(signal.aborted).toBe(true);
});
