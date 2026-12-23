import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createPreviewComposition } from "./preview-composition.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function compose(
  listeners: Array<() => void> = [],
  overrides: Partial<Parameters<typeof createPreviewComposition>[0]> = {},
) {
  const home = mkdtempSync(path.join(tmpdir(), "preview-composition-"));
  roots.push(home);
  const logger = { warn() {}, info() {}, error() {}, debug() {} };
  return createPreviewComposition({
    paseoHome: home,
    serverId: "server-test",
    daemonPublicKeyB64: "key",
    logger: logger as never,
    projectConfigStore: { readForProjection: async () => ({ ok: true, config: null }) } as never,
    pairings: { read: () => ({ devices: [], owners: [] }) } as never,
    remoteOwner: { access: {} } as never,
    ownerLanSettings: { selection: () => ({}) } as never,
    daemonConfigStore: {
      getPreviewLan: () => undefined,
      savePreviewLan: async () => {},
      get: () => ({ previewIdle: { minutes: 5 } }),
      onChange: (listener: () => void) => {
        listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
    } as never,
    workspaceRegistry: {
      get: async () => null,
      listActive: async () => [],
      subscribeToMutations: () => () => {},
    },
    projectRegistry: { get: async () => null, subscribeToMutations: () => () => {} },
    workspaceGitService: { getSnapshot: async () => null } as never,
    scriptRuntimeStore: { get: () => undefined, onChanged: () => () => {} } as never,
    serviceProxy: { getWorkspaceHealthTargets: () => [] } as never,
    terminalManager: { getTerminal: () => undefined } as never,
    scripts: {
      isConfiguredService: async () => false,
      launch: async () => ({}) as never,
      list: async () => [],
    },
    offerRoute: () => ({
      relayAllowed: false,
      relayControlReady: false,
      relayEndpoint: "",
      relayUseTls: true,
      webAccessEnabled: false,
    }),
    ...overrides,
  });
}

describe("native preview composition", () => {
  test("composes the native host, owner grants, connected build and status port", async () => {
    const composition = compose();
    try {
      expect(await composition.nativeTargets()).toEqual([]);
      expect(composition.nativePreviews.channel).toBeDefined();
      expect(composition.nativePreviews.localOwnerChannel).toBeDefined();
      expect(composition.connectedBuild).toBeDefined();
      expect(composition.nativeDevelopment).toBeDefined();
      expect(composition.ownerNativePreviews.list("missing-device")).toEqual([]);
      expect(typeof composition.nativeBuildStatus.read).toBe("function");
      expect(typeof composition.mountLocalPreviews).toBe("function");
      expect(composition.ownerRoutes).toBeDefined();
    } finally {
      await composition.dispose();
    }
  });
});

describe("preview composition lifecycle", () => {
  test("subscribes to config changes for idle reconcile and unsubscribes on dispose", async () => {
    const listeners: Array<() => void> = [];
    const composition = compose(listeners);
    expect(listeners).toHaveLength(1);
    expect(() => listeners[0]()).not.toThrow();
    await composition.dispose();
    expect(listeners).toHaveLength(0);
  });

  test("gives the shared app-idle clock the viewers' routes and setting changes", async () => {
    const listeners: Array<() => void> = [];
    const appIdle = {
      registry: { reconcileAll: vi.fn() },
      useViewerRoute: vi.fn(),
      dispose: vi.fn(),
    };
    const composition = compose(listeners, { appIdle: appIdle as never });
    try {
      expect(appIdle.useViewerRoute).toHaveBeenCalledTimes(1);
      listeners[0]();
      expect(appIdle.registry.reconcileAll).toHaveBeenCalledTimes(1);
    } finally {
      await composition.dispose();
    }
  });

  test("an unknown principal cannot reserve a preview client slot", async () => {
    const composition = compose();
    try {
      expect(() => composition.reserveClient("remote:unknown")).toThrow();
    } finally {
      await composition.dispose();
    }
  });

  test("exposes access management with native targets", async () => {
    const composition = compose();
    try {
      expect(typeof composition.accessManagement.state).toBe("function");
    } finally {
      await composition.dispose();
    }
  });
});

describe("owner-overlay direct preview offer", () => {
  const lanEndpoint = { kind: "lan-e2ee-v1" as const, address: "192.168.2.4", port: 6791 };
  const overlayEndpoint = { kind: "lan-e2ee-v1" as const, address: "100.101.102.103", port: 6791 };
  const relay = {
    relayAllowed: true,
    relayControlReady: true,
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
    webAccessEnabled: true,
  };
  test("without a direct endpoint the offer stays relay-only and the feature is off", async () => {
    const composition = compose([], { offerRoute: () => relay });
    try {
      expect(composition.previewOverlayAvailable()).toBe(false);
      const offer = composition.currentPreviewOffer({ overlayDirect: true });
      expect("version" in offer).toBe(false);
      expect(offer).toMatchObject({ relayEndpoint: relay.relayEndpoint });
    } finally {
      await composition.dispose();
    }
  });
  test("a LAN endpoint is offered to every owner and the relay is retained", async () => {
    const composition = compose([], { offerRoute: () => relay, lanDirect: () => lanEndpoint });
    try {
      expect(composition.currentPreviewOffer()).toMatchObject({
        version: 2,
        direct: lanEndpoint,
        relay: { endpoint: relay.relayEndpoint },
      });
    } finally {
      await composition.dispose();
    }
  });
  test("the overlay candidate is added only for a client that asks, after LAN", async () => {
    const composition = compose([], {
      offerRoute: () => relay,
      lanDirect: () => lanEndpoint,
      overlayDirect: () => overlayEndpoint,
    });
    try {
      expect(composition.previewOverlayAvailable()).toBe(true);
      const plain = composition.currentPreviewOffer();
      expect(plain).toMatchObject({ version: 2, direct: lanEndpoint });
      expect("overlay" in plain).toBe(false);
      const overlay = composition.currentPreviewOffer({ overlayDirect: true });
      expect(overlay).toMatchObject({
        version: 2,
        direct: lanEndpoint,
        overlay: overlayEndpoint,
        relay: { endpoint: relay.relayEndpoint },
      });
    } finally {
      await composition.dispose();
    }
  });
  test("an overlay-only host keeps relay for a client that does not ask", async () => {
    const composition = compose([], {
      offerRoute: () => relay,
      overlayDirect: () => overlayEndpoint,
    });
    try {
      const plain = composition.currentPreviewOffer();
      expect("version" in plain).toBe(false);
      expect(composition.currentPreviewOffer({ overlayDirect: true })).toMatchObject({
        version: 2,
        overlay: overlayEndpoint,
        relay: { endpoint: relay.relayEndpoint },
      });
    } finally {
      await composition.dispose();
    }
  });
});

describe("owner preview lease wiring", () => {
  const target = { workspaceId: "app", scriptName: "web" };
  const idle = { localMinutes: 15, relayMinutes: 10 };

  async function listen(): Promise<Server> {
    const server = createServer((socket) => socket.end());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return server;
  }

  /** The composed preview host serving one running app to one paired computer. */
  async function ownerPreview(admission: Record<string, unknown> = {}) {
    const server = await listen();
    const port = (server.address() as AddressInfo).port;
    const principal = {
      principalId: "laptop",
      permissions: ["workspace.read", "workspace.write", "daemon.manage"],
      ...admission,
    };
    let terminalId = "terminal";
    const runtimeListeners = new Set<(key: typeof target) => void>();
    const composition = compose([], {
      remoteOwner: {
        access: { authenticate: () => principal, requirePrincipal: () => principal },
      } as never,
      daemonConfigStore: {
        getPreviewLan: () => undefined,
        savePreviewLan: async () => {},
        get: () => ({ previewIdle: idle }),
        onChange: () => () => {},
      } as never,
      workspaceRegistry: {
        get: async () => ({ workspaceId: "app" }) as never,
        listActive: async () => [],
        subscribeToMutations: () => () => {},
      },
      scriptRuntimeStore: {
        get: () => ({ type: "service", lifecycle: "running", terminalId }),
        onChanged: (listener: (key: typeof target) => void) => {
          runtimeListeners.add(listener);
          return () => runtimeListeners.delete(listener);
        },
      } as never,
      serviceProxy: { getWorkspaceHealthTargets: () => [{ scriptName: "web", port }] } as never,
      terminalManager: { getTerminal: () => ({}) } as never,
      scripts: {
        isConfiguredService: async () => true,
        launch: async () => ({}) as never,
        list: async () => [],
      },
    });
    const request = (input: Record<string, unknown>) =>
      new Promise<Record<string, unknown>>((resolve) => {
        const socket = Object.assign(new EventEmitter(), {
          send: async (raw: string) => {
            socket.emit("response", JSON.parse(raw));
            queueMicrotask(() => socket.close());
          },
          close: () => {
            socket.emit("close");
          },
        });
        socket.once("response", resolve);
        composition.privatePreview.attachLocal(socket);
        socket.emit("message", JSON.stringify({ credential: "owner", remote: target, ...input }));
      });
    return {
      request,
      activeSessions: () => composition.privatePreview.activeSessionCount(),
      runtimeListeners: () => runtimeListeners.size,
      replaceRuntime() {
        terminalId = "replacement";
        for (const listener of runtimeListeners) listener(target);
      },
      async dispose() {
        await composition.dispose();
        server.close();
      },
    };
  }

  test("the composed host issues renewable leases and honors a renewal", async () => {
    const preview = await ownerPreview();
    try {
      const lease = await preview.request({ type: "lyre.preview.open" });
      expect(lease).toMatchObject({ renewable: true, idleSettings: idle });
      const status = await preview.request({
        type: "lyre.preview.status",
        token: lease.token,
        renewLease: true,
      });
      expect(status).toMatchObject({
        active: true,
        expiresAt: expect.any(Number),
        idleSettings: idle,
      });
    } finally {
      await preview.dispose();
    }
  });

  const leaseMinutes = async (admission?: Record<string, unknown>) => {
    const preview = await ownerPreview(admission);
    try {
      const lease = await preview.request({ type: "lyre.preview.open" });
      return Math.round((Number(lease.expiresAt) - Date.now()) / 60_000);
    } finally {
      await preview.dispose();
    }
  };

  test("only the Owner's own device gets the long direct lease", async () => {
    expect(await leaseMinutes()).toBe(30);
    expect(await leaseMinutes({ developer: { principalId: "laptop", projectIds: ["app"] } })).toBe(
      5,
    );
    expect(await leaseMinutes({ viewer: true })).toBe(5);
    expect(await leaseMinutes({ permissions: ["workspace.read", "workspace.write"] })).toBe(5);
  });

  test("a replaced app runtime ends a direct Owner lease at once", async () => {
    const preview = await ownerPreview();
    try {
      await preview.request({ type: "lyre.preview.open" });
      expect(preview.activeSessions()).toBe(1);
      preview.replaceRuntime();
      expect(preview.activeSessions()).toBe(0);
    } finally {
      await preview.dispose();
    }
    expect(preview.runtimeListeners()).toBe(0);
  });
});
