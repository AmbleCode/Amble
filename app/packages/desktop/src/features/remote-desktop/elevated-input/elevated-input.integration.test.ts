import net, { createServer, type Server, type Socket } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import nodePath from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, test } from "vitest";
import {
  deriveElevatedSessionKey,
  enrollmentCodeFor,
  openElevatedInput,
  signElevatedTranscript,
  verifyElevatedTranscript,
} from "@getpaseo/protocol/desktop-elevated-crypto";
import {
  ELEVATED_CHANNEL_MAX_FRAME_BYTES,
  elevatedFrameMessage,
  encodeElevatedBase64,
  encodeElevatedMessage,
  parseElevatedHostMessage,
  parseElevatedViewerMessage,
  type ElevatedHostMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import type { ElevatedDeviceKeyStore } from "@getpaseo/protocol/desktop-elevated-device";
import {
  createFakeElevatedDeviceKeyStore,
  createFakeElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device-fake";
import {
  generateElevatedDeviceIdentity,
  type ElevatedDeviceIdentity,
} from "@getpaseo/protocol/desktop-elevated-device-key-store";
import {
  ElevatedPipeDecoder,
  encodeElevatedPipeFrame,
  encodeRawElevatedPipeFrame,
  ELEVATED_FRAME_TYPE,
  type ElevatedPipeFrame,
  type ElevatedRefusal,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import {
  elevatedServiceMayInject,
  type DesktopPermissionLevel,
  type ElevatedInputTarget,
} from "@getpaseo/protocol/desktop-permission-levels";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
// The viewer controller is app code with no app-only imports, so it runs here unchanged.
import {
  createElevatedInputController,
  type ElevatedInputController,
  type ElevatedInputTransport,
} from "../../../../../app/src/features/remote-desktop/remote-app/elevated-input-controller";
import { EngineCommandSinkAdapter } from "../stream-relay/engine-command-sink.js";
import { DesktopStreamEngine, type StreamCaptureStart } from "../stream-relay/engine.js";
import { createElevatedHostForEngine, type ElevatedHostLink } from "./channel-bridge.js";
import { createElevatedDeviceLinks, type ElevatedDeviceLinks } from "./device-links.js";
import { testPipePath } from "./test-pipe.js";

/**
 * Viewer controller -> real desktop engine and relay -> a TypeScript fake of the
 * native service on a REAL named pipe. The fake implements the service side with
 * the protocol reference crypto: it verifies the device signature against a
 * grant list, derives the key, opens sealed input with strictly increasing
 * counters and checks a fake target classifier against the saved level. It is
 * not the native service, so this proves the TypeScript halves and the wire
 * shapes against the reference, nothing about the C++ or a real prompt.
 */

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, label: string, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await wait(5);
  }
}

// ---------------------------------------------------------------------------
// The fake service

interface Delivered {
  level: DesktopPermissionLevel;
  target: ElevatedInputTarget;
  command: Record<string, unknown>;
}

const NATIVE_FIELDS: Record<string, readonly string[]> = {
  key: ["kind", "key", "code", "down", "vk"],
  mouse: ["kind", "action", "x", "y", "button", "normalized"],
  wheel: ["kind", "dx", "dy"],
  text: ["kind", "text", "units"],
};

/** Mirrors the native parser's allow-list: anything else is rejected, never guessed. */
function nativeShapeOk(command: unknown): command is Record<string, unknown> {
  if (typeof command !== "object" || command === null) return false;
  const record = command as Record<string, unknown>;
  const allowed = NATIVE_FIELDS[String(record.kind)];
  if (!allowed) return false;
  if (!Object.keys(record).every((key) => allowed.includes(key))) return false;
  if (record.kind === "mouse")
    return (
      ["move", "down", "up"].includes(String(record.action)) &&
      typeof record.x === "number" &&
      typeof record.y === "number" &&
      (record.button === undefined || ["left", "right", "middle"].includes(String(record.button)))
    );
  if (record.kind === "wheel")
    return (
      Number.isInteger(record.dx) &&
      Number.isInteger(record.dy) &&
      Math.abs(record.dx as number) <= 50 &&
      Math.abs(record.dy as number) <= 50 &&
      (record.dx !== 0 || record.dy !== 0)
    );
  if (record.kind === "text") return typeof record.text === "string" && record.text.length > 0;
  return typeof record.key === "string";
}

async function startFakeService(options: {
  grants: Map<string, DesktopPermissionLevel>;
  stall?: boolean;
  oversizeAfterHello?: boolean;
  /** An older service that refuses an unknown device instead of answering ENROLL_PENDING. */
  legacyUnknown?: boolean;
}) {
  const path = testPipePath();
  const identity: ElevatedDeviceIdentity = await generateElevatedDeviceIdentity();
  let target: ElevatedInputTarget = "credential-prompt";
  const delivered: Delivered[] = [];
  const dropped: Delivered[] = [];
  const badPlaintext: unknown[] = [];
  const requests: string[] = [];
  const closedByService: string[] = [];
  const forgotten: string[] = [];
  let connections = 0;
  const sockets = new Set<Socket>();

  const handle = (socket: Socket) => {
    connections += 1;
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    const decoder = new ElevatedPipeDecoder();
    let phase: "hello" | "proof" | "ready" | "closed" = "hello";
    let deviceKey = new Uint8Array();
    let values: Parameters<typeof signElevatedTranscript>[2] | undefined;
    let ephemeral: CryptoKey | undefined;
    let key: CryptoKey | undefined;
    let last = 0;
    let chain = Promise.resolve();
    const send = (frame: ElevatedPipeFrame) => socket.write(encodeElevatedPipeFrame(frame));
    const refuse = (code: ElevatedRefusal, why: string) => {
      phase = "closed";
      closedByService.push(why);
      send({ type: "refused", code });
      socket.end();
    };
    const cut = (why: string) => {
      phase = "closed";
      closedByService.push(why);
      socket.destroy();
    };

    const onHello = async (frame: ElevatedPipeFrame) => {
      {
        if (frame.type === "forget") {
          forgotten.push(hex(frame.deviceKey));
          options.grants.delete(hex(frame.deviceKey));
          phase = "closed";
          send({ type: "forget", deviceKey: frame.deviceKey });
          socket.end();
          return;
        }
        if (frame.type !== "hello-device") return refuse("malformed", "not-hello");
        deviceKey = frame.deviceKey;
        requests.push(hex(deviceKey));
        const saved = options.grants.get(hex(deviceKey));
        if (!saved && !options.legacyUnknown) {
          // The contract: record the request, name the identity, sign nothing, close.
          phase = "closed";
          closedByService.push("enroll-pending");
          send({ type: "enroll-pending", serviceKey: identity.publicKey });
          socket.end();
          return;
        }
        if (!saved) return refuse("unknown-device", "unknown-device");
        if (saved === "standard") return refuse("not-granted", "not-granted");
        if (options.stall) return; // accepted, never answered
        if (options.oversizeAfterHello) {
          socket.write(Buffer.from([0x00, 0x30, 0x00, 0x00, 0x02]));
          return;
        }
        const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, [
          "deriveBits",
        ]);
        ephemeral = pair.privateKey;
        const serviceEphemeral = new Uint8Array(
          await crypto.subtle.exportKey("raw", pair.publicKey),
        );
        const challenge = new Uint8Array(randomBytes(32));
        values = {
          deviceKey,
          serviceKey: identity.publicKey,
          deviceEphemeral: frame.deviceEphemeral,
          serviceEphemeral,
          challenge,
        };
        const serviceSignature = await signElevatedTranscript(
          identity.privateKey,
          "service",
          values,
        );
        phase = "proof";
        send({
          type: "hello-service",
          serviceKey: identity.publicKey,
          serviceEphemeral,
          challenge,
          serviceSignature,
        });
        return;
      }
    };
    const onProof = async (frame: ElevatedPipeFrame) => {
      {
        if (frame.type !== "device-proof" || !values || !ephemeral)
          return refuse("malformed", "not-proof");
        // Verified against the granted key before any session key exists.
        if (!(await verifyElevatedTranscript(deviceKey, "device", values, frame.deviceSignature)))
          return refuse("bad-signature", "bad-signature");
        const saved = options.grants.get(hex(deviceKey));
        if (!saved || saved === "standard") return refuse("not-granted", "not-granted");
        key = await deriveElevatedSessionKey(ephemeral, values.deviceEphemeral, values);
        phase = "ready";
        send({ type: "ready", level: saved });
      }
    };
    const onSealed = async (frame: ElevatedPipeFrame) => {
      if (frame.type !== "sealed-input" || !key) return refuse("malformed", "not-sealed");
      if (frame.counter <= last) return cut("counter-not-increasing");
      // The saved level is read again for every frame: lowering takes effect at once.
      const saved = options.grants.get(hex(deviceKey));
      if (!saved || saved === "standard") return refuse("not-granted", "lowered");
      const opened = await openElevatedInput(key, "to-service", last, frame.counter, frame.sealed);
      if (!opened) return cut("authentication-failed");
      last = frame.counter;
      let command: unknown;
      try {
        command = JSON.parse(new TextDecoder().decode(opened));
      } catch {
        badPlaintext.push(null);
        return;
      }
      if (!nativeShapeOk(command)) {
        badPlaintext.push(command);
        return;
      }
      const record: Delivered = { level: saved, target, command };
      // The target is checked for every event against the level saved right now.
      if (elevatedServiceMayInject(saved, target)) delivered.push(record);
      else dropped.push(record);
    };
    const onFrame = (frame: ElevatedPipeFrame) => {
      if (phase === "closed") return Promise.resolve();
      if (phase === "hello") return onHello(frame);
      if (phase === "proof") return onProof(frame);
      return onSealed(frame);
    };

    socket.on("data", (chunk) => {
      let frames: ElevatedPipeFrame[];
      try {
        frames = decoder.push(chunk);
      } catch {
        return cut("bad-framing");
      }
      for (const frame of frames)
        chain = chain.then(() => onFrame(frame)).catch(() => cut("error"));
    });
  };

  const server: Server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(path, resolve));
  return {
    path,
    identity,
    delivered,
    dropped,
    badPlaintext,
    requests,
    closedByService,
    forgotten,
    sockets,
    get connections() {
      return connections;
    },
    setTarget: (next: ElevatedInputTarget) => {
      target = next;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

// ---------------------------------------------------------------------------
// The desktop host: the real engine, sink and relay, with a fake capture pipeline

interface Host {
  engine: DesktopStreamEngine;
  sink: EngineCommandSinkAdapter;
  link: ElevatedHostLink;
  started: () => StreamCaptureStart;
  applied: StreamInputEvent[];
  toViewer: string[];
  lease: (ttlMs: number) => void;
  advance: (ms: number) => void;
  connectCalls: string[];
  close: () => Promise<void>;
}

async function startHost(options: {
  pipe: string;
  grant?: "view" | "control";
  withElevated?: boolean;
  relay?: { handshakeTimeoutMs?: number; connectTimeoutMs?: number };
  principalId?: string;
  links?: ElevatedDeviceLinks;
}): Promise<Host> {
  let time = 50_000;
  const applied: StreamInputEvent[] = [];
  const toViewer: string[] = [];
  const connectCalls: string[] = [];
  let started!: StreamCaptureStart;
  let engine!: DesktopStreamEngine;
  const link =
    options.withElevated === false
      ? undefined
      : createElevatedHostForEngine({
          authorized: (id) => engine.elevatedAuthorized(id),
          deviceOf: (id) => engine.sessionOwner(id),
          ...(options.links ? { links: options.links } : {}),
          relay: {
            path: options.pipe,
            connect: (target: string) => {
              connectCalls.push(target);
              return net.connect(target);
            },
            ...options.relay,
          },
        });
  engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", kind: "command", title: "Display" }],
      has: (id) => id === "display",
    },
    capabilities: { encoders: ["software"], directInput: true as const },
    nowMs: () => time,
    ...(link ? { elevated: link } : {}),
    pipeline: {
      start: async (input) => {
        started = input;
        return {
          applyInput: (event) => {
            applied.push(event);
            return { status: "accepted" as const };
          },
          releaseInput: () => {},
          signal: () => true,
          sendElevated: (text: string) => void toViewer.push(text),
          stop: async () => {},
        };
      },
    },
  });
  const sink = new EngineCommandSinkAdapter(engine);
  const opened = await sink.open({
    type: "stream.engine.open.request",
    requestId: "r",
    sessionId: "daemon-session",
    sourceId: "display",
    grant: options.grant ?? "control",
    directInput: true,
    ...(options.principalId ? { principalId: options.principalId } : {}),
  });
  await Promise.resolve();
  if (opened.status !== "opened") throw new Error("expected session");
  const lease = (ttlMs: number) =>
    sink.inputLease({
      type: "stream.engine.input.lease",
      sessionId: "daemon-session",
      issuedAtMs: time,
      ttlMs,
    });
  if ((options.grant ?? "control") === "control") lease(1_000);
  return {
    engine,
    sink,
    link: link as ElevatedHostLink,
    started: () => started,
    applied,
    toViewer,
    lease,
    advance: (ms) => {
      time += ms;
    },
    connectCalls,
    close: async () => {
      link?.close();
      await engine.close();
    },
  };
}

