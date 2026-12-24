import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createMockStreamEngine } from "@amble/protocol/remote-desktop.mock";
import type { MockStreamEngineHost } from "@amble/protocol/remote-desktop.mock";
import type { StreamIceServer, StreamSignal } from "@amble/protocol/remote-desktop";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { StreamGrants } from "./grants.js";
import { PrivateStreamRelayHost, createStreamRelayAdmission } from "./host.js";
import { removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

interface Rig {
  host: PrivateStreamRelayHost;
  access: PreviewAccess;
  grants: StreamGrants;
  engine: MockStreamEngineHost;
  credential: string;
  deviceId: string;
  deliverSignal(sessionId: string, signal: StreamSignal): void;
  viewerSinkCount(): number;
}

function rig(
  iceServers?: () => Promise<StreamIceServer[]>,
  remoteAccessTime?: ConstructorParameters<typeof PrivateStreamRelayHost>[0]["remoteAccessTime"],
  remoteAllowed?: () => boolean,
): Rig {
  const home = path.join(tmpdir(), randomUUID());
  homes.push(home);
  let host!: PrivateStreamRelayHost;
  // Revocation reuses the pairing authority: the shared PreviewAccess onRevoke
  // callback ends stream leases, so there is no second trust system.
  const access = new PreviewAccess(new PairingSnapshot(home), (id) => host?.revokeDevice(id));
  const grants = new StreamGrants();
  // Phase A mock engine: opaque sources, encoder matrix, host-side grant
  // enforcement. The relay contributes pairing auth + leases only.
  const engine = createMockStreamEngine().host;
  const viewerSinks = new Map<string, (signal: StreamSignal) => void>();
  host = new PrivateStreamRelayHost({
    remoteAccessTime,
    ...(remoteAllowed ? { remoteAllowed } : {}),
    serverId: "host",
    access,
    grants,
    engine,
    ...(iceServers ? { iceServers } : {}),
    signals: {
      bindViewer: (sessionId, sink) => {
        viewerSinks.set(sessionId, sink);
        return () => {
          if (viewerSinks.get(sessionId) === sink) viewerSinks.delete(sessionId);
        };
      },
    },
  });
  const target = { workspaceId: "workspace-a", scriptName: "web" };
  const code = access.approve("Viewer", target);
  const enrolled = enrollTest(access, code);
  return {
    host,
    access,
    grants,
    engine,
    credential: enrolled.credential,
    deviceId: enrolled.id,
    deliverSignal: (sessionId, signal) => viewerSinks.get(sessionId)?.(signal),
    viewerSinkCount: () => viewerSinks.size,
  };
}

function liveSocket() {
  const emitter = Object.assign(new EventEmitter(), {
    send: vi.fn(async () => undefined),
    close: vi.fn(() => emitter.emit("close")),
  });
  return emitter;
}

async function admit(host: PrivateStreamRelayHost, frame: unknown) {
  const emitter = liveSocket();
  host.attach(emitter, JSON.stringify(frame));
  await new Promise((resolve) => setTimeout(resolve, 0));
  return emitter;
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const sentTexts = (emitter: ReturnType<typeof liveSocket>) =>
  emitter.send.mock.calls.map(([data]) => String(data));

// Mock engine default sources (Phase A ids, opaque to the relay).
const SOURCE = "unity-my-game";
const SIBLING = "file-notes-doc";

test("saved app streams use the shared remote budget and keep local viewing unmetered", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = rig(undefined, meter);
  f.grants.grant(f.deviceId, SOURCE, "view");
  const close = vi.spyOn(f.engine, "closeSession");
  const input = {
    type: "amble.stream.open",
    credential: f.credential,
    sourceId: SOURCE,
    grant: "view",
  };
  const remote = await admit(f.host, input);
  expect(remote.close).toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
  expect(meter.open).toHaveBeenCalledOnce();
  const local = liveSocket();
  f.host.attach(local, JSON.stringify(input), false);
  await flush();
  expect(local.close).not.toHaveBeenCalled();
  expect(meter.open).toHaveBeenCalledOnce();
  f.host.close();
});

test("unknown credentials read as unpaired, with only a public denial before close", async () => {
  const { host } = rig();
  const emitter = await admit(host, {
    type: "amble.stream.open",
    credential: "invalid",
    sourceId: SOURCE,
    grant: "view",
  });
  expect(sentTexts(emitter)).toEqual([
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_PAIRING_REQUIRED" }),
  ]);
  expect(emitter.close).toHaveBeenCalledWith(4003, "STREAM_PAIRING_REQUIRED");
  host.close();
});

test("a paired device without a source grant gets a sibling denial", async () => {
  const { host, credential } = rig();
  const emitter = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "view",
  });
  expect(sentTexts(emitter)).toEqual([
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_SIBLING_DENIED" }),
  ]);
  host.close();
});

