import { describe, expect, it, vi } from "vitest";
import type {
  DaemonClient,
  DaemonClientConfig,
  DaemonEventHandler,
} from "@getpaseo/client/internal/daemon-client";
import { ServerInfoStatusPayloadSchema } from "@getpaseo/protocol/messages";
import type { DesktopDaemonStatus } from "../../../daemon/daemon-manager.js";
import type { ManagerPeerOwnerConnection } from "../../remote-routes/remote-access/index.js";
import {
  nativeManagerPeerEndpoints,
  managerPeerIpcPath,
  type NativeManagerPeerPorts,
} from "./native.js";

vi.mock("../../../daemon/daemon-manager.js", () => ({ resolveDesktopDaemonStatus: vi.fn() }));
vi.mock("../../remote-routes/remote-access/index.js", () => ({
  managerPeerOwnerConnections: vi.fn(),
  createOwnerRelaySocket: vi.fn(),
}));

const pin = Buffer.alloc(32, 2).toString("base64");
function fixture() {
  const configs: DaemonClientConfig[] = [];
  const info = ServerInfoStatusPayloadSchema.parse({
    status: "server_info",
    serverId: "local",
    permissions: ["daemon.manage", "workspace.read", "workspace.write"],
    features: { managerPeer: { version: 1 } },
  });
  const status: DesktopDaemonStatus = {
    status: "running",
    serverId: "local",
    listen: "pipe://\\\\.\\pipe\\lyre",
    home: "C:\\private-home",
    pid: 123,
    startedAt: "2026-10-13T00:00:00Z",
    desktopManaged: true,
    ownedByDesktop: true,
    hostname: "Local",
    version: "0.1.7",
    error: null,
  };
  let current = true;
  let token = "native-authenticated-token";
  let owners: ManagerPeerOwnerConnection[] = [];
  let onConnect: (() => Promise<void>) | undefined;
  let listener: DaemonEventHandler | undefined;
  const close = vi.fn(async () => {});
  const managerPeer = vi.fn();
  const unsubscribe = vi.fn();
  const ports: NativeManagerPeerPorts = {
    localStatus: async () => status,
    localCredential: () => token,
    localCurrent: async () => current,
    owners: () => owners,
    client: (config) => {
      configs.push(config);
      return {
        connect: async () => {
          await onConnect?.();
        },
        close,
        managerPeer,
        isConnected: true,
        getLastServerInfoMessage: () => info,
        subscribe: (callback: DaemonEventHandler) => {
          listener = callback;
          return unsubscribe;
        },
      } as unknown as DaemonClient;
    },
  };
  return {
    configs,
    ports,
    info,
    status,
    close,
    managerPeer,
    unsubscribe,
    setCurrent: (value: boolean) => {
      current = value;
    },
    setToken: (value: string) => {
      token = value;
    },
    setOwners: (value: typeof owners) => {
      owners = value;
    },
    onConnect: (value: typeof onConnect) => {
      onConnect = value;
    },
    notify: () => listener?.({ type: "status", payload: info }),
  };
}
const owner: ManagerPeerOwnerConnection = {
  principalId: "owner",
  label: "Target",
  identityKey: "protected-identity",
  offer: {
    serverId: "target",
    daemonPublicKeyB64: pin,
    relayEndpoint: "relay.example",
    relayUseTls: true,
  },
  relayOffer: undefined,
  lanOffer: undefined,
  overlayOffer: undefined,
};