// ---------------------------------------------------------------------------
// The viewer: the real controller on an in-memory copy of the direct channel

interface Viewer {
  controller: ElevatedInputController;
  /** Events the controller did not take: what ordinary input would carry. */
  ordinary: StreamInputEvent[];
  offer: (event: StreamInputEvent) => void;
  sentToHost: string[];
  hostMessages: ElevatedHostMessage[];
  pins: ReturnType<typeof createFakeElevatedServicePins>;
  store: ElevatedDeviceKeyStore;
  devicePublic: Uint8Array;
}

async function startViewer(
  host: Host,
  options: {
    /** Rewrites one outgoing message into what actually reaches the host. */
    mutate?: (text: string, index: number) => string[];
    /** An old host: the messages go nowhere. */
    oldHost?: boolean;
    pinTo?: Uint8Array | null;
    /** Whether the captured surface is the whole virtual screen; defaults to one display. */
    covers?: () => boolean;
    store?: ElevatedDeviceKeyStore;
    controller?: { openTimeoutMs?: number; handshakeTimeoutMs?: number; retryAfterMs?: number };
  } = {},
): Promise<Viewer> {
  const store = options.store ?? (await createFakeElevatedDeviceKeyStore());
  const pins = createFakeElevatedServicePins();
  if (options.pinTo) await pins.set("computer", options.pinTo);
  const ordinary: StreamInputEvent[] = [];
  const sentToHost: string[] = [];
  const hostMessages: ElevatedHostMessage[] = [];
  const handlers = new Set<(message: ElevatedHostMessage) => void>();
  let outgoing = 0;
  const deliverToHost = (text: string) => {
    sentToHost.push(text);
    if (options.oldHost) return;
    const message = parseElevatedViewerMessage(text);
    // The capture window drops what it cannot parse; the engine never sees it.
    if (message) host.started().onElevated?.(message);
  };
  // What the real capture handle does with `sendElevated`.
  const pump = setInterval(() => {
    for (const text of host.toViewer.splice(0)) {
      const message = parseElevatedHostMessage(text);
      if (!message) continue;
      hostMessages.push(message);
      for (const handler of Array.from(handlers)) handler(message);
    }
  }, 2);
  const transport: ElevatedInputTransport = {
    send: (text) => {
      const parts = options.mutate ? options.mutate(text, outgoing) : [text];
      outgoing += 1;
      for (const part of parts) deliverToHost(part);
      return true;
    },
    onMessage: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
  const controller = createElevatedInputController({
    store,
    pins,
    computerId: "computer",
    transport,
    pointerCoversScreen: options.covers ?? (() => true),
    fallback: (events) => ordinary.push(...events),
    openTimeoutMs: 400,
    handshakeTimeoutMs: 2000,
    retryAfterMs: 60_000,
    idleCloseMs: 60_000,
    ...options.controller,
  });
  cleanups.push(async () => {
    clearInterval(pump);
    controller.stop();
  });
  return {
    controller,
    ordinary,
    offer: (event) => {
      if (!controller.send(event)) ordinary.push(event);
    },
    sentToHost,
    hostMessages,
    pins,
    store,
    devicePublic: await store.getPublicKey(),
  };
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0).toReversed()) await clean();
});

