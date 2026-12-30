import { afterEach, describe, expect, test, vi } from "vitest";
import type { CallsGatewayClient } from "@getpaseo/relay/calls-client";
import { MediaRelayService } from "./service.js";

function stubCalls(overrides: Partial<CallsGatewayClient> = {}): CallsGatewayClient {
  return {
    baseUrl: "https://relay.example/calls",
    health: vi.fn(async () => ({ ok: true as const, value: { status: "ok" as const } })),
    createSession: vi.fn(async () => ({
      ok: true as const,
      value: {
        sessionId: "sess-1",
        sessionDescription: { type: "answer" as const, sdp: "answer-sdp" },
      },
    })),
    addTracks: vi.fn(async () => ({ ok: true as const, value: { sessionId: "sess-1" } })),
    closeTracks: vi.fn(async () => ({ ok: true as const, value: { sessionId: "sess-1" } })),
    renegotiate: vi.fn(async () => ({
      ok: true as const,
      value: {
        sessionId: "sess-1",
        sessionDescription: { type: "answer" as const, sdp: "renegotiated-sdp" },
      },
    })),
    trickle: vi.fn(async () => ({ ok: true as const, value: {} })),
    getTurnKeys: vi.fn(async () => ({ ok: true as const, value: { iceServers: [] } })),
    ...overrides,
  };
}