test("a view grant never authorizes control input", async () => {
  const { host, grants, credential, deviceId } = rig();
  grants.grant(deviceId, SOURCE, "view");
  const emitter = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "control",
  });
  expect(sentTexts(emitter)).toEqual([
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_INPUT_DENIED" }),
  ]);
  host.close();
});

test("granted view lease opens, connects, reports status, and closes", async () => {
  const { host, grants, credential, deviceId } = rig();
  grants.grant(deviceId, SOURCE, "view");
  const opener = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "view",
  });
  const lease = JSON.parse(sentTexts(opener)[0]!);
  expect(typeof lease.token).toBe("string");
  expect(lease.grant).toBe("view");

  const status = await admit(host, {
    type: "amble.stream.status",
    credential,
    token: lease.token,
  });
  expect(sentTexts(status)).toEqual([JSON.stringify({ active: true })]);

  // A sibling source echo cannot rebind the lease on connect.
  const hijack = await admit(host, {
    type: "amble.stream.connect",
    credential,
    token: lease.token,
    sourceId: SIBLING,
  });
  expect(sentTexts(hijack)).toEqual([
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_SIBLING_DENIED" }),
  ]);

  const join = await admit(host, {
    type: "amble.stream.connect",
    credential,
    token: lease.token,
  });
  const ready = JSON.parse(sentTexts(join)[0]!);
  expect(ready.ready).toBe(true);
  expect(ready.session.sourceId).toBe(SOURCE);
  expect(ready.session.grant).toBe("view");

  const closer = await admit(host, {
    type: "amble.stream.close",
    credential,
    token: lease.token,
  });
  expect(sentTexts(closer)).toEqual([JSON.stringify({ closed: true })]);
  host.close();
});

test("app stream receives short-lived TURN servers after admission", async () => {
  const turn = { urls: "turn:relay.example:3478", username: "temporary", credential: "secret" };
  const lookup = vi.fn(async () => [turn]);
  const { host, grants, engine, credential, deviceId } = rig(lookup);
  const open = vi.spyOn(engine, "openSession");
  grants.grant(deviceId, SOURCE, "view");

  const socket = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "view",
  });

  expect(lookup).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ iceServers: [turn] }));
  expect(typeof JSON.parse(sentTexts(socket)[0]!).token).toBe("string");
  host.close();
});

test("revocation during TURN lookup cannot open an app stream", async () => {
  let resolveLookup!: (servers: StreamIceServer[]) => void;
  const { host, grants, engine, access, credential, deviceId } = rig(
    () =>
      new Promise((resolve) => {
        resolveLookup = resolve;
      }),
  );
  const open = vi.spyOn(engine, "openSession");
  grants.grant(deviceId, SOURCE, "view");
  const socket = liveSocket();
  host.attach(
    socket,
    JSON.stringify({
      type: "amble.stream.open",
      credential,
      sourceId: SOURCE,
      grant: "view",
    }),
  );
  await flush();
  access.revoke(deviceId);
  resolveLookup([]);
  await flush();

  expect(open).not.toHaveBeenCalled();
  expect(sentTexts(socket)).not.toContainEqual(expect.stringContaining("amble.stream.lease"));
  host.close();
});

/**
 * Continue an already-admitted socket. `attach` registers a `message` listener
 * holding the admission flag, so a follow-up frame must arrive as a socket
 * message; re-attaching would start admission over.
 */