async function world(
  levels: DesktopPermissionLevel | "none",
  options: {
    grant?: "view" | "control";
    stall?: boolean;
    oversizeAfterHello?: boolean;
    legacyUnknown?: boolean;
    noService?: boolean;
    withElevated?: boolean;
    relay?: { handshakeTimeoutMs?: number };
    principalId?: string;
    /** Where the host records which key each paired device used. */
    linksFile?: string;
    viewer?: Parameters<typeof startViewer>[1];
    pinned?: boolean;
  } = {},
) {
  const grants = new Map<string, DesktopPermissionLevel>();
  const store = options.viewer?.store ?? (await createFakeElevatedDeviceKeyStore());
  const devicePublic = await store.getPublicKey();
  if (levels !== "none") grants.set(hex(devicePublic), levels);
  const service = await startFakeService({
    grants,
    ...(options.stall ? { stall: true } : {}),
    ...(options.oversizeAfterHello ? { oversizeAfterHello: true } : {}),
    ...(options.legacyUnknown ? { legacyUnknown: true } : {}),
  });
  cleanups.push(() => service.close());
  const pipe = options.noService ? testPipePath() : service.path;
  const links = options.linksFile
    ? createElevatedDeviceLinks({ file: options.linksFile, connect: () => net.connect(pipe) })
    : undefined;
  const host = await startHost({
    pipe,
    ...(options.principalId ? { principalId: options.principalId } : {}),
    ...(links ? { links } : {}),
    ...(options.grant ? { grant: options.grant } : {}),
    ...(options.withElevated === false ? { withElevated: false } : {}),
    relay: { handshakeTimeoutMs: 400, connectTimeoutMs: 400, ...options.relay },
  });
  cleanups.push(() => host.close());
  const viewer = await startViewer(host, {
    store,
    ...(options.pinned === false ? {} : { pinTo: service.identity.publicKey }),
    ...options.viewer,
  });
  return { service, host, viewer, grants, devicePublic };
}

