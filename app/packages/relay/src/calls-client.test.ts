import { describe, expect, it, vi } from "vitest";
import { createCallsGatewayClient } from "./calls-client.js";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function abortAwareFetch() {
  return vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );
}

describe("createCallsGatewayClient", () => {
  it("reads live account access for TURN only and retires it on sign-out", async () => {
    let access: { token: string; hostId: string } | null = {
      token: "account-token",
      hostId: "host-id",
    };
    const fetchImpl = vi.fn(async () => jsonResponse({ iceServers: [] }));
    const client = createCallsGatewayClient({
      baseUrl: "https://relay.lyrestudio.net:443",
      fetchImpl,
      turnAuthorization: () => access,
    });
    await client.getTurnKeys();
    expect(fetchImpl.mock.calls[0]![1]?.headers).toMatchObject({
      Authorization: "Bearer account-token",
      "X-Amble-Host-ID": "host-id",
      // Previous release (v0.1.11) relays read the old spelling.
      "X-Lyre-Host-ID": "host-id",
    });
    await client.createSession({ sessionDescription: { type: "offer", sdp: "v=0" } });
    expect(fetchImpl.mock.calls[1]![1]?.headers).not.toHaveProperty("Authorization");
    access = null;
    await client.getTurnKeys();
    expect(fetchImpl.mock.calls[2]![1]?.headers).not.toHaveProperty("Authorization");
  });

  it("retains explicit operator authentication without reading account credentials", async () => {
    const authorization = vi.fn(() => ({ token: "account-token", hostId: "host-id" }));
    const fetchImpl = vi.fn(async () => jsonResponse({ iceServers: [] }));
    await createCallsGatewayClient({
      baseUrl: "https://relay.example",
      gatewayToken: "operator-token",
      turnAuthorization: authorization,
      fetchImpl,
    }).getTurnKeys();
    expect(authorization).not.toHaveBeenCalled();
    expect(fetchImpl.mock.calls[0]![1]?.headers).toMatchObject({
      Authorization: "Bearer operator-token",
    });
  });

  it.each([
    "https://custom.example",
    "http://relay.lyrestudio.net",
    "https://relay.lyrestudio.net:444",
    "https://relay.lyrestudio.net/other",
    "https://user@relay.lyrestudio.net",
  ])("never sends account access to an untrusted relay: %s", async (baseUrl) => {
    const authorization = vi.fn(() => ({ token: "account-token", hostId: "host-id" }));
    const fetchImpl = vi.fn(async () => jsonResponse({ iceServers: [] }));
    await createCallsGatewayClient({
      baseUrl,
      turnAuthorization: authorization,
      fetchImpl,
    }).getTurnKeys();
    expect(authorization).not.toHaveBeenCalled();
    expect(fetchImpl.mock.calls[0]![1]?.headers).not.toHaveProperty("Authorization");
  });
  it("strips only terminal slashes from long configured bases", () => {
    const base = `https://relay.example/${"/".repeat(100_000)}x`;
    expect(createCallsGatewayClient({ baseUrl: `${base}///` }).baseUrl).toBe(`${base}/calls`);
  });
  it("posts the offer to the worker gateway with the gateway token and normalizes the base", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://relay.example/calls/session");
      expect(init?.method).toBe("POST");
      expect(init?.headers).toMatchObject({ Authorization: "Bearer gateway-secret" });
      expect(JSON.parse(String(init?.body))).toEqual({
        sessionDescription: { type: "offer", sdp: "v=0" },
      });
      return jsonResponse({
        sessionId: "sess-1",
        sessionDescription: { type: "answer", sdp: "answer-sdp" },
      });
    });
    const client = createCallsGatewayClient({
      baseUrl: "https://relay.example/",
      gatewayToken: "gateway-secret",
      fetchImpl,
    });
    expect(client.baseUrl).toBe("https://relay.example/calls");
    const result = await client.createSession({
      sessionDescription: { type: "offer", sdp: "v=0" },
    });
    expect(result).toEqual({
      ok: true,
      value: {
        sessionId: "sess-1",
        sessionDescription: { type: "answer", sdp: "answer-sdp" },
      },
    });
  });

  it("accepts a full /calls base without doubling the segment", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ sessionId: "sess-1" }));
    const client = createCallsGatewayClient({
      baseUrl: "https://relay.example/calls/",
      fetchImpl,
    });
    expect(client.baseUrl).toBe("https://relay.example/calls");
    await client.createSession({ sessionDescription: { type: "offer", sdp: "v=0" } });
    expect(String(fetchImpl.mock.calls[0]![0])).toBe("https://relay.example/calls/session");
  });

  it.each([
    [503, "CALLS_UNCONFIGURED"],
    [401, "CALLS_UNAUTHORIZED"],
    [403, "CALLS_UNAUTHORIZED"],
    [400, "CALLS_BAD_REQUEST"],
    [500, "CALLS_UPSTREAM_FAILED"],
  ] as const)("maps HTTP %i to %s", async (status, code) => {
    const client = createCallsGatewayClient({
      baseUrl: "https://relay.example",
      fetchImpl: vi.fn(async () => jsonResponse({ error: "nope" }, status)),
    });
    await expect(
      client.createSession({ sessionDescription: { type: "offer", sdp: "v=0" } }),
    ).resolves.toEqual({ ok: false, code, message: "nope" });
  });

  it("rejects a response without a session id", async () => {
    const client = createCallsGatewayClient({
      baseUrl: "https://relay.example",
      fetchImpl: vi.fn(async () => jsonResponse({ sessionDescription: {} })),
    });
    await expect(
      client.createSession({ sessionDescription: { type: "offer", sdp: "v=0" } }),
    ).resolves.toEqual({ ok: false, code: "CALLS_INVALID_RESPONSE" });
  });

  it("reports unreachable when the transport throws and timeout when aborted", async () => {
    const unreachable = createCallsGatewayClient({
      baseUrl: "https://relay.example",
      fetchImpl: vi.fn(async () => {
        throw new Error("socket hang up");
      }),
    });
    const failed = await unreachable.health();
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.code).toBe("CALLS_UNREACHABLE");

    const timedOut = createCallsGatewayClient({
      baseUrl: "https://relay.example",
      timeoutMs: 5,
      fetchImpl: abortAwareFetch(),
    });
    const result = await timedOut.health();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("CALLS_TIMEOUT");
  });

  it("routes tracks, renegotiate, trickle, and turn keys to their Calls paths", async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      seen.push(String(input));
      return jsonResponse({ sessionId: "sess-1", iceServers: [] });
    });
    const client = createCallsGatewayClient({ baseUrl: "https://relay.example", fetchImpl });
    await client.addTracks("sess-1", [{ location: "local", trackName: "video" }]);
    await client.closeTracks("sess-1", [{ location: "local", mid: "0" }]);
    await client.renegotiate("sess-1", { type: "offer", sdp: "v=0" });
    await client.trickle("sess-1", { candidate: "candidate:1" });
    await client.getTurnKeys();
    expect(seen).toEqual([
      "https://relay.example/calls/session/sess-1/tracks/new",
      "https://relay.example/calls/session/sess-1/tracks/close",
      "https://relay.example/calls/session/sess-1/renegotiate",
      "https://relay.example/calls/session/sess-1/trickle",
      "https://relay.example/calls/turn",
    ]);
  });

  it("validates turn key responses", async () => {
    const client = createCallsGatewayClient({
      baseUrl: "https://relay.example",
      fetchImpl: vi.fn(async () =>
        jsonResponse({ turnKeyId: "tk-1", iceServers: [{ urls: "turn:x" }] }),
      ),
    });
    await expect(client.getTurnKeys()).resolves.toEqual({
      ok: true,
      value: { turnKeyId: "tk-1", iceServers: [{ urls: "turn:x" }] },
    });
    const invalid = createCallsGatewayClient({
      baseUrl: "https://relay.example",
      fetchImpl: vi.fn(async () => jsonResponse({ turnKeyId: "tk-1" })),
    });
    await expect(invalid.getTurnKeys()).resolves.toEqual({
      ok: false,
      code: "CALLS_INVALID_RESPONSE",
    });
  });
});
