// Successor97 regression source. Not executed yet.
// attestedRoute is server-private ingress provenance, never a preview field or ICE preference.
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { expect, test, vi } from "vitest";
import { PrivatePreviewHost } from "./host.js";
import { PreviewRtcSessions } from "./rtc-sessions.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  identityWireRequest,
} from "../../pairing/client-identity/testing.js";
import {
  createRemoteAccessTime,
  RemoteTimeUnavailable,
  resolveAttestedViewingRoute,
  type RemoteTimeClient,
} from "../../remote-routes/remote-access-time/index.js";

const target = { workspaceId: "project", scriptName: "app" };
type TrustedFixtureRoute =
  | "local-ipc"
  | "local-loopback"
  | "lan"
  | "relay"
  | "overlay"
  | "direct-wan"
  | "unknown";

async function fixture(
  remoteAccessTime: ConstructorParameters<typeof PrivatePreviewHost>[0]["remoteAccessTime"],
  options: { freeHost?: boolean } = {},
) {
  const home = await mkdtemp(path.join(tmpdir(), "amble-rtc-time97-"));
  const appPeers = new Set<Socket>();
  let applicationPayloadBytes = 0;
  const app = createServer((socket) => {
    appPeers.add(socket);
    socket.on("data", (bytes: Buffer) => {
      applicationPayloadBytes += bytes.byteLength;
    });
    socket.on("close", () => appPeers.delete(socket));
    socket.pipe(socket);
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const appAddress = app.address();
  if (!appAddress || typeof appAddress === "string") throw new Error("Missing fixture app");
  let active = true;
  const reserveClient = vi.fn(() => () => {});
  const nativeOpen = vi.fn();
  const externalAdmission = vi.fn(() => false);
  const host = new PrivatePreviewHost({
    home,
    serverId: "host",
    pairings: new PairingSnapshot(home),
    remoteAccessTime,
    reserveClient,
    admitExternal: externalAdmission,
    resolve: () => ({ port: appAddress.port, runtimeId: "app" }),
    isConfiguredService: async () => true,
    launch: async () => {},
    native: { open: nativeOpen, message: async () => [] },
    remote: {
      authenticate: async (credential, selected) => {
        if (!active || credential !== "approved" || selected.workspaceId !== target.workspaceId)
          throw new Error("PREVIEW_ACCESS_DENIED");
        return "viewer";
      },
      isActive: () => active,
    },
  });
  // Free is local and LAN only; the remote-route cases below model a paid host. `freeHost` opts out.
  if (!options.freeHost)
    host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
  const rtc = new PreviewRtcSessions({ serverId: "host", daemonPublicKeyB64: "key" });
  const secrets = new Map<string, string>();
  rtc.registerEngine({
    send: (message) => {
      if (message.type === "preview.rtc.engine.open.request") {
        secrets.set(message.sessionId, message.bindingSecret);
        rtc.engineOpened(message.sessionId, true);
      }
    },
  });
  const wire = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  let nextTrustedRoute: TrustedFixtureRoute = "relay";
  let attached: Promise<void> = Promise.resolve();
  wire.on("connection", (peer) => {
    // This is the trusted host-ingress seam. The client cannot select it in a
    // credential, principal, ICE field, frame or socket URL. A production change
    // still needs actual peer-checked LAN/overlay provenance before this seam.
    const attestedRoute = nextTrustedRoute;
    attached = (async () => {
      const input = {
        principalId: "viewer",
        ownerSource: Object.freeze({ attestedRoute }),
        target,
        attestedRoute,
        authorized: async () => active,
        deliver: () => {},
        ended: () => {},
      };
      const opened = await rtc.open(input);
      if (opened.status !== "opened") throw new Error("RTC fixture admission failed");
      const binding = await rtc.bindChannel({
        sessionId: opened.sessionId,
        secret: secrets.get(opened.sessionId)!,
        close: () => peer.close(4003, "PREVIEW_ACCESS_DENIED"),
      });
      if (!binding) throw new Error("RTC binding failed");
      peer.once("close", binding.release);
      host.attachRtcBound(
        {
          send: (data) =>
            new Promise<void>((resolve, reject) => {
              peer.send(data, (error) => {
                if (error) {
                  reject(error);
                  return;
                }
                resolve();
              });
            }),
          close: (code, reason) => peer.close(code, reason),
          on: (event, listener) => {
            if (event === "message")
              peer.on("message", (data, binary) => listener(binary ? data : data.toString()));
            else peer.on(event, listener);
          },
        },
        binding,
      );
    })();
  });
  await once(wire, "listening");
  const address = wire.address();
  if (typeof address === "string") throw new Error("Missing RTC fixture socket");
  const clients: WebSocket[] = [];
  return {
    reserveClient,
    nativeOpen,
    externalAdmission,
    applicationPayloadBytes: () => applicationPayloadBytes,
    async request(input: unknown, route: TrustedFixtureRoute = "relay") {
      nextTrustedRoute = route;
      const peer = new WebSocket(`ws://127.0.0.1:${address.port}`);
      clients.push(peer);
      peer.on("error", () => {});
      await once(peer, "open");
      await attached;
      const result = (await identityWireRequest(async (message) => {
        const response = once(peer, "message");
        peer.send(JSON.stringify(message));
        return JSON.parse((await response)[0].toString());
      }, input)) as Record<string, unknown>;
      return { result, peer };
    },
    revoke() {
      active = false;
      host.revokeRemotePrincipal("viewer");
    },
    async close() {
      host.close();
      rtc.closeAll();
      for (const client of clients) client.terminate();
      for (const peer of wire.clients) peer.terminate();
      for (const peer of appPeers) peer.destroy();
      await Promise.all([
        new Promise<void>((resolve) => wire.close(() => resolve())),
        new Promise<void>((resolve) => app.close(() => resolve())),
      ]);
      closeTestSnapshots();
      await rm(home, { recursive: true, force: true });
    },
  };
}
const open = { type: "lyre.preview.open", credential: "approved", remote: target };
const denied = { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };

test.each(["relay", "unknown"] as const)(
  "successor97 activated %s RTC cannot mint an unfunded lease when its reservation backend is unavailable",
  async (route) => {
    const request = vi.fn<RemoteTimeClient["request"]>(async () => {
      throw new RemoteTimeUnavailable();
    });
    const time = createRemoteAccessTime("ready", {
      identity: () => "account:host",
      client: { request },
    });
    const f = await fixture(time);
    try {
      const reply = await f.request(open, route);
      expect(reply.result).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" });
      expect(request.mock.calls.map(([, action, sequence]) => [action, sequence])).toEqual([
        ["reserve", 0],
        ["close", 0],
      ]);
      expect(request.mock.calls[1]?.[0]).toBe(request.mock.calls[0]?.[0]);
      expect(reply.result.token).toBeUndefined();
      expect(f.reserveClient).toHaveBeenCalledWith("remote:viewer", target, true);
      await vi.waitFor(() => expect(reply.peer.readyState).toBe(WebSocket.CLOSED));
      // The host's existing readiness TCP probe carries no application payload.
      expect(f.applicationPayloadBytes()).toBe(0);
      expect(request.mock.calls.map(([, action, sequence]) => [action, sequence])).toEqual([
        ["reserve", 0],
        ["close", 0],
      ]);
      expect(request.mock.calls[1]?.[0]).toBe(request.mock.calls[0]?.[0]);
    } finally {
      await f.close();
      time?.close();
    }
  },
);

// Monthly viewing hours count only traffic Amble carries. The owner's own overlay and a direct
// connection cost nothing and Free keeps them, so they never reserve plan time, even when the
// account service cannot be reached.
test.each(["overlay", "direct-wan"] as const)(
  "%s RTC costs Amble nothing and never reserves plan time",
  async (route) => {
    const request = vi.fn<RemoteTimeClient["request"]>(async () => {
      throw new RemoteTimeUnavailable();
    });
    const time = createRemoteAccessTime("ready", {
      identity: () => "account:host",
      client: { request },
    });
    const f = await fixture(time);
    try {
      const reply = await f.request(open, route);
      expect(reply.result.token).toEqual(expect.any(String));
      expect(request).not.toHaveBeenCalled();
    } finally {
      await f.close();
      time?.close();
    }
  },
);

test("successor97 remote RTC app bytes use a funded reservation and stop at the existing prepaid cutoff", async () => {
  let reservations = 0;
  const time = createRemoteAccessTime("ready", {
    identity: () => "account:host",
    client: {
      request: async (_id, action) => {
        if (action === "close") return { closed: true };
        if (++reservations === 1) return { validForMs: 4000 };
        throw new RemoteTimeUnavailable();
      },
    },
  });
  const f = await fixture(time);
  try {
    const admission = await f.request(open);
    expect(admission.result.token).toBeTypeOf("string");
    expect(reservations).toBe(1);
    const view = await f.request({
      ...open,
      type: "lyre.preview.connect",
      token: admission.result.token,
    });
    expect(view.result.ready).toBe(true);
    const lanAdmission = await f.request(open, "lan");
    const lan = await f.request(
      { ...open, type: "lyre.preview.connect", token: lanAdmission.result.token },
      "lan",
    );
    expect(lan.result.ready).toBe(true);
    expect(reservations).toBe(1);
    const closed = once(view.peer, "close");
    const echo = once(view.peer, "message");
    view.peer.send(Buffer.from("authorized RTC app bytes"));
    expect((await echo)[0].toString()).toBe("authorized RTC app bytes");
    await closed;
    expect(view.peer.readyState).toBe(WebSocket.CLOSED);
    expect(reservations).toBeGreaterThan(1);
    const lanEcho = once(lan.peer, "message");
    lan.peer.send(Buffer.from("LAN still works beyond the remote cutoff"));
    expect((await lanEcho)[0].toString()).toBe("LAN still works beyond the remote cutoff");
    expect(
      (await f.request({ ...open, type: "lyre.preview.status", token: admission.result.token }))
        .result,
    ).not.toEqual({ active: true });
  } finally {
    await f.close();
    time?.close();
  }
});

test("successor97 host-attested LAN RTC remains interactive without using the remote budget or remote capacity flag", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  try {
    const admission = await f.request(open, "lan");
    expect(admission.result.token).toBeTypeOf("string");
    const view = await f.request(
      { ...open, type: "lyre.preview.connect", token: admission.result.token },
      "lan",
    );
    expect(view.result.ready).toBe(true);
    const echo = once(view.peer, "message");
    view.peer.send(Buffer.from("LAN RTC remains unlimited"));
    expect((await echo)[0].toString()).toBe("LAN RTC remains unlimited");
    expect(meter.open).not.toHaveBeenCalled();
    expect(f.reserveClient).toHaveBeenCalledWith("remote:viewer", target, false);
    const closed = once(view.peer, "close");
    f.revoke();
    await closed;
  } finally {
    await f.close();
  }
});

test("successor97 a LAN RTC token cannot be borrowed by a remote RTC socket for the same owner and target", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  try {
    const local = await f.request(open, "lan");
    expect(local.result.token).toBeTypeOf("string");
    const remote = await f.request({
      ...open,
      type: "lyre.preview.connect",
      token: local.result.token,
    });
    expect(remote.result).toEqual(denied);
  } finally {
    await f.close();
  }
});