const click = (down: boolean): StreamInputEvent => ({
  kind: "pointer",
  x: 4000,
  y: 9000,
  button: "left",
  down,
  space: "normalized",
});
const move: StreamInputEvent = { kind: "pointer", x: 4000, y: 9000, space: "normalized" };

// ---------------------------------------------------------------------------

test("security-prompts level delivers a click, key, text and wheel to a credential prompt", async () => {
  const { service, viewer, host } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(move);
  viewer.offer(click(true));
  viewer.offer(click(false));
  await until(() => viewer.controller.status().phase === "ready", "ready");
  viewer.offer({ kind: "key", key: "Escape", code: "Escape", down: true });
  viewer.offer({ kind: "key", key: "Escape", code: "Escape", down: false });
  viewer.offer({ kind: "text", text: "1234" });
  viewer.offer({ kind: "scroll", dx: 0, dy: 3 });
  await until(() => service.delivered.length === 6, "six delivered events");
  expect(service.delivered.map((d) => d.command)).toEqual([
    { kind: "mouse", action: "down", x: 4000, y: 9000, button: "left", normalized: true },
    { kind: "mouse", action: "up", x: 4000, y: 9000, button: "left", normalized: true },
    { kind: "key", key: "Escape", code: "Escape", down: true },
    { kind: "key", key: "Escape", code: "Escape", down: false },
    { kind: "text", text: "1234" },
    { kind: "wheel", dx: 0, dy: 3 },
  ]);
  expect(service.delivered.every((d) => d.target === "credential-prompt")).toBe(true);
  expect(service.delivered.every((d) => d.level === "security-prompts")).toBe(true);
  expect(service.badPlaintext).toEqual([]);
  expect(service.dropped).toEqual([]);
  // The pointer move stayed ordinary input; the sealed events were not sent twice.
  expect(viewer.ordinary).toEqual([move]);
  // The host never saw an elevated event as ordinary input.
  expect(host.applied).toEqual([]);
});

test("outside a protected window the same events stay ordinary and no service session exists", async () => {
  const { service, viewer } = await world("security-prompts");
  const events = [move, click(true), click(false), { kind: "text", text: "a" } as const];
  for (const event of events) viewer.offer(event);
  await wait(60);
  expect(viewer.ordinary).toEqual(events);
  expect(service.connections).toBe(0);
  expect(viewer.sentToHost).toEqual([]);
});