function service(calls: CallsGatewayClient | null, overrides = {}) {
  return new MediaRelayService({
    calls,
    gatewayOrigin: "https://relay.example",
    ...overrides,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("MediaRelayService", () => {
  test("reports unavailable without a gateway", async () => {
    const relay = service(null);
    expect(relay.isConfigured()).toBe(false);
    await expect(relay.getConfig()).resolves.toEqual({
      status: "unavailable",
      reason: "MEDIA_RELAY_UNCONFIGURED",
    });
  });

  test("advertises availability only after a healthy probe", async () => {
    const relay = service(stubCalls());
    expect(relay.isConfigured()).toBe(false);
    await expect(relay.probe()).resolves.toBe(true);
    expect(relay.isConfigured()).toBe(true);
    await expect(relay.getConfig()).resolves.toEqual({
      status: "available",
      gateway: "https://relay.example",
    });
  });

  test("caches and coalesces short-lived TURN credentials", async () => {
    let now = 1_000;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const getTurnKeys = vi.fn(async () => {
      await gate;
      return {
        ok: true as const,
        value: {
          iceServers: [
            { urls: ["turn:relay.example:3478"], username: "temporary", credential: "token" },
          ],
        },
      };
    });
    const calls = stubCalls({ getTurnKeys });
    const relay = new MediaRelayService({
      calls,
      gatewayOrigin: "https://relay.example",
      now: () => now,
      turnCacheTtlMs: 60_000,
    });
    const first = relay.getTurnServers();
    const second = relay.getTurnServers();
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(getTurnKeys).toHaveBeenCalledOnce();
    expect(a).toEqual(b);
    expect(a).toEqual([
      {
        urls: ["turn:relay.example:3478"],
        username: "temporary",
        credential: "token",
      },
    ]);
    // Mutating a returned copy must not poison the cached credentials.
    (a[0]!.urls as string[]).push("turn:evil.example:3478");
    const cached = await relay.getTurnServers();
    expect(getTurnKeys).toHaveBeenCalledOnce();
    expect(cached[0]!.urls).toEqual(["turn:relay.example:3478"]);

    now += 60_000;
    await relay.getTurnServers();
    expect(getTurnKeys).toHaveBeenCalledTimes(2);

    relay.dispose();
    await expect(relay.getTurnServers()).resolves.toEqual([]);
  });

  test("coalesces concurrent gateway health probes", async () => {
    let release!: () => void;
    const health = vi.fn(
      () =>
        new Promise<{ ok: true; value: { status: "ok" } }>((resolve) => {
          release = () => resolve({ ok: true, value: { status: "ok" } });
        }),
    );
    const relay = service(stubCalls({ health }));
    const first = relay.probe();
    const second = relay.probe();
    expect(health).toHaveBeenCalledOnce();
    release();
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(health).toHaveBeenCalledOnce();
    expect(relay.isConfigured()).toBe(true);
  });

  test("serves bounded validated TURN credentials for native desktop media", async () => {
    const calls = stubCalls({
      getTurnKeys: vi.fn(async () => ({
        ok: true as const,
        value: {
          iceServers: [
            { urls: "turn:relay.example:3478", username: "temporary", credential: "token" },
            { urls: "https://invalid.example" },
          ],
        },
      })),
    });
    const relay = service(calls);
    await expect(relay.getTurnServers()).resolves.toEqual([
      { urls: "turn:relay.example:3478", username: "temporary", credential: "token" },
    ]);
    expect(calls.health).toHaveBeenCalledOnce();
    relay.dispose();
    await expect(relay.getTurnServers()).resolves.toEqual([]);
  });

  test("stays unavailable when the gateway health check fails", async () => {
    const relay = service(
      stubCalls({
        health: vi.fn(async () => ({ ok: false as const, code: "CALLS_UNCONFIGURED" as const })),
      }),
    );
    await expect(relay.getConfig()).resolves.toEqual({
      status: "unavailable",
      reason: "MEDIA_RELAY_UNCONFIGURED",
    });
    expect(relay.isConfigured()).toBe(false);
  });

  test("includes the Calls app id when configured", async () => {
    const relay = service(stubCalls(), { appId: "app-123" });
    await expect(relay.getConfig()).resolves.toEqual({
      status: "available",
      gateway: "https://relay.example",
      appId: "app-123",
    });
  });

  test("rejects an offer without SDP", async () => {
    const relay = service(stubCalls());
    await expect(relay.openSession({})).resolves.toEqual({
      status: "error",
      reason: "MEDIA_RELAY_BAD_REQUEST",
    });
  });

  test("creates an SFU session, returns the answer, and trickles ICE", async () => {
    const calls = stubCalls({
      createSession: vi.fn(async () => ({
        ok: true as const,
        value: {
          sessionId: "sess-9",
          sessionDescription: { type: "answer" as const, sdp: "answer-9" },
          iceServers: [{ urls: "turn:turn.example:3478" }],
        },
      })),
    });
    const relay = service(calls);
    await expect(relay.openSession({ sdp: "offer-9" })).resolves.toEqual({
      status: "ok",
      sessionId: "sess-9",
      sdp: "answer-9",
      iceServers: [{ urls: "turn:turn.example:3478" }],
    });
    expect(calls.createSession).toHaveBeenCalledWith({
      sessionDescription: { type: "offer", sdp: "offer-9" },
    });

    await expect(
      relay.trickle({
        sessionId: "sess-9",
        candidate: JSON.stringify({ candidate: "candidate:1" }),
      }),
    ).resolves.toBe(true);
    expect(calls.trickle).toHaveBeenCalledWith("sess-9", { candidate: "candidate:1" });

    await expect(
      relay.trickle({ sessionId: "unknown", candidate: JSON.stringify({ candidate: "x" }) }),
    ).resolves.toBe(false);
    await expect(relay.trickle({ sessionId: "sess-9", candidate: "not-json" })).resolves.toBe(
      false,
    );
  });

  test("renegotiates an existing session and rejects an unknown one", async () => {
    const calls = stubCalls();
    const relay = service(calls);
    await relay.openSession({ sdp: "offer-1" });
    await expect(relay.openSession({ sdp: "offer-2", sessionId: "sess-1" })).resolves.toEqual({
      status: "ok",
      sessionId: "sess-1",
      sdp: "renegotiated-sdp",
    });
    expect(calls.renegotiate).toHaveBeenCalledWith("sess-1", { type: "offer", sdp: "offer-2" });
    await expect(relay.openSession({ sdp: "offer-3", sessionId: "gone" })).resolves.toEqual({
      status: "error",
      reason: "MEDIA_RELAY_NO_SESSION",
    });
  });

  test("maps gateway failures to public reasons", async () => {
    const relay = service(
      stubCalls({
        createSession: vi.fn(async () => ({
          ok: false as const,
          code: "CALLS_UNCONFIGURED" as const,
        })),
      }),
    );
    await expect(relay.openSession({ sdp: "offer" })).resolves.toEqual({
      status: "error",
      reason: "MEDIA_RELAY_UNCONFIGURED",
    });
  });

  test("close tears down the session and stops further trickles", async () => {
    const calls = stubCalls();
    const relay = service(calls);
    await relay.openSession({ sdp: "offer" });
    await relay.close("sess-1");
    expect(calls.closeTracks).toHaveBeenCalledWith("sess-1", []);
    await expect(
      relay.trickle({ sessionId: "sess-1", candidate: JSON.stringify({ candidate: "x" }) }),
    ).resolves.toBe(false);
  });

  test("sessions self-expire so a dropped client cannot leak SFU sessions", async () => {
    vi.useFakeTimers();
    const calls = stubCalls();
    const relay = service(calls, { sessionTtlMs: 1000 });
    await relay.openSession({ sdp: "offer" });
    expect(calls.closeTracks).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1001);
    expect(calls.closeTracks).toHaveBeenCalledWith("sess-1", []);
    vi.useRealTimers();
  });
});
