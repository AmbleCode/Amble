import { expect, test } from "vitest";
import {
  HOST_ACCOUNT_AUTH_REQUIRED,
  HOST_ACCOUNT_REQUEST_INVALID,
  HOST_ACCOUNT_SETUP_REQUIRED,
  HOST_ACCOUNT_UNAVAILABLE,
  createHostAccountClient,
} from "./host-account.js";

const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_fixture_public_key_1234",
  email: "host@example.com",
  password: "fixture-password",
};
const NOW = Date.parse("2026-06-01T00:00:00.000Z");
const now = () => NOW;
const tokens = () => ({
  access_token: "a".repeat(24),
  // A short opaque refresh token, as Supabase issues in practice (12 chars).
  refresh_token: "b".repeat(12),
  expires_in: 3600,
  user: { id: "11111111-1111-4111-8111-111111111111" },
});
const paid = () => ({
  tier: "premium",
  serverLimit: 1,
  expiresAt: new Date(NOW + 90_000).toISOString(),
  membershipExpiresAt: new Date(NOW + 300_000).toISOString(),
});

test("only strict public configuration plus a bounded credential is accepted", () => {
  for (const change of [
    { projectUrl: "http://localhost" },
    { publishableKey: "sb_secret_private_key" },
    { email: "not-an-email" },
    { email: `${"a".repeat(100_000)}@invalid` },
    { password: "" },
  ])
    expect(() => createHostAccountClient({ ...config, ...change }, undefined, now)).toThrow(
      HOST_ACCOUNT_SETUP_REQUIRED,
    );
});

test("password sign-in targets the fixed Auth route and keeps the token bounded", async () => {
  const fetcher = async () => Response.json(tokens());
  const client = createHostAccountClient(config, fetcher, now);
  await expect(client.signIn()).resolves.toEqual({
    access: "a".repeat(24),
    refresh: "b".repeat(12),
    accessExpiresAt: NOW + 3_600_000,
    subject: "11111111-1111-4111-8111-111111111111",
  });
});

test("password sign-in distinguishes rejection from transport failure", async () => {
  const client = (fetcher: typeof fetch) => createHostAccountClient(config, fetcher, now);
  await expect(client(async () => Response.json({}, { status: 400 })).signIn()).rejects.toThrow(
    HOST_ACCOUNT_AUTH_REQUIRED,
  );
  await expect(
    client(async () => new Response("not json", { status: 500 })).signIn(),
  ).rejects.toThrow(HOST_ACCOUNT_UNAVAILABLE);
});

test("claim posts the host identity over the verified RPC with the account bearer", async () => {
  const fetcher = async () => Response.json(paid());
  const client = createHostAccountClient(config, fetcher, now);
  await expect(client.claim("a".repeat(24), "host-uuid", "claim")).resolves.toEqual({
    tier: "premium",
    expiresAt: paid().expiresAt,
    membershipExpiresAt: paid().membershipExpiresAt,
  });
});

test("a pro tier alias is returned as ai", async () => {
  const client = createHostAccountClient(
    config,
    async () => Response.json({ ...paid(), tier: "pro" }),
    now,
  );
  await expect(client.claim("a".repeat(24), "host-uuid", "claim")).resolves.toEqual({
    tier: "ai",
    expiresAt: paid().expiresAt,
    membershipExpiresAt: paid().membershipExpiresAt,
  });
});

test("a Free plan is returned as Free without pretending to be paid", async () => {
  const client = createHostAccountClient(
    config,
    async () => Response.json({ tier: "free", serverLimit: 1, expiresAt: paid().expiresAt }),
    now,
  );
  await expect(client.claim("a".repeat(24), "host-uuid", "heartbeat")).resolves.toEqual({
    tier: "free",
    expiresAt: paid().expiresAt,
    membershipExpiresAt: null,
  });
});

test.each([90_000, 600_000, 720_000])(
  "a %i ms lease (previous and current service lengths) is accepted",
  async (ahead) => {
    const claimed = await createHostAccountClient(
      config,
      async () => Response.json({ ...paid(), expiresAt: new Date(NOW + ahead).toISOString() }),
      now,
    ).claim("a".repeat(24), "host-uuid", "claim");
    expect(Date.parse(claimed.expiresAt)).toBe(NOW + ahead);
  },
);

test("a lease outside the twelve-minute window or a lapsed membership fails closed", async () => {
  const client = (body: unknown) =>
    createHostAccountClient(config, async () => Response.json(body), now);
  await expect(
    client({ ...paid(), expiresAt: new Date(NOW + 721_000).toISOString() }).claim(
      "a".repeat(24),
      "host-uuid",
      "claim",
    ),
  ).rejects.toThrow(HOST_ACCOUNT_REQUEST_INVALID);
  await expect(
    client({ ...paid(), membershipExpiresAt: new Date(NOW - 1).toISOString() }).claim(
      "a".repeat(24),
      "host-uuid",
      "claim",
    ),
  ).rejects.toThrow(HOST_ACCOUNT_REQUEST_INVALID);
});

test("claim prefers v2, falls back only on a 404 and caches the miss for 30 minutes", async () => {
  let clock = NOW;
  const urls: string[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    urls.push(String(input).split("/rpc/")[1]!);
    return String(input).endsWith("_v2")
      ? Response.json({}, { status: 404 })
      : Response.json({
          ...paid(),
          expiresAt: new Date(clock + 90_000).toISOString(),
          membershipExpiresAt: new Date(clock + 300_000).toISOString(),
        });
  });
  const client = createHostAccountClient(config, fetcher as unknown as typeof fetch, () => clock);
  await client.claim("a".repeat(24), "host-uuid", "claim");
  await client.claim("a".repeat(24), "host-uuid", "heartbeat");
  expect(urls).toEqual([
    "lyre_server_connection_v2",
    "lyre_server_connection",
    "lyre_server_connection",
  ]);
  clock += 31 * 60_000;
  urls.length = 0;
  await client.claim("a".repeat(24), "host-uuid", "heartbeat");
  expect(urls).toEqual(["lyre_server_connection_v2", "lyre_server_connection"]);
});

test("a v2 refusal is never retried against the original name", async () => {
  const fetcher = vi.fn(async () => Response.json({}, { status: 403 }));
  const client = createHostAccountClient(config, fetcher as unknown as typeof fetch, now);
  await expect(client.claim("a".repeat(24), "host-uuid", "claim")).rejects.toThrow(
    HOST_ACCOUNT_AUTH_REQUIRED,
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});