async function send(
  host: PrivateStreamRelayHost,
  socket: ReturnType<typeof liveSocket>,
  frame: unknown,
) {
  socket.emit("message", JSON.stringify(frame));
  await flush();
  return socket;
}

test("a control lease accepts input, and a view lease is refused it", async () => {
  const { host, grants, engine, credential, deviceId } = rig();
  grants.grant(deviceId, SOURCE, "control");
  const opener = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "control",
  });
  const lease = JSON.parse(sentTexts(opener)[0]!);
  const join = await admit(host, { type: "amble.stream.connect", credential, token: lease.token });
  const engineSessionId = JSON.parse(sentTexts(join)[0]!).session.sessionId as string;
  const event = {
    kind: "pointer",
    x: 8192,
    y: 8192,
    button: "left",
    space: "normalized",
  } as const;

  const before = sentTexts(join).length;
  await send(host, join, {
    type: "amble.stream.input",
    credential,
    token: lease.token,
    event,
  });
  expect(sentTexts(join).slice(before)).toEqual([JSON.stringify({ ok: true })]);
  // The host engine, not the relay, received the event; the session is intact.
  expect(engine.getSession(engineSessionId)?.sourceId).toBe(SOURCE);
  host.close();
});

test("a view lease cannot send input, and a client cannot upgrade itself by asking", async () => {
  const { host, grants, credential, deviceId } = rig();
  grants.grant(deviceId, SOURCE, "view");
  const opener = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "view",
  });
  const lease = JSON.parse(sentTexts(opener)[0]!);
  const join = await admit(host, { type: "amble.stream.connect", credential, token: lease.token });

  const before = sentTexts(join).length;
  await send(host, join, {
    type: "amble.stream.input",
    credential,
    token: lease.token,
    event: { kind: "pointer", x: 8192, y: 8192, button: "left", space: "normalized" },
  });
  expect(sentTexts(join).slice(before)).toEqual([
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_INPUT_DENIED" }),
  ]);
  host.close();
});

test("revoking the paired device ends the live stream and its engine session", async () => {
  const { host, access, grants, engine, credential, deviceId } = rig();
  grants.grant(deviceId, SOURCE, "view");
  const opener = await admit(host, {
    type: "amble.stream.open",
    credential,
    sourceId: SOURCE,
    grant: "view",
  });
  const lease = JSON.parse(sentTexts(opener)[0]!);
  const join = await admit(host, {
    type: "amble.stream.connect",
    credential,
    token: lease.token,
  });
  const engineSessionId = JSON.parse(sentTexts(join)[0]!).session.sessionId as string;
  expect(engine.getSession(engineSessionId)?.sourceId).toBe(SOURCE);

  access.revoke(deviceId);
  await new Promise((resolve) => setTimeout(resolve, 0));

  // The host carries the public reason inside the authenticated channel
  // before terminating, because the relay may normalize close codes.
  expect(sentTexts(opener)).toContain(JSON.stringify({ type: "amble.stream.revoked" }));
  expect(opener.close).toHaveBeenCalledWith(4003, "STREAM_REVOKED");
  // Relay revocation drives engine teardown: the media session is gone.
  expect(engine.getSession(engineSessionId)).toBeNull();

  // The credential is dead too: later use reads as unpaired.
  const status = await admit(host, {
    type: "amble.stream.status",
    credential,
    token: lease.token,
  });
  expect(sentTexts(status)).toEqual([
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_PAIRING_REQUIRED" }),
  ]);
  host.close();
});