test.each(["credential", "project"])(
  "successor97 forged RTC %s is denied before any remote reservation",
  async (mode) => {
    const meter = {
      open: vi.fn(async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      }),
    };
    const f = await fixture(meter);
    try {
      const input =
        mode === "credential"
          ? { ...open, credential: "forged" }
          : { ...open, remote: { ...target, workspaceId: "other" } };
      expect((await f.request(input)).result).toEqual(denied);
      expect(meter.open).not.toHaveBeenCalled();
      expect(f.reserveClient).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);

test("successor97 RTC caller fields cannot assert a local route", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  try {
    const reply = await f.request({ ...open, attestedRoute: "lan" });
    expect(reply.result.token).toBeUndefined();
    expect(meter.open).not.toHaveBeenCalled(); // Existing strict schema rejects the extra field.
  } finally {
    await f.close();
  }
});

test("successor97 bound native RTC remains denied before capture and is not enabled by the timer correction", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  try {
    const reply = await f.request({
      type: "lyre.native.open",
      version: 2,
      credential: "approved",
      target,
      remote: target,
      targetId: "screen",
      grant: "view",
    });
    expect(reply.result.token).toBeUndefined();
    expect(f.nativeOpen).not.toHaveBeenCalled();
    expect(meter.open).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});

// Review115 C1/C4: local proof survives the existing secret-bound virtual hop;
// both host-issued RTC scopes still obey the existing principal revocation.
test.each([
  { peer: "local_ipc", attestedRoute: "local-ipc" },
  { peer: "loopback", attestedRoute: "local-loopback" },
] as const)(
  "successor97b proven $attestedRoute survives the virtual RTC secret binding without a timer",
  async (input) => {
    const route = resolveAttestedViewingRoute({ ...input, external: true });
    expect(route).toBe(input.attestedRoute);
    const meter = {
      open: vi.fn(async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      }),
    };
    const f = await fixture(meter);
    try {
      const admission = await f.request(open, route);
      expect(admission.result.token).toBeTypeOf("string");
      const view = await f.request(
        { ...open, type: "lyre.preview.connect", token: admission.result.token },
        route,
      );
      expect(view.result.ready).toBe(true);
      const echo = once(view.peer, "message");
      view.peer.send(Buffer.from("proven local RTC bytes"));
      expect((await echo)[0].toString()).toBe("proven local RTC bytes");
      expect(meter.open).not.toHaveBeenCalled();
      expect(f.reserveClient).toHaveBeenCalledWith("remote:viewer", target, false);
    } finally {
      await f.close();
    }
  },
);

