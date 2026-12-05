/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const clients = new Map<string, unknown>();

vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getClient: (serverId: string) => clients.get(serverId) ?? null,
  }),
}));

import { usePeerConnections } from "./use-peer-connection";

const pendingRow = { peerServerId: "peer-b", state: "pending" as const, requestedAt: 10 };

function fakeClient() {
  return {
    openPeerConnection: vi.fn(async () => ({ requestId: "r", connection: pendingRow })),
    acceptPeerConnection: vi.fn(async () => ({
      requestId: "r",
      accepted: true,
      connection: { ...pendingRow, state: "connected" as const, connectedAt: 20 },
    })),
    declinePeerConnection: vi.fn(async () => ({ requestId: "r", declined: true })),
    removePeerConnection: vi.fn(async () => ({ requestId: "r", removed: true })),
    listPeerConnections: vi.fn(async () => ({ requestId: "r", connections: [pendingRow] })),
    listPeerAudit: vi.fn(async () => ({
      requestId: "r",
      events: [
        { ts: 1, event: "connection.requested", peerServerId: "peer-b", reason: "open" },
        { ts: 2, event: "connection.accepted", peerServerId: "peer-b" },
      ],
    })),
  };
}

describe("usePeerConnections", () => {
  beforeEach(() => {
    clients.clear();
  });

  it("routes connection calls through the addressed host client", async () => {
    const client = fakeClient();
    clients.set("host-a", client);
    const { result } = renderHook(() => usePeerConnections());

    await expect(
      result.current.open("host-a", { peerServerId: "peer-b", displayName: "Office Mac" }),
    ).resolves.toEqual({ ok: true, value: pendingRow });
    expect(client.openPeerConnection).toHaveBeenCalledWith({
      peerServerId: "peer-b",
      displayName: "Office Mac",
    });

    await expect(result.current.accept("host-a", "peer-b")).resolves.toEqual({
      ok: true,
      value: {
        accepted: true,
        connection: {
          peerServerId: "peer-b",
          state: "connected",
          requestedAt: 10,
          connectedAt: 20,
        },
      },
    });

    await expect(result.current.decline("host-a", "peer-b")).resolves.toEqual({
      ok: true,
      value: { declined: true },
    });

    await expect(result.current.remove("host-a", "peer-b")).resolves.toEqual({
      ok: true,
      value: { removed: true },
    });

    await expect(result.current.list("host-a")).resolves.toEqual({
      ok: true,
      value: [pendingRow],
    });

    await expect(result.current.listAudit("host-a", { limit: 20 })).resolves.toEqual({
      ok: true,
      value: [
        { ts: 1, event: "connection.requested", peerServerId: "peer-b", reason: "open" },
        { ts: 2, event: "connection.accepted", peerServerId: "peer-b" },
      ],
    });
  });

  it("fails closed when the host reports no pending request to accept", async () => {
    const client = fakeClient();
    client.acceptPeerConnection.mockResolvedValueOnce({
      requestId: "r",
      accepted: false,
    } as never);
    clients.set("host-a", client);
    const { result } = renderHook(() => usePeerConnections());

    await expect(result.current.accept("host-a", "peer-b")).resolves.toEqual({
      ok: true,
      value: { accepted: false },
    });
  });

  it("reports offline when the host has no client", async () => {
    const { result } = renderHook(() => usePeerConnections());

    await expect(result.current.list("host-a")).resolves.toEqual({
      ok: false,
      error: "offline",
    });
    await expect(result.current.accept("host-a", "peer-b")).resolves.toEqual({
      ok: false,
      error: "offline",
    });
  });

  it("reports failure when the host rejects the request", async () => {
    const client = fakeClient();
    client.openPeerConnection.mockRejectedValueOnce(new Error("denied"));
    clients.set("host-a", client);
    const { result } = renderHook(() => usePeerConnections());

    await expect(result.current.open("host-a", { peerServerId: "peer-b" })).resolves.toEqual({
      ok: false,
      error: "failed",
      message: "denied",
    });
  });
});