test("a press sent elevated is released elevated even after the window stops being protected", async () => {
  const { service, viewer } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "press");
  viewer.controller.setProtected(false);
  viewer.offer(click(false));
  await until(() => service.delivered.length === 2, "release");
  expect(service.delivered[1]!.command).toMatchObject({ action: "up" });
  expect(viewer.ordinary).toEqual([]);
});

test("a target the saved level does not reach is dropped by the service, not delivered", async () => {
  const { service, viewer } = await world("security-prompts");
  service.setTarget("administrator-window");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.dropped.length === 1, "drop");
  expect(service.delivered).toEqual([]);
});

test("a granted device with no pin is shown the code and pins nothing by itself", async () => {
  const { service, viewer, devicePublic } = await world("security-prompts", { pinned: false });
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => viewer.controller.status().phase === "enrolling", "enrolling");
  expect(viewer.controller.status().code).toBe(
    await enrollmentCodeFor(devicePublic, service.identity.publicKey),
  );
  expect(await viewer.pins.get("computer")).toBeNull();
  expect(viewer.ordinary).toEqual([click(true)]);
  expect(service.delivered).toEqual([]);
});

test("the same device at standard level is refused and nothing is delivered", async () => {
  const { service, viewer } = await world("standard");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  viewer.offer(click(false));
  await until(() => viewer.controller.status().phase === "refused", "refused");
  expect(viewer.controller.status()).toMatchObject({ phase: "refused", refusal: "not-granted" });
  expect(service.delivered).toEqual([]);
  // What was held goes to ordinary input, and nothing more is sent sealed.
  expect(viewer.ordinary).toEqual([click(true), click(false)]);
  viewer.offer(click(true));
  expect(viewer.ordinary.length).toBe(3);
  await wait(40);
  expect(service.delivered).toEqual([]);
});

test("an older service that refuses an unknown device is still handled as a refusal", async () => {
  const { service, viewer, devicePublic } = await world("none", { legacyUnknown: true });
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => viewer.controller.status().phase === "refused", "refused");
  expect(viewer.controller.status().refusal).toBe("unknown-device");
  expect(service.requests).toEqual([hex(devicePublic)]);
  expect(viewer.ordinary).toEqual([click(true)]);
});

test("a service key that differs from the pin is not trusted", async () => {
  const { service, viewer } = await world("security-prompts", { pinned: false });
  await viewer.pins.set("computer", (await generateElevatedDeviceIdentity()).publicKey);
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
  expect(viewer.controller.status().reason).toBe("service-key-mismatch");
  expect(service.delivered).toEqual([]);
  expect(viewer.ordinary).toEqual([click(true)]);
});

test("a view-only session is refused before any pipe connection, and has no elevated channel handler", async () => {
  const { service, host } = await world("security-prompts", { grant: "view" });
  expect(host.started().onElevated).toBeUndefined();
  expect(host.engine.elevatedAuthorized(host.started().sessionId)).toBe(false);
  const sent: string[] = [];
  host.link.message(host.started().sessionId, { type: "elevated-open" }, (text) => sent.push(text));
  await until(() => sent.length === 1, "answer");
  expect(parseElevatedHostMessage(sent[0])).toEqual({
    type: "elevated-open-result",
    status: "denied",
  });
  expect(service.connections).toBe(0);
  expect(host.connectCalls).toEqual([]);
});

test("a session the daemon has not confirmed, or whose lease lapsed, is refused", async () => {
  const { service, host, viewer } = await world("security-prompts");
  host.advance(2_000); // the daemon stopped confirming
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
  expect(viewer.controller.status().reason).toBe("denied");
  expect(service.connections).toBe(0);
  expect(viewer.ordinary).toEqual([click(true)]);
});

test("withdrawing control mid session ends the service session and stops delivery", async () => {
  const { service, host, viewer } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "first");
  host.lease(0);
  await until(() => viewer.controller.status().phase === "ended", "ended");
  await until(() => service.sockets.size === 0, "pipe closed");
  viewer.offer(click(false));
  await wait(40);
  expect(service.delivered.length).toBe(1);
  // The release the viewer owed goes ordinary because the session is gone.
  expect(viewer.ordinary).toEqual([click(false)]);
});

test("a stalled daemon confirmation cuts the next frame off", async () => {
  const { service, host, viewer } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "first");
  host.advance(5_000);
  viewer.offer({ kind: "key", key: "a", down: true });
  await until(() => viewer.controller.status().phase === "ended", "ended");
  expect(service.delivered.length).toBe(1);
});

test("the session ending closes the pipe connection", async () => {
  const { service, host, viewer } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "first");
  expect(service.sockets.size).toBe(1);
  host.sink.stop("daemon-session");
  await until(() => service.sockets.size === 0, "pipe closed");
});

test("lowering the saved level mid session stops delivery and the viewer stops sending", async () => {
  const { service, grants, viewer, devicePublic } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "first");
  grants.set(hex(devicePublic), "standard");
  viewer.offer(click(false));
  await until(() => viewer.controller.status().phase === "refused", "refused");
  expect(viewer.controller.status().refusal).toBe("not-granted");
  expect(service.delivered.length).toBe(1);
  expect(service.closedByService).toContain("lowered");
  viewer.offer(click(true));
  await wait(40);
  expect(service.delivered.length).toBe(1);
  expect(viewer.ordinary.at(-1)).toEqual(click(true));
});

