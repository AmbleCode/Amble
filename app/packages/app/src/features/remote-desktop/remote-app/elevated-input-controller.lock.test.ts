import {
  decodeElevatedBase64,
  elevatedFrameMessage,
  parseElevatedViewerMessage,
  type ElevatedHostMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import {
  deriveElevatedSessionKey,
  openElevatedInput,
  sealElevatedInput,
  signElevatedTranscript,
} from "@getpaseo/protocol/desktop-elevated-crypto";
import {
  createFakeElevatedDeviceKeyStore,
  createFakeElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device-fake";
import {
  decodeElevatedPipeFrame,
  encodeElevatedPipeFrame,
  type ElevatedPipeFrame,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import type { DesktopPermissionCapability } from "@getpaseo/protocol/desktop-permission-levels";
import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test, vi } from "vitest";
import {
  createElevatedInputController,
  type ElevatedInputTransport,
} from "./elevated-input-controller";

const raw = async (key: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey("raw", key));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A scripted service on the far side of the transport; it opens and records what it is sent. */
async function rig(options: { capabilities?: DesktopPermissionCapability[]; pinned?: boolean }) {
  const identity = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const serviceKey = await raw(identity.publicKey);
  const serviceEphemeral = await raw(eph.publicKey);
  const pins = createFakeElevatedServicePins();
  if (options.pinned !== false) pins.entries.set("c", serviceKey);
  const handlers = new Set<(message: ElevatedHostMessage) => void>();
  const opened: string[] = [];
  let opens = 0;
  let last = 0;
  let sentToDevice = 0;
  let answering = true;
  const pictures: Array<ElevatedScreenPicture | null> = [];
  const serviceLock: boolean[] = [];
  let values: Parameters<typeof signElevatedTranscript>[2] | undefined;
  const reply = (frame: ElevatedPipeFrame) => {
    const message = elevatedFrameMessage(encodeElevatedPipeFrame(frame));
    for (const handler of handlers) handler(message);
  };
  const serve = async (frame: ElevatedPipeFrame) => {
    if (frame.type === "hello-device") {
      values = {
        deviceKey: frame.deviceKey,
        serviceKey,
        deviceEphemeral: frame.deviceEphemeral,
        serviceEphemeral,
        challenge: crypto.getRandomValues(new Uint8Array(32)),
      };
      reply({
        type: "hello-service",
        serviceKey,
        serviceEphemeral,
        challenge: values.challenge,
        serviceSignature: await signElevatedTranscript(identity.privateKey, "service", values),
      });
    } else if (frame.type === "device-proof") {
      reply({
        type: "ready",
        level: "security-prompts",
        ...(options.capabilities ? { capabilities: options.capabilities } : {}),
      });
    } else if (frame.type === "sealed-input") {
      const key = await deriveElevatedSessionKey(eph.privateKey, values!.deviceEphemeral, values!);
      const plain = await openElevatedInput(key, "to-service", last, frame.counter, frame.sealed);
      if (plain) {
        last = frame.counter;
        const text = new TextDecoder().decode(plain);
        opened.push(text);
        // Answers the first request only, so the test sees one picture and then another ask.
        if (text === '{"kind":"screen"}' && sentToDevice === 0 && answering) {
          const chunk = Uint8Array.of(
            1,
            0,
            0,
            0,
            0,
            1,
            0,
            0,
            0,
            1,
            0,
            4,
            0,
            3,
            0,
            0,
            0,
            6,
            9,
            8,
            7,
          );
          sentToDevice += 1;
          reply({
            type: "sealed-input",
            counter: sentToDevice,
            sealed: await sealElevatedInput(key, "to-device", sentToDevice, chunk),
          });
        }
      }
    }
  };
  const transport: ElevatedInputTransport = {
    send: (text) => {
      const message = parseElevatedViewerMessage(text);
      if (message?.type === "elevated-open") {
        opens += 1;
        queueMicrotask(() => {
          for (const handler of handlers)
            handler({ type: "elevated-open-result", status: "opened" });
        });
      } else if (message?.type === "elevated-frame") {
        const bytes = decodeElevatedBase64(message.frame);
        if (bytes) void serve(decodeElevatedPipeFrame(bytes));
      }
      return true;
    },
    onMessage: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
  let clock = 1_000_000;
  const fallback: StreamInputEvent[] = [];
  const controller = createElevatedInputController({
    store: await createFakeElevatedDeviceKeyStore(),
    pins,
    computerId: "c",
    transport,
    openTimeoutMs: 200,
    handshakeTimeoutMs: 500,
    idleCloseMs: 30,
    now: () => clock,
    screenIntervalMs: 10,
    screenTimeoutMs: 150,
    retryAfterMs: 50,
    onScreen: (picture) => pictures.push(picture),
    onServiceLock: (unlocked) => serviceLock.push(unlocked),
    fallback: (events) => fallback.push(...events),
  });
  return {
    controller,
    opened,
    pictures,
    serviceLock,
    fallback,
    opens: () => opens,
    /** A picture frame that does not open. */
    garble: () =>
      reply({ type: "sealed-input", counter: sentToDevice + 1, sealed: new Uint8Array(40) }),
    silence: () => {
      answering = false;
    },
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const typed: StreamInputEvent = { kind: "text", text: "1234" };
const screenRequests = (events: string[]) =>
  events.filter((event) => event === '{"kind":"screen"}').length;

describe("the lock screen through the controller", () => {
  test("a granted device sees the picture and types into it, sealed", async () => {
    const f = await rig({ capabilities: ["lock-screen"] });
    f.controller.setLocked(true);
    await vi.waitFor(
      () =>
        expect(f.pictures).toEqual([
          { jpeg: Uint8Array.of(9, 8, 7), width: 4, height: 3, lock: 6 },
        ]),
      { timeout: 5000 },
    );
    expect(f.serviceLock).toEqual([false]);
    // Made on no picture, or on another lock screen's: taken and dropped.
    expect(f.controller.send(typed)).toBe(true);
    expect(f.controller.send(typed, 5)).toBe(true);
    await wait(40);
    expect(f.opened.filter((event) => event.includes('"text"'))).toEqual([]);
    expect(f.controller.send(typed, 6)).toBe(true);
    // Input names the lock screen it was typed on.
    await vi.waitFor(() => expect(f.opened).toContain('{"kind":"text","text":"1234","lock":6}'));
    // It asks for the next picture, and the idle close does not end a lock screen session.
    await vi.waitFor(() => expect(screenRequests(f.opened)).toBeGreaterThan(1));
    await wait(80);
    expect(f.controller.status().phase).toBe("ready");
    f.controller.setLocked(false);
    expect(f.pictures.at(-1)).toBeNull();
    await vi.waitFor(() => expect(f.controller.status().phase).toBe("idle"), { timeout: 5000 });
  });

  test("an unanswered request drops the picture and takes no more typing", async () => {
    const f = await rig({ capabilities: ["lock-screen"] });
    f.controller.setLocked(true);
    await vi.waitFor(() => expect(f.pictures).toHaveLength(1), { timeout: 5000 });
    f.silence();
    await vi.waitFor(() => expect(f.pictures.at(-1)).toBeNull(), { timeout: 5000 });
    const before = f.opened.filter((event) => event.includes('"text"')).length;
    expect(f.controller.send(typed, 6)).toBe(true);
    await wait(40);
    expect(f.opened.filter((event) => event.includes('"text"'))).toHaveLength(before);
    expect(f.fallback).toEqual([]);
  });

  test("a session the viewer ends itself is opened again while locked", async () => {
    const f = await rig({ capabilities: ["lock-screen"] });
    f.controller.setLocked(true);
    await vi.waitFor(() => expect(f.pictures).toHaveLength(1), { timeout: 5000 });
    f.garble();
    await vi.waitFor(() => expect(f.opens()).toBe(2), { timeout: 5000 });
    f.controller.stop();
  });

  test("without the capability nothing is asked for and typed text goes nowhere", async () => {
    const f = await rig({ capabilities: ["secure-attention"] });
    f.controller.setLocked(true);
    // Typed during the handshake and after it: taken both times, never handed back.
    expect(f.controller.send(typed)).toBe(true);
    await vi.waitFor(() => expect(f.controller.status().phase).toBe("ready"), { timeout: 5000 });
    expect(f.controller.send(typed)).toBe(true);
    await wait(40);
    expect(f.opened).toEqual([]);
    expect(f.pictures).toEqual([]);
    expect(f.fallback).toEqual([]);
  });

  test("an unreachable service still keeps locked input from the ordinary path", async () => {
    const f = await rig({ capabilities: ["lock-screen"], pinned: false });
    f.controller.setLocked(true);
    await vi.waitFor(() => expect(f.controller.status().phase).toBe("enrolling"), {
      timeout: 5000,
    });
    expect(f.controller.send(typed)).toBe(true);
    expect(f.fallback).toEqual([]);
    expect(f.pictures).toEqual([]);
  });
});