describe("Main Manager peer native endpoint factory", () => {
  it("admits local IPC paths and rejects every loopback/network TCP spelling", () => {
    expect(managerPeerIpcPath("pipe://\\\\.\\pipe\\lyre")).toBe("\\\\.\\pipe\\lyre");
    expect(managerPeerIpcPath("unix:///private/lyre.sock")).toBe("/private/lyre.sock");
    for (const input of [
      null,
      "localhost:6767",
      "tcp://127.0.0.1:6767",
      "ws://localhost/ws",
      "remote.example:6767",
    ])
      expect(managerPeerIpcPath(input)).toBeUndefined();
  });

  it("uses target-bound native credential with rechecks and no public route", async () => {
    const f = fixture();
    const endpoints = await nativeManagerPeerEndpoints(f.ports);
    expect(endpoints).toHaveLength(1);
    const endpoint = endpoints[0]!;
    expect(endpoint.route).toBeUndefined();
    expect(JSON.stringify(endpoint)).not.toContain("native-authenticated-token");
    const client = await endpoint.open(new AbortController().signal);
    expect(client.isReady()).toBe(true);
    expect(await f.configs[0]?.localCredential?.()).toBe("native-authenticated-token");
    f.setToken("replacement");
    expect(await endpoint.isCurrent()).toBe(false);
    expect(await f.configs[0]?.localCredential?.()).toBeUndefined();
    await client.close();
    expect(f.unsubscribe).toHaveBeenCalled();
    expect(f.managerPeer).not.toHaveBeenCalled();
  });

  it("closes an opened SDK client if local authority changes across connect", async () => {
    const f = fixture();
    f.onConnect(async () => {
      f.setCurrent(false);
    });
    const [endpoint] = await nativeManagerPeerEndpoints(f.ports);
    await expect(endpoint!.open(new AbortController().signal)).rejects.toThrow(
      "MANAGER_PEER_ACCESS_DENIED",
    );
    expect(f.close).toHaveBeenCalledOnce();
  });

  it("preserves actual saved pin and routes and detects credential, permission or route replacement", async () => {
    const f = fixture();
    f.status.status = "stopped";
    f.setOwners([owner]);
    const [endpoint] = await nativeManagerPeerEndpoints(f.ports);
    expect(endpoint!.pin).toBe(pin);
    expect(endpoint!.route).toEqual({ offer: owner.offer });
    expect(await endpoint!.isCurrent()).toBe(true);
    f.setOwners([{ ...owner, identityKey: "credential-or-grant-replaced" }]);
    expect(await endpoint!.isCurrent()).toBe(false);
    f.setOwners([
      {
        ...owner,
        offer: { ...owner.offer, daemonPublicKeyB64: Buffer.alloc(32, 3).toString("base64") },
      },
    ]);
    expect(await endpoint!.isCurrent()).toBe(false);
    f.setOwners([]);
    expect(await endpoint!.isCurrent()).toBe(false);
  });

  it("keeps old capability/permission absence unavailable and closes current authority withdrawal", async () => {
    const f = fixture();
    const [endpoint] = await nativeManagerPeerEndpoints(f.ports);
    const client = await endpoint!.open(new AbortController().signal);
    f.info.features = {};
    expect(client.isReady()).toBe(false);
    expect(client.unavailableReason?.()).toBe("MANAGER_PEER_UNAVAILABLE");
    f.notify();
    expect(f.close).toHaveBeenCalled();
    expect(f.managerPeer).not.toHaveBeenCalled();
    await client.close();
  });

  it("does not construct a local client for an unmanaged or managed TCP daemon", async () => {
    const f = fixture();
    f.status.listen = "localhost:6767";
    expect(await nativeManagerPeerEndpoints(f.ports)).toEqual([]);
    expect(f.configs).toEqual([]);
  });

  it("retires the native client on current permission withdrawal and retains the bounded denial code", async () => {
    const f = fixture();
    const [endpoint] = await nativeManagerPeerEndpoints(f.ports);
    const client = await endpoint!.open(new AbortController().signal);
    f.info.permissions = ["workspace.read"];
    f.notify();
    expect(client.isReady()).toBe(false);
    expect(client.unavailableReason?.()).toBe("MANAGER_PEER_ACCESS_DENIED");
    expect(f.close).toHaveBeenCalled();
    await client.close();
  });

  it("cancels a pending native connect on Main disposal without waiting for SDK handshake timeout", async () => {
    const f = fixture();
    f.onConnect(() => new Promise<void>(() => {}));
    const [endpoint] = await nativeManagerPeerEndpoints(f.ports);
    const controller = new AbortController();
    const opening = endpoint!.open(controller.signal);
    await vi.waitFor(() => expect(f.configs).toHaveLength(1));
    controller.abort();
    await expect(opening).rejects.toThrow("MANAGER_PEER_REVOKED");
    expect(f.close).toHaveBeenCalled();
  });
});