describe("elevated input: a misbehaving path is cut off", () => {
  const frameOf = (text: string) => parseElevatedViewerMessage(text);
  const isSealed = (text: string) => {
    const message = frameOf(text);
    return message?.type === "elevated-frame" && Buffer.from(message.frame, "base64")[4] === 6;
  };

  async function attack(mutate: (text: string, sealedIndex: number) => string[]) {
    let sealed = 0;
    const w = await world("security-prompts", {
      viewer: {
        mutate: (text) => (isSealed(text) ? mutate(text, sealed++) : [text]),
      },
    });
    w.viewer.controller.setProtected(true);
    w.viewer.offer({ kind: "key", key: "a", down: true });
    await until(() => w.viewer.controller.status().phase === "ready", "ready");
    for (const key of ["b", "c", "d"] as const) w.viewer.offer({ kind: "key", key, down: true });
    await until(() => w.service.closedByService.length > 0, "cut off");
    return w;
  }

  test("a replayed frame ends the connection and is not delivered twice", async () => {
    const w = await attack((text, index) => (index === 1 ? [text, text] : [text]));
    expect(w.service.closedByService).toEqual(["counter-not-increasing"]);
    expect(w.service.delivered.map((d) => d.command.key)).toEqual(["a", "b"]);
    await until(() => w.viewer.controller.status().phase === "ended", "viewer ended");
  });

  test("a reordered frame ends the connection and the late frame is not delivered", async () => {
    let held: string | undefined;
    const w = await attack((text, index) => {
      if (index === 1) {
        held = text;
        return [];
      }
      if (index === 2) return [text, held!];
      return [text];
    });
    expect(w.service.closedByService).toEqual(["counter-not-increasing"]);
    expect(w.service.delivered.map((d) => d.command.key)).toEqual(["a", "c"]);
  });

  test("a tampered frame ends the connection and is not delivered", async () => {
    const w = await attack((text, index) => {
      if (index !== 1) return [text];
      const message = parseElevatedViewerMessage(text)!;
      if (message.type !== "elevated-frame") return [text];
      const bytes = Buffer.from(message.frame, "base64");
      bytes[bytes.length - 1]! ^= 1;
      return [encodeElevatedMessage(elevatedFrameMessage(bytes))];
    });
    expect(w.service.closedByService).toEqual(["authentication-failed"]);
    expect(w.service.delivered.map((d) => d.command.key)).toEqual(["a"]);
    await until(() => w.viewer.controller.status().phase === "ended", "viewer ended");
  });
});

test("a frame over the channel bound is dropped at the edge and the session carries on", async () => {
  const { service, viewer } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "first");
  const huge = encodeElevatedBase64(new Uint8Array(ELEVATED_CHANNEL_MAX_FRAME_BYTES + 3));
  expect(
    parseElevatedViewerMessage(JSON.stringify({ type: "elevated-frame", frame: huge })),
  ).toBeNull();
  viewer.offer(click(false));
  await until(() => service.delivered.length === 2, "second");
});

test("a frame inside the channel bound that is not a valid pipe frame ends the relay session", async () => {
  const { host, viewer, service } = await world("security-prompts");
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => service.delivered.length === 1, "first");
  // 4200 bytes: fits the channel, but no pipe frame of this type may be that long.
  const frame = encodeRawElevatedPipeFrame(ELEVATED_FRAME_TYPE.sealedInput, new Uint8Array(4200));
  host.started().onElevated?.({ type: "elevated-frame", frame: encodeElevatedBase64(frame) });
  await until(
    () => viewer.hostMessages.some((m) => m.type === "elevated-end" && m.reason === "malformed"),
    "malformed end",
  );
  await until(() => service.sockets.size === 0, "pipe closed");
});

test("an oversize frame from the service ends the session", async () => {
  const { viewer, service } = await world("security-prompts", { oversizeAfterHello: true });
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
  expect(service.delivered).toEqual([]);
  expect(viewer.ordinary).toEqual([click(true)]);
});

test("a service that accepts and never answers times out and input stays ordinary", async () => {
  const { viewer, service } = await world("security-prompts", { stall: true });
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  viewer.offer(click(false));
  await until(() => viewer.controller.status().phase === "unavailable", "unavailable", 4000);
  expect(viewer.hostMessages.some((m) => m.type === "elevated-end" && m.reason === "timeout")).toBe(
    true,
  );
  expect(viewer.ordinary).toEqual([click(true), click(false)]);
  expect(service.delivered).toEqual([]);
});

