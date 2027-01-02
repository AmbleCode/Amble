import { afterEach, describe, expect, test, vi } from "vitest";
import {
  deriveElevatedSessionKey,
  openElevatedInput,
  signElevatedTranscript,
} from "@getpaseo/protocol/desktop-elevated-crypto";
import {
  runElevatedDeviceHandshake,
  type ElevatedFrameLink,
} from "@getpaseo/protocol/desktop-elevated-device";
import { createFakeElevatedDeviceKeyStore } from "@getpaseo/protocol/desktop-elevated-device-fake";
import {
  ElevatedPipeDecoder,
  encodeElevatedPipeFrame,
  encodeRawElevatedPipeFrame,
  type ElevatedPipeFrame,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import {
  createElevatedInputRelay,
  type ElevatedRelayEnd,
  type ElevatedViewerChannel,
} from "./relay.js";
import { startTestService, testPipePath } from "./test-pipe.js";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

const raw = async (key: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey("raw", key));

/** A service that follows the contract, built from the reference crypto. */
async function contractService(
  level: "security-prompts" | "administrator-approval" = "security-prompts",
) {
  const identity = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const serviceKey = await raw(identity.publicKey);
  const serviceEphemeral = await raw(eph.publicKey);
  const opened: string[] = [];
  const state: { values?: Parameters<typeof signElevatedTranscript>[2]; last: number } = {
    last: 0,
  };
  const service = await startTestService((frame, socket) => {
    void (async () => {
      if (frame.type === "hello-device") {
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        state.values = {
          deviceKey: frame.deviceKey,
          serviceKey,
          deviceEphemeral: frame.deviceEphemeral,
          serviceEphemeral,
          challenge,
        };
        const serviceSignature = await signElevatedTranscript(
          identity.privateKey,
          "service",
          state.values,
        );
        socket.write(
          encodeElevatedPipeFrame({
            type: "hello-service",
            serviceKey,
            serviceEphemeral,
            challenge,
            serviceSignature,
          }),
        );
      } else if (frame.type === "device-proof") {
        socket.write(encodeElevatedPipeFrame({ type: "ready", level }));
      } else if (frame.type === "sealed-input") {
        const key = await deriveElevatedSessionKey(
          eph.privateKey,
          state.values!.deviceEphemeral,
          state.values!,
        );
        const plain = await openElevatedInput(
          key,
          "to-service",
          state.last,
          frame.counter,
          frame.sealed,
        );
        if (plain) {
          state.last = frame.counter;
          opened.push(new TextDecoder().decode(plain));
        }
      }
    })();
  });
  cleanup.push(service.close);
  return { ...service, serviceKey, opened };
}

function viewer() {
  const frames: ElevatedPipeFrame[] = [];
  const ended: ElevatedRelayEnd[] = [];
  const decoder = new ElevatedPipeDecoder();
  const waiting: Array<(frame: ElevatedPipeFrame) => void> = [];
  const channel: ElevatedViewerChannel = {
    send(bytes) {
      for (const frame of decoder.push(bytes)) {
        const next = waiting.shift();
        if (next) next(frame);
        else frames.push(frame);
      }
    },
    end: (reason) => ended.push(reason),
  };
  const receive = (): Promise<ElevatedPipeFrame> => {
    const queued = frames.shift();
    return queued ? Promise.resolve(queued) : new Promise((resolve) => waiting.push(resolve));
  };
  return { channel, frames, ended, receive };
}

const control = new Set<string>(["s1", "s2", "s3", "s4", "s5"]);
const relayFor = (
  path: string,
  extra: Partial<Parameters<typeof createElevatedInputRelay>[0]> = {},
) => {
  const relay = createElevatedInputRelay({
    path,
    isControlSession: (id) => control.has(id),
    ...extra,
  });
  cleanup.push(() => relay.closeAll());
  return relay;
};

describe("elevated input relay", () => {
  test("carries a whole device handshake and sealed input; the relay holds no key", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const v = viewer();
    expect(await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel })).toBe(
      "opened",
    );
    const link: ElevatedFrameLink = {
      send: (frame) => void relay.fromViewer("d1", encodeElevatedPipeFrame(frame)),
      receive: v.receive,
    };
    const store = await createFakeElevatedDeviceKeyStore();
    const result = await runElevatedDeviceHandshake(store, link, {
      pinned: null,
      confirm: () => Promise.resolve(true),
    });
    if (result.status !== "ready") throw new Error(JSON.stringify(result));
    expect(result.session.level).toBe("security-prompts");
    for (const text of ["a", "b"]) {
      const frame = await result.session.sealInput(new TextEncoder().encode(text));
      expect(relay.fromViewer("d1", encodeElevatedPipeFrame(frame))).toBe(true);
    }
    await vi.waitFor(() => expect(service.opened).toEqual(["a", "b"]));
    expect(v.ended).toEqual([]);
  });

  test("a view session never reaches the service", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const v = viewer();
    expect(await relay.open({ deviceId: "d1", sessionId: "view-only", channel: v.channel })).toBe(
      "denied",
    );
    expect(service.sockets.size).toBe(0);
    expect(relay.fromViewer("d1", new Uint8Array([1]))).toBe(false);
  });

  test("falls back when the pipe is absent", async () => {
    const relay = relayFor(testPipePath(), { connectTimeoutMs: 200 });
    const v = viewer();
    expect(await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel })).toBe(
      "unavailable",
    );
    expect(relay.size).toBe(0);
    expect(v.ended).toEqual([]);
  });

  test("falls back when connecting throws", async () => {
    const relay = relayFor("x", {
      connect: () => {
        throw new Error("no pipe");
      },
    });
    expect(await relay.open({ deviceId: "d1", sessionId: "s1", channel: viewer().channel })).toBe(
      "unavailable",
    );
  });

  test("a viewer cannot send service-side frames", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    for (const frame of [
      encodeElevatedPipeFrame({ type: "ready", level: "administrator-approval" }),
      encodeElevatedPipeFrame({ type: "refused", code: "busy" }),
    ]) {
      const v = viewer();
      await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
      expect(relay.fromViewer("d1", frame)).toBe(false);
      expect(v.ended).toEqual(["malformed"]);
    }
    expect(service.received).toEqual([]);
  });

  test("rejects out-of-order frames and never forwards them", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    const sealed = encodeElevatedPipeFrame({
      type: "sealed-input",
      counter: 1,
      sealed: new Uint8Array(32),
    });
    expect(relay.fromViewer("d1", sealed)).toBe(false);
    expect(v.ended).toEqual(["malformed"]);
    const w = viewer();
    await relay.open({ deviceId: "d2", sessionId: "s2", channel: w.channel });
    const proof = encodeElevatedPipeFrame({
      type: "device-proof",
      deviceSignature: new Uint8Array(64),
    });
    expect(relay.fromViewer("d2", proof)).toBe(false);
    expect(service.received).toEqual([]);
  });

  test("rejects oversize and unknown frames before forwarding", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const big = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: big.channel });
    const header = new Uint8Array(5);
    new DataView(header.buffer).setUint32(0, 1_000_000, true);
    header[4] = 6;
    expect(relay.fromViewer("d1", header)).toBe(false);
    expect(big.ended).toEqual(["malformed"]);
    const unknown = viewer();
    await relay.open({ deviceId: "d2", sessionId: "s2", channel: unknown.channel });
    expect(relay.fromViewer("d2", encodeRawElevatedPipeFrame(9, new Uint8Array(4)))).toBe(false);
    expect(service.received).toEqual([]);
  });

  test("ends the session when the service sends garbage or out-of-order frames", async () => {
    const service = await startTestService(undefined, (_chunk, socket) =>
      socket.write(Buffer.from([255, 255, 255, 255, 1])),
    );
    cleanup.push(service.close);
    const relay = relayFor(service.path);
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    const hello = encodeElevatedPipeFrame({
      type: "hello-device",
      deviceKey: Object.assign(new Uint8Array(65), { 0: 4 }),
      deviceEphemeral: Object.assign(new Uint8Array(65), { 0: 4 }),
    });
    relay.fromViewer("d1", hello);
    await vi.waitFor(() => expect(v.ended).toEqual(["malformed"]));

    const early = await startTestService((_frame, socket) =>
      socket.write(encodeElevatedPipeFrame({ type: "ready", level: "administrator-approval" })),
    );
    cleanup.push(early.close);
    const relay2 = relayFor(early.path);
    const w = viewer();
    await relay2.open({ deviceId: "d1", sessionId: "s1", channel: w.channel });
    relay2.fromViewer("d1", hello);
    await vi.waitFor(() => expect(w.ended).toEqual(["malformed"]));
    expect(w.frames).toEqual([]);
  });

  test("forwards a refusal to the viewer, then ends", async () => {
    const service = await startTestService((_frame, socket) =>
      socket.write(encodeElevatedPipeFrame({ type: "refused", code: "not-granted" })),
    );
    cleanup.push(service.close);
    const relay = relayFor(service.path);
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    relay.fromViewer(
      "d1",
      encodeElevatedPipeFrame({
        type: "hello-device",
        deviceKey: Object.assign(new Uint8Array(65), { 0: 4 }),
        deviceEphemeral: Object.assign(new Uint8Array(65), { 0: 4 }),
      }),
    );
    await vi.waitFor(() => expect(v.ended).toEqual(["refused"]));
    expect(v.frames).toEqual([{ type: "refused", code: "not-granted" }]);
    expect(relay.size).toBe(0);
  });

  const point = () => Object.assign(new Uint8Array(65), { 0: 4 });
  const helloFrame = () =>
    encodeElevatedPipeFrame({
      type: "hello-device",
      deviceKey: point(),
      deviceEphemeral: point(),
    });

  test("forwards ENROLL_PENDING to the viewer and ends the session as pending, not refused", async () => {
    const service = await startTestService((_frame, socket) =>
      socket.write(encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: point() })),
    );
    cleanup.push(service.close);
    const relay = relayFor(service.path);
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    relay.fromViewer("d1", helloFrame());
    await vi.waitFor(() => expect(v.ended).toEqual(["pending"]));
    expect(v.frames).toEqual([{ type: "enroll-pending", serviceKey: point() }]);
    expect(relay.size).toBe(0);
  });

  test("ENROLL_PENDING is service-to-device only: never from a viewer, never out of order", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const fromViewer = encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: point() });
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    expect(relay.fromViewer("d1", fromViewer)).toBe(false);
    expect(v.ended).toEqual(["malformed"]);
    expect(service.received).toEqual([]);
    // A service that sends it before the device spoke, or after its own hello, is cut off.
    for (const early of [true, false]) {
      const rogue = await startTestService((frame, socket) => {
        const pending = encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: point() });
        if (!early && frame.type === "hello-device") {
          socket.write(
            encodeElevatedPipeFrame({
              type: "hello-service",
              serviceKey: point(),
              serviceEphemeral: point(),
              challenge: new Uint8Array(32),
              serviceSignature: new Uint8Array(64),
            }),
          );
          socket.write(pending);
        }
      });
      cleanup.push(rogue.close);
      const rogueRelay = relayFor(rogue.path);
      const w = viewer();
      await rogueRelay.open({ deviceId: "d2", sessionId: "s2", channel: w.channel });
      if (early) {
        await vi.waitFor(() => expect(rogue.sockets.size).toBe(1));
        for (const socket of rogue.sockets)
          socket.write(encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: point() }));
      } else rogueRelay.fromViewer("d2", helloFrame());
      await vi.waitFor(() => expect(w.ended).toEqual(["malformed"]));
    }
  });

  test("one session per device, bounded in total", async () => {
    const service = await contractService();
    const relay = relayFor(service.path, { maxSessions: 2 });
    const first = viewer();
    const second = viewer();
    expect(await relay.open({ deviceId: "d1", sessionId: "s1", channel: first.channel })).toBe(
      "opened",
    );
    expect(await relay.open({ deviceId: "d1", sessionId: "s2", channel: second.channel })).toBe(
      "opened",
    );
    expect(first.ended).toEqual(["replaced"]);
    expect(relay.size).toBe(1);
    const third = viewer();
    expect(await relay.open({ deviceId: "d2", sessionId: "s3", channel: third.channel })).toBe(
      "opened",
    );
    expect(await relay.open({ deviceId: "d3", sessionId: "s4", channel: viewer().channel })).toBe(
      "busy",
    );
    expect(relay.size).toBe(2);
  });

  test("revoking the control session stops the next frame", async () => {
    const service = await contractService();
    const live = new Set(["s1"]);
    const relay = relayFor(service.path, { isControlSession: (id) => live.has(id) });
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    live.delete("s1");
    const hello = encodeElevatedPipeFrame({
      type: "hello-device",
      deviceKey: Object.assign(new Uint8Array(65), { 0: 4 }),
      deviceEphemeral: Object.assign(new Uint8Array(65), { 0: 4 }),
    });
    expect(relay.fromViewer("d1", hello)).toBe(false);
    expect(v.ended).toEqual(["revoked"]);
    expect(service.received).toEqual([]);
  });

  test("revoking the control session also stops what the service sends", async () => {
    const service = await contractService();
    const live = new Set(["s1"]);
    const relay = relayFor(service.path, { isControlSession: (id) => live.has(id) });
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    await vi.waitFor(() => expect(service.sockets.size).toBe(1));
    live.delete("s1");
    for (const socket of service.sockets) socket.write(Uint8Array.of(0, 0, 0, 1, 0));
    await vi.waitFor(() => expect(v.ended).toEqual(["revoked"]));
    expect(v.frames).toEqual([]);
  });

  test("closeSession ends that session's relays only", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const a = viewer();
    const b = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: a.channel });
    await relay.open({ deviceId: "d2", sessionId: "s2", channel: b.channel });
    relay.closeSession("s1");
    expect(a.ended).toEqual(["revoked"]);
    expect(b.ended).toEqual([]);
    relay.closeAll();
    expect(b.ended).toEqual(["closed"]);
  });

  test("a service that goes away ends the session", async () => {
    const service = await contractService();
    const relay = relayFor(service.path);
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    await vi.waitFor(() => expect(service.sockets.size).toBe(1));
    for (const socket of service.sockets) socket.destroy();
    await vi.waitFor(() => expect(v.ended).toEqual(["closed"]));
  });

  test("a handshake that stalls times out", async () => {
    const service = await startTestService(undefined, () => undefined);
    cleanup.push(service.close);
    const relay = relayFor(service.path, { handshakeTimeoutMs: 40 });
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    await vi.waitFor(() => expect(v.ended).toEqual(["timeout"]));
  });

  test("a backed-up pipe is cut off instead of buffering", async () => {
    const service = await contractService();
    const relay = relayFor(service.path, { maxQueuedBytes: -1 });
    const v = viewer();
    await relay.open({ deviceId: "d1", sessionId: "s1", channel: v.channel });
    const hello = encodeElevatedPipeFrame({
      type: "hello-device",
      deviceKey: Object.assign(new Uint8Array(65), { 0: 4 }),
      deviceEphemeral: Object.assign(new Uint8Array(65), { 0: 4 }),
    });
    expect(relay.fromViewer("d1", hello)).toBe(false);
    expect(v.ended).toEqual(["overload"]);
  });
});
