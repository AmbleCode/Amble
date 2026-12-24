import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { createHostDirectoryTransport } from "./host-directory.js";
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
const registration = {
  context,
  bindingProofHash: "cd".repeat(32),
  offer: {
    serverId: context.hostId,
    daemonPublicKeyB64: context.daemonPublicKeyB64,
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  },
};
const packet = {
  challengeId: "ef".repeat(32),
  ephemeralPublicKeyB64: Buffer.alloc(32, 8).toString("base64"),
  sealedB64: "A".repeat(56),
  expiresAt: "2030-01-01T00:00:00Z",
};
const response = { challengeId: packet.challengeId, response: "aa".repeat(32) };
const lease = { leaseId: packet.challengeId, expiresAt: packet.expiresAt };
const credential = "private-account-access-token".repeat(2);
const signal = () => new AbortController().signal;
afterEach(() => vi.useRealTimers());

test("missing older read RPC is cached but authorization and rate denials never fall back", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ code: "PGRST202" }, { status: 404 }))
    .mockImplementation(async () => Response.json({ entries: [] }));
  const service = createHostDirectoryTransport(config, fetcher);
  await service.list(credential, signal());
  await service.list(credential, signal());
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    config.projectUrl + "/rest/v1/rpc/amble_host_directory_list",
    config.projectUrl + "/functions/v1/amble-host-directory/list",
    config.projectUrl + "/functions/v1/amble-host-directory/list",
  ]);
  for (const status of [401, 403, 429, 500, 404]) {
    const rejected = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ code: "ACCOUNT_AUTH_REQUIRED" }, { status }));
    await expect(
      createHostDirectoryTransport(config, rejected).list(credential, signal()),
    ).rejects.toThrow();
    expect(rejected).toHaveBeenCalledTimes(1);
  }
});