describe("elevated input: no service installed", () => {
  const script: StreamInputEvent[] = [
    move,
    click(true),
    { kind: "key", key: "a", down: true },
    move,
    click(false),
    { kind: "key", key: "a", down: false },
    { kind: "text", text: "hi" },
    { kind: "scroll", dx: 0, dy: 1 },
  ];

  test("the pipe being absent falls back with exactly the ordinary sequence", async () => {
    const { viewer, host } = await world("security-prompts", { noService: true });
    viewer.controller.setProtected(true);
    for (const event of script) viewer.offer(event);
    await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
    expect(viewer.ordinary).toEqual(script);
    expect(viewer.controller.status().reason).toBe("unavailable");
    // Later events are ordinary at once and nothing else is attempted.
    const attempts = host.connectCalls.length;
    for (const event of script) viewer.offer(event);
    expect(viewer.ordinary).toEqual([...script, ...script]);
    expect(host.connectCalls.length).toBe(attempts);
  });

  test("a host that cannot offer elevated input answers unavailable and ordinary input is unchanged", async () => {
    const { viewer, host } = await world("security-prompts", { withElevated: false });
    viewer.controller.setProtected(true);
    for (const event of script) viewer.offer(event);
    await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
    expect(viewer.hostMessages).toEqual([{ type: "elevated-open-result", status: "unavailable" }]);
    expect(viewer.ordinary).toEqual(script);
    expect(host.connectCalls).toEqual([]);
  });

  test("an old host that ignores the messages is detected as absent and never asked twice", async () => {
    const { viewer } = await world("security-prompts", { viewer: { oldHost: true } });
    viewer.controller.setProtected(true);
    for (const event of script) viewer.offer(event);
    await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
    expect(viewer.controller.status().reason).toBe("absent");
    expect(viewer.ordinary).toEqual(script);
    expect(viewer.sentToHost.length).toBe(1);
    viewer.controller.setProtected(false);
    viewer.controller.setProtected(true);
    await wait(30);
    expect(viewer.sentToHost.length).toBe(1);
  });

  test("ordinary input never touches the elevated path, with or without a service", async () => {
    for (const noService of [true, false]) {
      const { host } = await world("security-prompts", { noService });
      host.started().onInput?.({ kind: "key", key: "a", down: true });
      host.started().onInput?.(click(true));
      expect(host.applied.length).toBe(2);
      expect(host.connectCalls).toEqual([]);
      expect(host.toViewer).toEqual([]);
    }
  });
});

describe("elevated input: more than one display", () => {
  test("pointer events stay ordinary and never reach the service; keys, text and wheel still go elevated", async () => {
    const { service, viewer } = await world("security-prompts", {
      viewer: { covers: () => false },
    });
    viewer.controller.setProtected(true);
    const events: StreamInputEvent[] = [
      click(true),
      click(false),
      { kind: "key", key: "Escape", code: "Escape", down: true },
      { kind: "key", key: "Escape", code: "Escape", down: false },
      { kind: "text", text: "12" },
    ];
    for (const event of events) viewer.offer(event);
    await until(() => service.delivered.length === 3, "keys and text");
    expect(service.delivered.map((d) => d.command.kind)).toEqual(["key", "key", "text"]);
    expect(service.badPlaintext).toEqual([]);
    expect(viewer.ordinary).toEqual([click(true), click(false)]);
  });

  test("a display added while a button is held ends the session instead of releasing elsewhere", async () => {
    let one = true;
    const { service, viewer } = await world("security-prompts", { viewer: { covers: () => one } });
    viewer.controller.setProtected(true);
    viewer.offer(click(true));
    await until(() => service.delivered.length === 1, "press");
    one = false;
    viewer.offer(click(false));
    expect(viewer.controller.status()).toMatchObject({ phase: "ended", reason: "display-changed" });
    await until(() => service.sockets.size === 0, "pipe closed");
    expect(service.delivered.length).toBe(1);
    expect(viewer.ordinary).toEqual([click(false)]);
  });

  test("a pointer in screen pixels is never elevated", async () => {
    const { service, viewer } = await world("security-prompts");
    viewer.controller.setProtected(true);
    const pixels: StreamInputEvent = { kind: "pointer", x: 10, y: 10, down: true, button: "left" };
    viewer.offer(pixels);
    await wait(60);
    expect(service.delivered).toEqual([]);
    expect(viewer.ordinary).toEqual([pixels]);
  });
});

test("removing a paired device takes its key away from the service", async () => {
  const folder = await mkdtemp(nodePath.join(os.tmpdir(), "elevated-revoke-"));
  cleanups.push(() => rm(folder, { recursive: true, force: true }));
  const { service, viewer, host, devicePublic } = await world("security-prompts", {
    principalId: "paired-phone",
    linksFile: nodePath.join(folder, "links.json"),
  });
  viewer.controller.setProtected(true);
  viewer.offer(click(true));
  await until(() => viewer.controller.status().phase === "ready", "ready");
  // What the daemon's removal becomes on this side: the paired device's own id.
  host.sink.forgetDevice("paired-phone");
  await until(() => service.forgotten.length === 1, "the forget frame");
  expect(service.forgotten).toEqual([hex(devicePublic)]);
});

