import type { ElevatedHostMessage } from "@getpaseo/protocol/desktop-elevated-channel";
import {
  createFakeElevatedDeviceKeyStore,
  createFakeElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device-fake";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test } from "vitest";
import {
  createElevatedInputController,
  type ElevatedInputTransport,
} from "./elevated-input-controller";

const click = (down: boolean): StreamInputEvent => ({
  kind: "pointer",
  x: 1,
  y: 2,
  down,
  button: "left",
  space: "normalized",
});

async function rig(
  options: { channelOpen?: boolean; maxHeldEvents?: number; covers?: () => boolean } = {},
) {
  const sent: string[] = [];
  const handlers = new Set<(message: ElevatedHostMessage) => void>();
  const fallback: StreamInputEvent[] = [];
  const transport: ElevatedInputTransport = {
    send: (text) => {
      if (options.channelOpen === false) return false;
      sent.push(text);
      return true;
    },
    onMessage: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
  const controller = createElevatedInputController({
    store: await createFakeElevatedDeviceKeyStore(),
    pins: createFakeElevatedServicePins(),
    computerId: "c",
    transport,
    fallback: (events) => fallback.push(...events),
    openTimeoutMs: 20,
    handshakeTimeoutMs: 20,
    idleCloseMs: 10,
    pointerCoversScreen: "covers" in options ? options.covers : () => true,
    ...(options.maxHeldEvents ? { maxHeldEvents: options.maxHeldEvents } : {}),
  });
  return {
    controller,
    sent,
    fallback,
    host: (message: ElevatedHostMessage) => {
      for (const handler of handlers) handler(message);
    },
  };
}

describe("elevated input controller", () => {
  test("takes nothing while the window is not protected and sends nothing", async () => {
    const f = await rig();
    expect(f.controller.send(click(true))).toBe(false);
    expect(f.sent).toEqual([]);
    expect(f.controller.status().phase).toBe("idle");
  });

  test("a closed channel is unavailable at once and held events go back to ordinary input", async () => {
    const f = await rig({ channelOpen: false });
    f.controller.setProtected(true);
    expect(f.controller.status()).toMatchObject({ phase: "unavailable", reason: "channel-closed" });
    expect(f.controller.send(click(true))).toBe(false);
  });

  test("an open that is never answered means the host has none, and is not asked again", async () => {
    const f = await rig();
    f.controller.setProtected(true);
    expect(f.controller.send(click(true))).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(f.controller.status()).toMatchObject({ phase: "unavailable", reason: "absent" });
    expect(f.fallback).toEqual([click(true)]);
    expect(f.sent.length).toBe(1);
  });

  test("held events are bounded; the overflow goes ordinary", async () => {
    const f = await rig({ maxHeldEvents: 2 });
    f.controller.setProtected(true);
    expect(f.controller.send(click(true))).toBe(true);
    expect(f.controller.send({ kind: "key", key: "a", down: true })).toBe(true);
    expect(f.controller.send({ kind: "key", key: "b", down: true })).toBe(false);
  });

  test("stopping ends the session and drops what was held", async () => {
    const f = await rig();
    f.controller.setProtected(true);
    f.controller.send(click(true));
    f.controller.stop();
    expect(f.controller.status().phase).toBe("idle");
    expect(f.controller.send(click(false))).toBe(false);
  });

  test("a host that answers denied leaves ordinary input in place", async () => {
    const f = await rig();
    f.controller.setProtected(true);
    f.controller.send(click(true));
    f.host({ type: "elevated-open-result", status: "denied" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(f.controller.status()).toMatchObject({ phase: "unavailable", reason: "denied" });
    expect(f.fallback).toEqual([click(true)]);
  });

  test("pointer events are never elevated unless the whole screen is known, keys still are", async () => {
    for (const covers of [undefined, () => false]) {
      const f = await rig({ covers });
      f.controller.setProtected(true);
      // While opening: a press is not held for elevation, a key is.
      expect(f.controller.send(click(true))).toBe(false);
      expect(f.controller.send(click(false))).toBe(false);
      expect(f.controller.send({ kind: "key", key: "a", down: true })).toBe(true);
    }
  });

  test("a pointer in screen pixels is never elevated, even with a known screen", async () => {
    const f = await rig({ covers: () => true });
    f.controller.setProtected(true);
    expect(f.controller.send({ kind: "pointer", x: 5, y: 5, down: true })).toBe(false);
    expect(f.controller.send(click(true))).toBe(true);
  });
});