test("relay signals flow both ways on the admitted socket and stop on close", async () => {
  const { host, grants, engine, credential, deviceId, deliverSignal, viewerSinkCount } = rig();
  grants.grant(deviceId, SOURCE, "view");

  const socket = liveSocket();
  host.attach(
    socket,
    JSON.stringify({
      type: "amble.stream.open",
      credential,
      sourceId: SOURCE,
      grant: "view",
    }),
  );
  await flush();
  const lease = JSON.parse(sentTexts(socket)[0]!);
  expect(viewerSinkCount()).toBe(1);

  // Viewer -> engine: a later frame on the same socket revalidates and routes.
  socket.emit(
    "message",
    JSON.stringify({
      type: "amble.stream.signal",
      credential,
      token: lease.token,
      signal: { kind: "answer", sdp: "v=0" },
    }),
  );
  await flush();

  const joiner = await admit(host, {
    type: "amble.stream.connect",
    credential,
    token: lease.token,
  });
  const engineSessionId = JSON.parse(sentTexts(joiner)[0]!).session.sessionId as string;
  expect(engine.signalsFor(engineSessionId)).toBe(1);

  // Engine -> viewer: the bound sink writes a credential-free signal frame to
  // the socket that joined (the latest binding for this session).
  deliverSignal(engineSessionId, { kind: "offer", sdp: "v=0" });
  await flush();
  expect(sentTexts(joiner).at(-1)).toBe(
    JSON.stringify({ type: "amble.stream.signal", signal: { kind: "offer", sdp: "v=0" } }),
  );

  joiner.emit("close");
  expect(viewerSinkCount()).toBe(0);
  host.close();
});

test("a forged lease token cannot signal and is denied", async () => {
  const { host, grants, engine, credential, deviceId } = rig();
  grants.grant(deviceId, SOURCE, "view");
  const socket = liveSocket();
  host.attach(
    socket,
    JSON.stringify({
      type: "amble.stream.open",
      credential,
      sourceId: SOURCE,
      grant: "view",
    }),
  );
  await flush();

  socket.emit(
    "message",
    JSON.stringify({
      type: "amble.stream.signal",
      credential,
      token: "forged-token",
      signal: { kind: "answer", sdp: "v=0" },
    }),
  );
  await flush();
  expect(sentTexts(socket).at(-1)).toBe(
    JSON.stringify({ type: "amble.stream.denied", code: "STREAM_ACCESS_DENIED" }),
  );
  expect(socket.close).toHaveBeenCalledWith(4003, "STREAM_ACCESS_DENIED");
  expect(engine.signalsFor("stream-1")).toBe(0);
  host.close();
});

test.each([
  { transport: "local", remote: false },
  { transport: "direct", remote: false },
  { transport: "relay", remote: true },
  { transport: undefined, remote: true },
  { transport: "overlay", remote: true },
  { transport: "rtc", remote: true },
])(
  "successor97 saved-stream door meters $transport only from host ingress",
  async ({ transport, remote }) => {
    const meter = {
      open: vi.fn(async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      }),
    };
    const f = rig(undefined, meter);
    f.grants.grant(f.deviceId, SOURCE, "view");
    const peer = liveSocket();
    try {
      const door = createStreamRelayAdmission(() => f.host);
      expect(
        door(
          peer,
          JSON.stringify({
            type: "amble.stream.open",
            credential: f.credential,
            sourceId: SOURCE,
            grant: "view",
          }),
          transport,
        ),
      ).toBe(true);
      await flush();
      if (remote) {
        expect(meter.open).toHaveBeenCalledOnce();
        expect(peer.close).toHaveBeenCalled();
      } else {
        expect(meter.open).not.toHaveBeenCalled();
        expect(peer.close).not.toHaveBeenCalled();
        expect(sentTexts(peer).some((text) => typeof JSON.parse(text).token === "string")).toBe(
          true,
        );
      }
    } finally {
      f.host.close();
    }
  },
);

test("a Free or signed-out host refuses relayed streams but keeps local and LAN viewing", async () => {
  let paid = false;
  const f = rig(undefined, undefined, () => paid);
  f.grants.grant(f.deviceId, SOURCE, "view");
  const open = {
    type: "amble.stream.open",
    credential: f.credential,
    sourceId: SOURCE,
    grant: "view",
  };
  const relayed = await admit(f.host, open);
  expect(relayed.close).toHaveBeenCalledWith(4003, "STREAM_ACCESS_DENIED");
  const local = liveSocket();
  f.host.attach(local, JSON.stringify(open), false);
  await flush();
  expect(local.close).not.toHaveBeenCalled();
  paid = true;
  const paidRelay = await admit(f.host, open);
  expect(paidRelay.close).not.toHaveBeenCalled();
  paid = false;
  f.host.revokeRemoteIfDisallowed();
  expect(local.close).not.toHaveBeenCalled();
});
