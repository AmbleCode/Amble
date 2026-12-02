import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { createManagedVoiceTransport } from "./managed-voice.js";

const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_fixture_public_key_1234",
};
const hostId = "11111111-1111-4111-8111-111111111111";
const credential = "private-account-access-token".repeat(2);
const signal = () => new AbortController().signal;
const now = () => Date.now();

function state(overrides: Record<string, unknown> = {}) {
  const expiresAt = new Date(now() + 300_000).toISOString();
  return {
    tier: "free",
    remainingMs: 300_000,
    dailyLimitMs: 300_000,
    dailyRemainingMs: 300_000,
    resetAt: new Date(now() + 3_600_000).toISOString(),
    expiresAt,
    maxAudioMs: 120_000,
    ...overrides,
  };
}
afterEach(() => vi.useRealTimers());

test("voice issue mints the credential locally and uses the authenticated RPC", async () => {
  const calls: Array<[string, RequestInit]> = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push([String(url), options!]);
    return Response.json(state());
  };
  const transport = createManagedVoiceTransport(config, fetcher);
  const lease = await transport.issue(hostId, credential, signal());
  expect(lease.token).toMatch(/^lv1_[a-f0-9]{64}$/);
  expect(lease.hostId).toBe(hostId);
  expect(lease.tier).toBe("free");
  expect(lease.allowed).toBe(true);
  const [url, options] = calls[0]!;
  expect(url).toBe(config.projectUrl + "/rest/v1/rpc/lyre_voice_issue");
  const body = JSON.parse(options.body as string) as {
    p_host_id: string;
    p_lease_id: string;
    p_token_hash: string;
  };
  expect(body.p_host_id).toBe(hostId);
  expect(body.p_lease_id).toBe(lease.leaseId);
  expect(body.p_token_hash).toBe(createHash("sha256").update(lease.token).digest("hex"));
  expect(options.signal!.aborted).toBe(true);
});
test("a missing voice RPC falls back to the Edge lease route and re-probes later", async () => {
  vi.useFakeTimers();
  try {
    const leaseId = "22222222-2222-4222-8222-222222222222";
    const edge = {
      tier: "free",
      remainingMs: 0,
      resetAt: state().resetAt,
      expiresAt: state().expiresAt,
      maxAudioMs: 120_000,
      allowed: false,
      leaseId,
      hostId,
      token: "lv1_" + "a".repeat(64),
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: "PGRST202" }, { status: 404 }))
      .mockImplementation(async () => Response.json(edge));
    const transport = createManagedVoiceTransport(config, fetcher);
    expect((await transport.issue(hostId, credential, signal())).leaseId).toBe(leaseId);
    expect((await transport.issue(hostId, credential, signal())).leaseId).toBe(leaseId);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      config.projectUrl + "/rest/v1/rpc/lyre_voice_issue",
      config.projectUrl + "/functions/v1/amble-voice/lease",
      config.projectUrl + "/functions/v1/amble-voice/lease",
    ]);
    vi.setSystemTime(Date.now() + 31 * 60_000);
    fetcher.mockImplementationOnce(async () => Response.json(state()));
    await transport.issue(hostId, credential, signal());
    expect(fetcher.mock.calls.at(-1)![0]).toBe(config.projectUrl + "/rest/v1/rpc/lyre_voice_issue");
  } finally {
    vi.useRealTimers();
  }
});
test("a voice denial is final and maps to the existing public code", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ denied: "quota" }));
  await expect(
    createManagedVoiceTransport(config, fetcher).issue(hostId, credential, signal()),
  ).rejects.toThrow("VOICE_QUOTA_EXHAUSTED");
  expect(fetcher).toHaveBeenCalledTimes(1);
  const rejected = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ denied: "host" }));
  await expect(
    createManagedVoiceTransport(config, rejected).issue(hostId, credential, signal()),
  ).rejects.toThrow("VOICE_HOST_REQUIRED");
});
test("revoke uses the authenticated RPC and rejects a non-revoked result", async () => {
  const leaseId = "33333333-3333-4333-8333-333333333333";
  const calls: Array<[string, RequestInit]> = [];
  const transport = createManagedVoiceTransport(config, async (url, options) => {
    calls.push([String(url), options!]);
    return Response.json({ revoked: true });
  });
  await transport.revoke(leaseId, credential, signal());
  expect(calls[0]![0]).toBe(config.projectUrl + "/rest/v1/rpc/lyre_voice_revoke");
  expect(JSON.parse(calls[0]![1].body as string)).toEqual({ p_lease_id: leaseId });
  await expect(
    createManagedVoiceTransport(config, async () => Response.json({ revoked: false })).revoke(
      leaseId,
      credential,
      signal(),
    ),
  ).rejects.toThrow("VOICE_UNAVAILABLE");
});
test("the account bearer is required and a lease credential is never accepted here", async () => {
  const fetcher = vi.fn<typeof fetch>();
  for (const token of ["short", "lv1_" + "a".repeat(64)]) {
    await expect(
      createManagedVoiceTransport(config, fetcher).issue(hostId, token, signal()),
    ).rejects.toThrow("VOICE_AUTH_REQUIRED");
  }
  expect(fetcher).not.toHaveBeenCalled();
});