test("fixed hosted configuration preserves public-key bounds and legacy anon support", () => {
  for (const size of [16, 512])
    expect(() =>
      createHostDirectoryTransport({
        ...config,
        publishableKey: "sb_publishable_" + "a".repeat(size),
      }),
    ).not.toThrow();
  for (const change of [
    { projectUrl: "http://localhost" },
    { projectUrl: config.projectUrl + "/" },
    { publishableKey: "sb_secret_private" },
    ...[15, 513].map((n) => ({ publishableKey: "sb_publishable_" + "a".repeat(n) })),
  ])
    expect(() => createHostDirectoryTransport({ ...config, ...change })).toThrow("SETUP_REQUIRED");
  for (const role of ["anon", "service_role"]) {
    const publishableKey =
      "eyJhbGciOiJIUzI1NiJ9." +
      Buffer.from(JSON.stringify({ role })).toString("base64url") +
      ".fixture";
    const make = () => createHostDirectoryTransport({ ...config, publishableKey });
    if (role === "anon") expect(make).not.toThrow();
    else expect(make).toThrow("SETUP_REQUIRED");
  }
});
test("all operations use fixed authenticated paths, exact bodies and terminal abort", async () => {
  const calls: Array<[string, RequestInit]> = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push([String(url), options!]);
    if (
      String(url).endsWith("/rpc/amble_host_directory_commit") ||
      String(url).endsWith("/rpc/amble_host_directory_withdraw")
    )
      return Response.json({ code: "PGRST202" }, { status: 404 });
    if (String(url).endsWith("/rpc/amble_host_directory_list"))
      return Response.json({ entries: [{ ...lease, offer: registration.offer }] });
    if (String(url).endsWith("/begin")) return Response.json(packet);
    if (String(url).endsWith("/commit")) return Response.json(lease);
    if (String(url).endsWith("/withdraw")) return Response.json({ withdrawn: true });
    return Response.json({ entries: [] });
  };
  const service = createHostDirectoryTransport(config, fetcher);
  expect(await service.begin(registration, credential, signal())).toEqual(packet);
  expect(await service.commit(response, credential, signal())).toEqual(lease);
  await service.withdraw({ leaseId: lease.leaseId }, credential, signal());
  expect(await service.list(credential, signal())).toEqual({
    entries: [{ ...lease, offer: registration.offer }],
  });
  expect(calls.map(([url]) => url)).toEqual([
    config.projectUrl + "/functions/v1/amble-host-directory/begin",
    config.projectUrl + "/rest/v1/rpc/amble_host_directory_commit",
    config.projectUrl + "/functions/v1/amble-host-directory/commit",
    config.projectUrl + "/functions/v1/amble-host-directory/withdraw",
    config.projectUrl + "/rest/v1/rpc/amble_host_directory_list",
  ]);
  const bodies = [registration, parsedCommitBody(), response, { leaseId: lease.leaseId }, {}];
  for (const [index, [, options]] of calls.entries()) {
    expect(options).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: {
        apikey: config.publishableKey,
        Authorization: "Bearer " + credential,
        "Content-Type": "application/json",
      },
    });
    expect(options.signal!.aborted).toBe(true);
    expect(JSON.parse(options.body as string)).toEqual(bodies[index]);
    expect(options.body).not.toContain(credential);
  }
});
function parsedCommitBody() {
  return {
    p_challenge_id: response.challengeId,
    p_response_hash: createHash("sha256").update(response.response).digest("hex"),
  };
}
test("commit and withdraw use the authenticated RPC when it exists", async () => {
  const calls: Array<[string, RequestInit]> = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push([String(url), options!]);
    if (String(url).endsWith("/rpc/amble_host_directory_commit")) return Response.json(lease);
    if (String(url).endsWith("/rpc/amble_host_directory_withdraw"))
      return Response.json({ withdrawn: true });
    return Response.json({ code: "unexpected" }, { status: 500 });
  };
  const service = createHostDirectoryTransport(config, fetcher);
  expect(await service.commit(response, credential, signal())).toEqual(lease);
  await service.withdraw({ leaseId: lease.leaseId }, credential, signal());
  expect(calls.map(([url]) => url)).toEqual([
    config.projectUrl + "/rest/v1/rpc/amble_host_directory_commit",
    config.projectUrl + "/rest/v1/rpc/amble_host_directory_withdraw",
  ]);
  expect(JSON.parse(calls[0]![1].body as string)).toEqual(parsedCommitBody());
  expect(JSON.parse(calls[1]![1].body as string)).toEqual({
    p_lease_id: lease.leaseId,
  });
});
test("an RPC denial is final and never becomes an Edge retry", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ denied: "proof" }));
  await expect(
    createHostDirectoryTransport(config, fetcher).commit(response, credential, signal()),
  ).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
  expect(fetcher).toHaveBeenCalledTimes(1);
  const rejected = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ denied: "rate" }));
  await expect(
    createHostDirectoryTransport(config, rejected).withdraw(
      { leaseId: lease.leaseId },
      credential,
      signal(),
    ),
  ).rejects.toThrow("ACCOUNT_ACCESS_BUSY");
  expect(rejected).toHaveBeenCalledTimes(1);
});
test("invalid authority fields, host/key substitution and pre-aborted lifetimes do no network work", async () => {
  const fetcher = vi.fn<typeof fetch>();
  const service = createHostDirectoryTransport(config, fetcher);
  for (const input of [
    { ...registration, role: "owner" },
    { ...registration, offer: { ...registration.offer, serverId: "other-host" } },
    {
      ...registration,
      offer: { ...registration.offer, daemonPublicKeyB64: packet.ephemeralPublicKeyB64 },
    },
  ])
    await expect(service.begin(input, credential, signal())).rejects.toThrow("REQUEST_INVALID");
  await expect(
    service.commit({ ...response, challengeId: "no" }, credential, signal()),
  ).rejects.toThrow("REQUEST_INVALID");
  await expect(service.withdraw({ leaseId: "no" }, credential, signal())).rejects.toThrow(
    "REQUEST_INVALID",
  );
  await expect(service.list("bad", signal())).rejects.toThrow("AUTH_REQUIRED");
  const abort = new AbortController();
  abort.abort();
  await expect(service.begin(registration, credential, abort.signal)).rejects.toThrow(
    "UNAVAILABLE",
  );
  expect(fetcher).not.toHaveBeenCalled();
});
test.each(["mime", "header", "overflow", "json", "utf8", "redirect", "origin"])(
  "%s denial aborts native transport and unfinished bodies",
  async (mode) => {
    let requestSignal!: AbortSignal,
      canceled = false;
    const fetcher: typeof fetch = async (_url, options) => {
      requestSignal = options!.signal as AbortSignal;
      if (mode === "json")
        return new Response("{", { headers: { "content-type": "application/json" } });
      if (mode === "utf8")
        return new Response(new Uint8Array([0xc3, 0x28]), {
          headers: { "content-type": "application/json" },
        });
      const result = new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode("x".repeat(32769)));
          },
          cancel() {
            canceled = true;
          },
        }),
        {
          headers: {
            "content-type": mode === "mime" ? "text/plain" : "application/json",
            ...(mode === "header" ? { "content-length": "32769" } : {}),
          },
        },
      );
      if (mode === "redirect") Object.defineProperty(result, "redirected", { value: true });
      if (mode === "origin")
        Object.defineProperty(result, "url", { value: "https://untrusted.example/secret" });
      return result;
    };
    await expect(
      createHostDirectoryTransport(config, fetcher).list(credential, signal()),
    ).rejects.toThrow("UNAVAILABLE");
    expect(requestSignal.aborted).toBe(true);
    if (!["json", "utf8"].includes(mode)) expect(canceled).toBe(true);
  },
);
test("strict success schemas reject authority, duplicate host pairs and substituted leases", async () => {
  for (const entries of [
    [{ ...lease, offer: registration.offer, role: "owner" }],
    [
      { ...lease, offer: registration.offer },
      { ...lease, offer: registration.offer },
    ],
  ])
    await expect(
      createHostDirectoryTransport(config, async () => Response.json({ entries })).list(
        credential,
        signal(),
      ),
    ).rejects.toThrow("UNAVAILABLE");
  await expect(
    createHostDirectoryTransport(config, async () =>
      Response.json({ ...packet, proof: "private" }),
    ).begin(registration, credential, signal()),
  ).rejects.toThrow("UNAVAILABLE");
  await expect(
    createHostDirectoryTransport(config, async () =>
      Response.json({ ...lease, leaseId: "ff".repeat(32) }),
    ).commit(response, credential, signal()),
  ).rejects.toThrow("UNAVAILABLE");
  for (const result of [{ withdrawn: false }, { withdrawn: true, role: "owner" }])
    await expect(
      createHostDirectoryTransport(config, async () => Response.json(result)).withdraw(
        { leaseId: lease.leaseId },
        credential,
        signal(),
      ),
    ).rejects.toThrow("UNAVAILABLE");
});
test("safe service diagnostics remain bounded and private upstream details are discarded", async () => {
  for (const [code, expected] of [
    ["ACCOUNT_ACCESS_PROOF_INVALID", "ACCOUNT_ACCESS_PROOF_INVALID"],
    ["private upstream data", "ACCOUNT_ACCESS_UNAVAILABLE"],
  ])
    await expect(
      createHostDirectoryTransport(config, async () =>
        Response.json({ code }, { status: 401 }),
      ).list(credential, signal()),
    ).rejects.toThrow(expected);
});
test("late fetch completion after cancellation cancels its body", async () => {
  let finish!: (result: Response) => void,
    canceled = false;
  const abort = new AbortController();
  const promise = createHostDirectoryTransport(
    config,
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  ).list(credential, abort.signal);
  const denied = expect(promise).rejects.toThrow("UNAVAILABLE");
  abort.abort();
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
test("whole-request deadline bounds stalled headers without relying on native cancellation", async () => {
  vi.useFakeTimers();
  let requestSignal!: AbortSignal;
  const promise = createHostDirectoryTransport(config, async (_url, options) => {
    requestSignal = options!.signal as AbortSignal;
    return new Promise<Response>(() => {});
  }).list(credential, signal());
  const denied = expect(promise).rejects.toThrow("UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(15000);
  await denied;
  expect(requestSignal.aborted).toBe(true);
});