test("successor97b principal revocation closes concurrent remote and LAN RTC scope transports", async () => {
  const time = createRemoteAccessTime("ready", {
    identity: () => "account:host",
    client: {
      request: async (_id, action) =>
        action === "close" ? { closed: true } : { validForMs: 10000 },
    },
  });
  const f = await fixture(time);
  try {
    const remoteAdmission = await f.request(open);
    const lanAdmission = await f.request(open, "lan");
    expect(remoteAdmission.result.token).toBeTypeOf("string");
    expect(lanAdmission.result.token).toBeTypeOf("string");
    const remote = await f.request({
      ...open,
      type: "lyre.preview.connect",
      token: remoteAdmission.result.token,
    });
    const lan = await f.request(
      { ...open, type: "lyre.preview.connect", token: lanAdmission.result.token },
      "lan",
    );
    expect(remote.result.ready).toBe(true);
    expect(lan.result.ready).toBe(true);
    const remoteClosed = once(remote.peer, "close");
    const lanClosed = once(lan.peer, "close");
    f.revoke();
    await Promise.all([remoteClosed, lanClosed]);
    expect(remote.peer.readyState).toBe(WebSocket.CLOSED);
    expect(lan.peer.readyState).toBe(WebSocket.CLOSED);
  } finally {
    await f.close();
    time?.close();
  }
});

