import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAccessTokenProvider } from "./refresh.js";
import { createOAuthCredentialStore } from "./storage.js";

const homes: string[] = [];
function home(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-refresh-"));
  homes.push(directory);
  return directory;
}
afterEach(() => {
  for (const directory of homes.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const NOW = 1_700_000_000_000;
const clients = () => ({ google: { clientId: "test-client" } });

describe("OAuth access token refresh", () => {
  it("exchanges an expired refresh token and stores the rotated values", async () => {
    const store = createOAuthCredentialStore(home());
    store.write("gmail", {
      accessToken: "old-access",
      refreshToken: "refresh-1",
      expiresAt: NOW - 1000,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const fetchImpl = vi.fn(async () =>
      Response.json({ access_token: "new-access", expires_in: 3600, refresh_token: "refresh-2" }),
    );
    const provider = createAccessTokenProvider({
      store,
      clients,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => NOW,
    });

    await expect(provider.getAccessToken("gmail")).resolves.toEqual({
      status: "ok",
      accessToken: "new-access",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(store.read("gmail")).toMatchObject({
      accessToken: "new-access",
      refreshToken: "refresh-2",
      expiresAt: NOW + 3_600_000,
    });
  });

  it("reuses a token that is not close to expiry without a provider call", async () => {
    const store = createOAuthCredentialStore(home());
    store.write("gmail", {
      accessToken: "fresh-access",
      refreshToken: "refresh-1",
      expiresAt: NOW + 3_600_000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const fetchImpl = vi.fn();
    const provider = createAccessTokenProvider({
      store,
      clients,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => NOW,
    });

    await expect(provider.getAccessToken("gmail")).resolves.toEqual({
      status: "ok",
      accessToken: "fresh-access",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports not_connected without a stored credential", async () => {
    const provider = createAccessTokenProvider({
      store: createOAuthCredentialStore(home()),
      clients,
      fetchImpl: (() => Promise.reject(new Error("no call"))) as unknown as typeof fetch,
      now: () => NOW,
    });
    await expect(provider.getAccessToken("gmail")).resolves.toEqual({
      status: "error",
      code: "not_connected",
    });
  });

  it("does not restore a credential that was disconnected while its refresh was in flight", async () => {
    const store = createOAuthCredentialStore(home());
    store.write("gmail", {
      accessToken: "old-access",
      refreshToken: "refresh-1",
      expiresAt: NOW - 1000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const fetchImpl = vi.fn(async () => {
      store.remove("gmail");
      return Response.json({ access_token: "new-access", expires_in: 3600 });
    });
    const provider = createAccessTokenProvider({
      store,
      clients,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => NOW,
    });

    await expect(provider.getAccessToken("gmail")).resolves.toEqual({
      status: "error",
      code: "not_connected",
    });
    expect(store.read("gmail")).toBeNull();
  });

  it("keeps a new sign-in that landed while an older refresh was in flight", async () => {
    const store = createOAuthCredentialStore(home());
    store.write("gmail", {
      accessToken: "old-access",
      refreshToken: "refresh-1",
      expiresAt: NOW - 1000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const replacement = {
      accessToken: "other-access",
      refreshToken: "other-refresh",
      expiresAt: NOW + 3_600_000,
      scopes: [],
      connectedAt: "2026-10-31T13:00:00.000Z",
    };
    const fetchImpl = vi.fn(async () => {
      store.write("gmail", replacement);
      return Response.json({ access_token: "stale-access", expires_in: 3600 });
    });
    const provider = createAccessTokenProvider({
      store,
      clients,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => NOW,
    });

    await expect(provider.getAccessToken("gmail")).resolves.toEqual({
      status: "ok",
      accessToken: "other-access",
    });
    expect(store.read("gmail")).toEqual(replacement);
  });

  it("reports needs_reauth on a rejected refresh and keeps the stored values", async () => {
    const store = createOAuthCredentialStore(home());
    store.write("gmail", {
      accessToken: "old-access",
      refreshToken: "refresh-1",
      expiresAt: NOW - 1000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const provider = createAccessTokenProvider({
      store,
      clients,
      fetchImpl: (async () =>
        Response.json({ error: "invalid_grant" }, { status: 400 })) as unknown as typeof fetch,
      now: () => NOW,
    });

    await expect(provider.getAccessToken("gmail")).resolves.toEqual({
      status: "error",
      code: "needs_reauth",
    });
    expect(store.read("gmail")).toMatchObject({ accessToken: "old-access" });
  });

  const json = (status: number, error: string) => async () => Response.json({ error }, { status });
  it.each<[string, string, () => Promise<Response>]>([
    ["a dropped connection", "failed", () => Promise.reject(new TypeError("fetch failed"))],
    ["a timeout", "failed", () => Promise.reject(new DOMException("aborted", "AbortError"))],
    ["a 429", "rate_limited", json(429, "rate_limit_exceeded")],
    ["a 500", "failed", json(500, "internal_failure")],
    ["a 503", "failed", json(503, "temporarily_unavailable")],
    ["a 5xx that says invalid_grant", "failed", json(502, "invalid_grant")],
    ["a proxy's 403 page", "failed", async () => new Response("<html>", { status: 403 })],
    ["a captive portal's 200 page", "failed", async () => new Response("<html>")],
    ["invalid_grant", "needs_reauth", json(400, "invalid_grant")],
    ["interaction_required", "needs_reauth", json(400, "interaction_required")],
    ["a 401", "needs_reauth", json(401, "invalid_client")],
  ])("reports %s as %s and keeps the stored values", async (_name, code, respond) => {
    for (const providerId of ["gmail", "outlook"]) {
      const store = createOAuthCredentialStore(home());
      const saved = {
        accessToken: "old-access",
        refreshToken: "refresh-1",
        expiresAt: NOW - 1000,
        scopes: [],
        connectedAt: "2026-10-31T12:00:00.000Z",
      };
      store.write(providerId, saved);
      const provider = createAccessTokenProvider({
        store,
        clients: () => ({
          google: { clientId: "test-client" },
          microsoft: { clientId: "test-client" },
        }),
        fetchImpl: respond as unknown as typeof fetch,
        now: () => NOW,
      });
      await expect(provider.getAccessToken(providerId)).resolves.toEqual({ status: "error", code });
      expect(store.read(providerId)).toEqual(saved);
    }
  });
});
