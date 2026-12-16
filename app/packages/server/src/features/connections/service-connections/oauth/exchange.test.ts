import { describe, expect, it, vi } from "vitest";
import { exchangeOAuthToken } from "./exchange.js";
import { OAUTH_SERVICES } from "../catalog.js";

describe("bounded OAuth token exchange", () => {
  const base = {
    service: OAUTH_SERVICES[0],
    client: { clientId: "test" },
    grant: {
      code: "test-code",
      verifier: "test-verifier",
      redirectUri: "http://127.0.0.1:12345/oauth/callback",
    },
    now: Date.now(),
  };
  it.each([
    () => new Response("private-provider-error-and-token", { status: 401 }),
    () => new Response("x".repeat(65537)),
    () => Response.json({ access_token: "secret", expires_in: 3600, token_type: "not-Bearer" }),
    () =>
      Response.json({
        access_token: "secret",
        expires_in: 3600,
        token_type: "Bearer",
        scope: "unrelated",
      }),
  ])(
    "rejects provider errors and malformed/oversized tokens without reflecting their content",
    async (response) => {
      await expect(
        exchangeOAuthToken({
          ...base,
          signal: new AbortController().signal,
          fetchImpl: vi.fn(async () => response()),
        }),
      ).rejects.toThrow(/^CONNECTIONS_OAUTH_FAILED$/);
    },
  );
  const idToken = (claims: unknown) =>
    `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
  it.each<[string, unknown, string | undefined]>([
    ["Google's email claim", idToken({ email: "sam@example.com" }), "sam@example.com"],
    [
      "Microsoft's preferred_username",
      idToken({ preferred_username: "sam@work.example" }),
      "sam@work.example",
    ],
    ["no ID token", undefined, undefined],
    ["a token with neither claim", idToken({ sub: "123" }), undefined],
    ["a garbled token", "not-a-jwt", undefined],
    ["a non-string token", 42, undefined],
    ["an address with control characters", idToken({ email: "sam\n@example.com" }), undefined],
    ["an oversized address", idToken({ email: "a".repeat(300) }), undefined],
  ])("labels the account from %s", async (_name, value, expected) => {
    const credential = await exchangeOAuthToken({
      ...base,
      signal: new AbortController().signal,
      fetchImpl: vi.fn(async () =>
        Response.json({
          access_token: "secret",
          expires_in: 3600,
          token_type: "Bearer",
          ...(value === undefined ? {} : { id_token: value }),
        }),
      ),
    });
    expect(credential.accountLabel).toBe(expected);
    expect(credential.accessToken).toBe("secret");
  });
  it("makes no provider request for an already aborted operation", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(
      exchangeOAuthToken({ ...base, signal: controller.signal, fetchImpl }),
    ).rejects.toThrow("CONNECTIONS_OAUTH_FAILED");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