test("successor97b LAN RTC remains project-preview only and cannot enter the saved-stream door", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  try {
    const reply = await f.request(
      { type: "lyre.stream.open", credential: "approved", sourceId: "saved-app", grant: "view" },
      "lan",
    );
    expect(reply.result).toEqual(denied);
    expect(f.externalAdmission).not.toHaveBeenCalled();
    expect(f.nativeOpen).not.toHaveBeenCalled();
    expect(meter.open).not.toHaveBeenCalled();
    expect(f.reserveClient).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});

test.each(["relay", "overlay", "direct-wan", "unknown"] as const)(
  "Free is local and LAN only: a %s RTC route is refused before any time reservation",
  async (route) => {
    const request = vi.fn<RemoteTimeClient["request"]>(async () => ({ validForMs: 10_000 }));
    const time = createRemoteAccessTime("ready", {
      identity: () => "account:host",
      client: { request },
    });
    const f = await fixture(time, { freeHost: true });
    try {
      const { result } = await f.request(open, route);
      expect(result).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" });
      expect(request).not.toHaveBeenCalled();
      expect(f.applicationPayloadBytes()).toBe(0);
    } finally {
      await f.close();
      time?.close();
    }
  },
);

test.each(["lan", "local-loopback"] as const)(
  "Free is local and LAN only: a %s RTC route stays unlimited and unmetered",
  async (route) => {
    const request = vi.fn<RemoteTimeClient["request"]>(async () => {
      throw new RemoteTimeUnavailable();
    });
    const time = createRemoteAccessTime("ready", {
      identity: () => "account:host",
      client: { request },
    });
    const f = await fixture(time, { freeHost: true });
    try {
      const { result } = await f.request(open, route);
      expect(result.token).toBeTypeOf("string");
      expect(request).not.toHaveBeenCalled();
    } finally {
      await f.close();
      time?.close();
    }
  },
);
