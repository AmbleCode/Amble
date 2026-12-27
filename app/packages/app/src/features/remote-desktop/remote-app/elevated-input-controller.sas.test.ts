import {
  decodeElevatedBase64,
  elevatedFrameMessage,
  parseElevatedViewerMessage,
  type ElevatedHostMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import {
  deriveElevatedSessionKey,
  openElevatedInput,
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
        opened.push(new TextDecoder().decode(plain));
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
  const controller = createElevatedInputController({
    store: await createFakeElevatedDeviceKeyStore(),
    pins,
    computerId: "c",
    transport,
    openTimeoutMs: 200,
    handshakeTimeoutMs: 500,
    idleCloseMs: 30,
    now: () => clock,
  });
  return {
    controller,
    opened,
    opens: () => opens,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("secure attention through the controller", () => {
  test("a pinned computer is probed, the capability is learned, and one press sends one sas event", async () => {
    const f = await rig({ capabilities: ["secure-attention"] });
    expect(f.controller.secureAttention()).toBe(false); // nothing learned yet: no button, no send
    await f.controller.probe();
    await wait(60);
    // The probe hands the service's slot back once idle; what it learned stays.
    expect(f.controller.status()).toMatchObject({
      phase: "idle",
      capabilities: ["secure-attention"],
    });
    expect(f.controller.secureAttention()).toBe(true);
    // Sealing and opening are real WebCrypto work, so wait for the event, not for a set time.
    await vi.waitFor(() => expect(f.opened).toEqual(['{"kind":"sas"}']));
    // Rate limited at the viewer too: a second press inside two seconds sends nothing.
    expect(f.controller.secureAttention()).toBe(false);
    f.advance(2001);
    expect(f.controller.secureAttention()).toBe(true);
  });

  test("a service that grants nothing leaves no capability and no send path", async () => {
    const f = await rig({});
    await f.controller.probe();
    await wait(60);
    expect(f.controller.status().capabilities).toBeUndefined();
    expect(f.controller.secureAttention()).toBe(false);
    await wait(20);
    expect(f.opened).toEqual([]);
  });

  test("the probe never enrolls: with no pin it does not open anything", async () => {
    const f = await rig({ capabilities: ["secure-attention"], pinned: false });
    await f.controller.probe();
    await wait(30);
    expect(f.opens()).toBe(0);
    expect(f.controller.status().phase).toBe("idle");
  });

  test("after the idle close the capability is kept and a press reopens a session first", async () => {
    const f = await rig({ capabilities: ["secure-attention"] });
    await f.controller.probe();
    await wait(120); // ready, then closed for idleness
    expect(f.controller.status()).toMatchObject({
      phase: "idle",
      capabilities: ["secure-attention"],
    });
    expect(f.controller.secureAttention()).toBe(true);
    await vi.waitFor(() => expect(f.opened).toEqual(['{"kind":"sas"}']));
    expect(f.opens()).toBe(2);
  });

  test("stopping forgets what was learned", async () => {
    const f = await rig({ capabilities: ["secure-attention"] });
    await f.controller.probe();
    await wait(60);
    f.controller.stop();
    expect(f.controller.status().capabilities).toBeUndefined();
    expect(f.controller.secureAttention()).toBe(false);
  });
});
