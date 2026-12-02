import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { expect, test } from "vitest";
import { PrivatePreviewHost } from "./host.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  identityWireRequest,
} from "../../pairing/client-identity/testing.js";
import {
  createRemoteAccessTime,
  RemoteTimeUnavailable,
} from "../../remote-routes/remote-access-time/index.js";
import { probeRemoteAccessTimeDeployment } from "../../../integrations/supabase/index.js";

const account = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "public",
};
const target = { workspaceId: "project", scriptName: "app" };

async function connectedPreview(
  remoteAccessTime: ConstructorParameters<typeof PrivatePreviewHost>[0]["remoteAccessTime"],
) {
  const home = await mkdtemp(path.join(tmpdir(), "amble-remote-time-network-"));
  const appPeers = new Set<Socket>();
  const app = createServer((socket) => {
    appPeers.add(socket);
    socket.on("close", () => appPeers.delete(socket));
    socket.pipe(socket);
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = app.address();
  if (!address || typeof address === "string") throw new Error("Expected app listener");
  let active = true;
  const host = new PrivatePreviewHost({
    home,
    serverId: "host",
    pairings: new PairingSnapshot(home),
    remoteAccessTime,
    resolve: () => ({ port: address.port, runtimeId: "app" }),
    isConfiguredService: async () => true,
    launch: async () => {},
    remote: {
      authenticate: async (credential, selected) => {
        if (!active || credential !== "approved" || selected.workspaceId !== target.workspaceId)
          throw new Error("PREVIEW_ACCESS_DENIED");
        return "viewer";
      },
      isActive: () => active,
    },
  });
  // Free is local and LAN only, so a relayed preview needs a paid host. These tests cover how an
  // unavailable or malformed time backend affects an admitted remote session.
  host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  const wire = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  wire.on("connection", (peer) =>
    host.attach({
      send: (data) =>
        new Promise<void>((resolve, reject) =>
          peer.send(data, (error) => {
            if (error) reject(error);
            else resolve();
          }),
        ),
      close: (code, reason) => peer.close(code, reason),
      on: (event, listener) => {
        if (event === "message")
          peer.on("message", (data, binary) => listener(binary ? data : data.toString()));
        else peer.on(event, listener);
      },
    }),
  );
  await once(wire, "listening");
  const wireAddress = wire.address();
  if (typeof wireAddress === "string") throw new Error("Expected viewer listener");
  const clients: WebSocket[] = [];
  async function request(input: unknown) {
    const peer = new WebSocket(`ws://127.0.0.1:${wireAddress.port}`);
    clients.push(peer);
    peer.on("error", () => {});
    await once(peer, "open");
    const result = (await identityWireRequest(async (message) => {
      const response = once(peer, "message");
      peer.send(JSON.stringify(message));
      const [bytes] = await response;
      return JSON.parse(bytes.toString());
    }, input)) as Record<string, unknown>;
    return { peer, result };
  }
  return {
    request,
    revoke: () => {
      active = false;
      host.revokeRemotePrincipal("viewer");
    },
    async close() {
      host.close();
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

async function echo(peer: WebSocket, text: string) {
  const response = once(peer, "message");
  peer.send(Buffer.from(text));
  expect((await response)[0].toString()).toBe(text);
}

const unavailablePolicies: Record<string, () => Response> = {
  unknown: () => Response.json({ version: 2, freeMonthlySeconds: 1800 }),
  malformed: () => Response.json({}),
  empty: () => new Response(null, { headers: { "Content-Type": "application/json" } }),
  "invalid JSON": () =>
    new Response("not JSON", { headers: { "Content-Type": "application/json" } }),
  "unsupported response": () =>
    Response.json({ version: 1, freeMonthlySeconds: 1800 }, { status: 206 }),
  "wrong content type": () =>
    new Response("unavailable", { headers: { "Content-Type": "text/plain" } }),
};

test.each(["missing", "offline", "timeout", "429", "5xx", ...Object.keys(unavailablePolicies)])(
  "%s capability keeps real authorized preview bytes interactive and revocable",
  async (failure) => {
    const deployment = await probeRemoteAccessTimeDeployment({
      account,
      fetch: async () => {
        if (failure === "offline") throw new TypeError("offline");
        if (failure === "timeout") throw new DOMException("aborted", "AbortError");
        if (failure === "429") return new Response("unavailable", { status: 429 });
        if (failure === "5xx") return new Response("unavailable", { status: 503 });
        if (unavailablePolicies[failure]) return unavailablePolicies[failure]();
        return Response.json(
          {
            code: "PGRST202",
            message:
              "Could not find the function public.lyre_remote_access_policy without parameters in the schema cache",
          },
          { status: 404 },
        );
      },
    });
    const meter = createRemoteAccessTime(deployment, {
      client: {
        request: async () => {
          throw new Error("No reservation RPC exists");
        },
      },
      identity: () => null,
    });
    expect(meter).toBeUndefined();
    const f = await connectedPreview(meter);
    try {
      const { result } = await f.request({
        type: "lyre.preview.open",
        credential: "approved",
        remote: target,
      });
      expect(result.token).toBeTypeOf("string");
      const view = await f.request({
        type: "lyre.preview.connect",
        credential: "approved",
        remote: target,
        token: result.token,
      });
      expect(view.result.ready).toBe(true);
      await echo(view.peer, "interactive remote preview");
      const forged = await f.request({
        type: "lyre.preview.connect",
        credential: "forged",
        remote: target,
        token: result.token,
      });
      expect(forged.result).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
      const otherProject = await f.request({
        type: "lyre.preview.open",
        credential: "approved",
        remote: { ...target, workspaceId: "other-project" },
      });
      expect(otherProject.result).toEqual({
        type: "lyre.preview.denied",
        code: "PREVIEW_ACCESS_DENIED",
      });
      const closed = once(view.peer, "close");
      f.revoke();
      await closed;
      expect(view.peer.readyState).toBe(WebSocket.CLOSED);
    } finally {
      await f.close();
      meter?.close();
    }
  },
);

test.each([401, 403])(
  "explicit startup policy %s denies a real preview before reservation",
  async (status) => {
    const deployment = await probeRemoteAccessTimeDeployment({
      account,
      fetch: async () =>
        new Response("not JSON", { status, headers: { "Content-Type": "text/plain" } }),
    });
    let reservations = 0;
    const meter = createRemoteAccessTime(deployment, {
      identity: () => "account:host",
      client: {
        request: async () => {
          reservations++;
          return { validForMs: 10_000 };
        },
      },
    });
    const f = await connectedPreview(meter);
    try {
      const { result } = await f.request({
        type: "lyre.preview.open",
        credential: "approved",
        remote: target,
      });
      expect(result).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" });
      expect(result.token).toBeUndefined();
      expect(reservations).toBe(0);
    } finally {
      await f.close();
      meter?.close();
    }
  },
);

test("an activated host cannot mint an unfunded viewing lease during a reservation outage", async () => {
  const meter = createRemoteAccessTime("ready", {
    identity: () => "account:host",
    client: {
      request: async () => {
        throw new RemoteTimeUnavailable();
      },
    },
  });
  const f = await connectedPreview(meter);
  try {
    const { result } = await f.request({
      type: "lyre.preview.open",
      credential: "approved",
      remote: target,
    });
    expect(result).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" });
    expect(result.token).toBeUndefined();
  } finally {
    await f.close();
    meter?.close();
  }
});

test("activated preview survives a renewal transport failure within prepaid time, then closes at its hard deadline", async () => {
  let notify!: () => void;
  const transient = new Promise<void>((resolve) => {
    notify = resolve;
  });
  let reserves = 0;
  const meter = createRemoteAccessTime("ready", {
    identity: () => "account:host",
    client: {
      request: async (_id, action) => {
        if (action === "close") return { closed: true };
        if (++reserves === 1) return { validForMs: 4000 };
        notify();
        throw new RemoteTimeUnavailable();
      },
    },
  });
  const f = await connectedPreview(meter);
  try {
    const { result } = await f.request({
      type: "lyre.preview.open",
      credential: "approved",
      remote: target,
    });
    const view = await f.request({
      type: "lyre.preview.connect",
      credential: "approved",
      remote: target,
      token: result.token,
    });
    expect(view.result.ready).toBe(true);
    const closed = once(view.peer, "close");
    await transient;
    expect(view.peer.readyState).toBe(WebSocket.OPEN);
    await echo(view.peer, "still interactive during prepaid grace");
    await closed;
    expect(view.peer.readyState).toBe(WebSocket.CLOSED);
  } finally {
    await f.close();
    meter?.close();
  }
});