describe("elevated input: enrollment end to end", () => {
  async function unknown(pinned = false) {
    const w = await world("none", {
      pinned,
      viewer: { controller: { retryAfterMs: 60 } },
    });
    return w;
  }

  test("confirming while the computer is locked asks the service again at once", async () => {
    const { service, viewer } = await unknown();
    viewer.controller.setLocked(true);
    await until(() => viewer.controller.status().phase === "enrolling", "enrolling");
    expect(await viewer.controller.confirmEnrollment()).toBe(true);
    await until(() => service.connections === 2, "a second attempt");
  });

  test("unknown device, pending, code shown, confirmed, admin grants, next attempt delivers the click", async () => {
    const { service, viewer, grants, devicePublic } = await unknown();
    viewer.controller.setProtected(true);
    viewer.offer(click(true));
    await until(() => viewer.controller.status().phase === "enrolling", "enrolling");
    // The service recorded the request, signed nothing, and closed.
    expect(service.requests).toEqual([hex(devicePublic)]);
    expect(service.closedByService).toEqual(["enroll-pending"]);
    const code = viewer.controller.status().code;
    expect(code).toBe(await enrollmentCodeFor(devicePublic, service.identity.publicKey));
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){5}$/);
    // Held input went back to ordinary input; nothing is pinned yet.
    expect(viewer.ordinary).toEqual([click(true)]);
    expect(await viewer.pins.get("computer")).toBeNull();
    // The person matches the code, then confirms.
    expect(await viewer.controller.confirmEnrollment()).toBe(true);
    expect(await viewer.pins.get("computer")).toEqual(service.identity.publicKey);
    // The computer has not granted yet: the service answers pending again, and the controller waits.
    await until(() => viewer.controller.status().phase === "waiting", "waiting");
    expect(service.connections).toBe(2);
    // The administrator grants at the computer.
    grants.set(hex(devicePublic), "security-prompts");
    await wait(80); // past the back-off
    viewer.controller.setProtected(false);
    viewer.controller.setProtected(true);
    viewer.offer(click(true));
    viewer.offer(click(false));
    await until(() => service.delivered.length === 2, "delivery after the grant");
    expect(viewer.controller.status().phase).toBe("ready");
    expect(service.delivered[0]!.command).toMatchObject({ kind: "mouse", action: "down" });
    expect(service.connections).toBe(3);
  });

  test("cancel discards: nothing pinned, a back-off applies, and confirm then does nothing", async () => {
    const { service, viewer } = await unknown();
    viewer.controller.setProtected(true);
    await until(() => viewer.controller.status().phase === "enrolling", "enrolling");
    viewer.controller.cancelEnrollment();
    expect(viewer.controller.status().phase).toBe("idle");
    expect(await viewer.controller.confirmEnrollment()).toBe(false);
    expect(await viewer.pins.get("computer")).toBeNull();
    // Inside the back-off a protected window does not ask the service again.
    viewer.controller.setProtected(false);
    viewer.controller.setProtected(true);
    await wait(20);
    expect(service.connections).toBe(1);
    expect(viewer.controller.status().phase).toBe("idle");
  });

  test("a code that does not match is never pinned: only the person's confirmation pins, and only the shown key", async () => {
    const { service, viewer } = await unknown();
    viewer.controller.setProtected(true);
    await until(() => viewer.controller.status().phase === "enrolling", "enrolling");
    for (let i = 0; i < 5; i += 1) {
      viewer.controller.setProtected(false);
      viewer.controller.setProtected(true);
    }
    await wait(30);
    expect(await viewer.pins.get("computer")).toBeNull();
    expect(viewer.controller.status().phase).toBe("enrolling");
    // Declining is cancelling; confirming pins exactly the key whose code was shown.
    expect(await viewer.controller.confirmEnrollment()).toBe(true);
    expect(await viewer.pins.get("computer")).toEqual(service.identity.publicKey);
  });

  test("a service key that changes after the pin is a hard failure, never re-pinned, never retried", async () => {
    const { service, viewer } = await unknown();
    const old = (await generateElevatedDeviceIdentity()).publicKey;
    await viewer.pins.set("computer", old);
    viewer.controller.setProtected(true);
    await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
    expect(viewer.controller.status().reason).toBe("service-key-mismatch");
    await wait(100); // past the normal back-off
    for (let i = 0; i < 4; i += 1) {
      viewer.controller.setProtected(false);
      viewer.controller.setProtected(true);
    }
    await wait(40);
    expect(service.connections).toBe(1);
    expect(await viewer.pins.get("computer")).toEqual(old);
    expect(viewer.controller.status().phase).toBe("unavailable");
  });

  test("flooding protected-window changes while waiting or enrolling never loops", async () => {
    const { service, viewer } = await world("none", {
      pinned: false,
      viewer: { controller: { retryAfterMs: 10_000 } },
    });
    viewer.controller.setProtected(true);
    await until(() => viewer.controller.status().phase === "enrolling", "enrolling");
    for (let i = 0; i < 30; i += 1) {
      viewer.controller.setProtected(false);
      viewer.controller.setProtected(true);
      viewer.offer(click(true));
    }
    await viewer.controller.confirmEnrollment();
    await until(() => viewer.controller.status().phase === "waiting", "waiting");
    for (let i = 0; i < 30; i += 1) {
      viewer.controller.setProtected(false);
      viewer.controller.setProtected(true);
    }
    await wait(60);
    expect(service.connections).toBe(2);
    expect(viewer.controller.status().phase).toBe("waiting");
  });

  test("an old or absent host leaves enrollment out of it entirely", async () => {
    const { service, viewer } = await world("none", { pinned: false, viewer: { oldHost: true } });
    viewer.controller.setProtected(true);
    viewer.offer(click(true));
    await until(() => viewer.controller.status().phase === "unavailable", "unavailable");
    expect(viewer.controller.status().reason).toBe("absent");
    expect(await viewer.controller.confirmEnrollment()).toBe(false);
    expect(viewer.ordinary).toEqual([click(true)]);
    expect(service.connections).toBe(0);
  });
});
