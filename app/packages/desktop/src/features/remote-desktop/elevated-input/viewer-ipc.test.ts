import { beforeEach, describe, expect, test } from "vitest";
import { vi } from "vitest";

const handlers = vi.hoisted(
  () => new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
);
vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) =>
      handlers.set(channel, handler),
    removeHandler: (channel: string) => handlers.delete(channel),
  },
}));

import { elevatedSessionTranscript } from "@getpaseo/protocol/desktop-elevated-session";
import { verifyElevatedTranscript } from "@getpaseo/protocol/desktop-elevated-crypto";
import {
  createWebCryptoElevatedDeviceKeyStore,
  generateElevatedDeviceIdentity,
} from "@getpaseo/protocol/desktop-elevated-device-key-store";
import { createFakeElevatedServicePins } from "@getpaseo/protocol/desktop-elevated-device-fake";
import { ELEVATED_VIEWER_COMMANDS, registerElevatedViewerIpc } from "./viewer-ipc.js";

const win = (id: number, trusted = true) => ({ trusted, sender: { id, once: () => {} } });
const call = (channel: string, event: unknown, ...args: unknown[]) =>
  Promise.resolve(handlers.get(channel)!(event, ...args));
const point = (fill: number) => {
  const value = new Uint8Array(65).fill(fill);
  value[0] = 4;
  return value;
};

async function setup() {
  const identity = await generateElevatedDeviceIdentity(true);
  const pkcs8 = identity.pkcs8!;
  const pins = createFakeElevatedServicePins();
  registerElevatedViewerIpc({
    isTrustedRequest: (event) => (event as { trusted: boolean }).trusted,
    keys: createWebCryptoElevatedDeviceKeyStore({
      privateKey: identity.privateKey,
      publicKey: identity.publicKey,
    }),
    pins,
  });
  return { identity, pkcs8, pins };
}

beforeEach(() => handlers.clear());

describe("elevated viewer key IPC", () => {
  test("answers only trusted windows", async () => {
    await setup();
    for (const channel of Object.values(ELEVATED_VIEWER_COMMANDS))
      await expect(call(channel, win(1, false), "x", "y")).rejects.toThrow("UNTRUSTED");
  });

  test("signs only a device transcript for its own key and an ephemeral this window was issued, and no private key crosses", async () => {
    const { identity, pkcs8 } = await setup();
    const crossed: Uint8Array[] = [];
    const publicKey = (await call(ELEVATED_VIEWER_COMMANDS.publicKey, win(1))) as Uint8Array;
    crossed.push(publicKey);
    expect(publicKey).toEqual(identity.publicKey);
    const ephemeral = (await call(ELEVATED_VIEWER_COMMANDS.ephemeral, win(1))) as Uint8Array;
    crossed.push(ephemeral);
    const values = {
      deviceKey: publicKey,
      serviceKey: point(7),
      deviceEphemeral: ephemeral,
      serviceEphemeral: point(9),
      challenge: new Uint8Array(32).fill(5),
    };
    const signature = (await call(
      ELEVATED_VIEWER_COMMANDS.sign,
      win(1),
      elevatedSessionTranscript("device", values),
    )) as Uint8Array;
    crossed.push(signature);
    expect(signature.length).toBe(64);
    expect(await verifyElevatedTranscript(publicKey, "device", values, signature)).toBe(true);
    const secret = (await call(
      ELEVATED_VIEWER_COMMANDS.ecdh,
      win(1),
      ephemeral,
      (await call(ELEVATED_VIEWER_COMMANDS.ephemeral, win(2))) as Uint8Array,
    )) as Uint8Array;
    crossed.push(secret);
    expect(secret.length).toBe(32);
    // Nothing that crossed carries the private key's bytes.
    const jwk = await crypto.subtle.exportKey("jwk", identity.privateKey);
    const scalar = Buffer.from(jwk.d!, "base64url");
    expect(scalar.length).toBe(32);
    for (const bytes of crossed) expect(Buffer.from(bytes).includes(scalar)).toBe(false);
    for (const bytes of crossed) expect(Buffer.from(pkcs8).equals(Buffer.from(bytes))).toBe(false);
  });

  test("refuses to sign anything but that one transcript", async () => {
    await setup();
    const publicKey = (await call(ELEVATED_VIEWER_COMMANDS.publicKey, win(1))) as Uint8Array;
    const ephemeral = (await call(ELEVATED_VIEWER_COMMANDS.ephemeral, win(1))) as Uint8Array;
    const values = {
      deviceKey: publicKey,
      serviceKey: point(7),
      deviceEphemeral: ephemeral,
      serviceEphemeral: point(9),
      challenge: new Uint8Array(32),
    };
    const good = elevatedSessionTranscript("device", values);
    const service = elevatedSessionTranscript("service", values);
    const wrongDevice = elevatedSessionTranscript("device", { ...values, deviceKey: point(3) });
    const strangerEphemeral = elevatedSessionTranscript("device", {
      ...values,
      deviceEphemeral: point(4),
    });
    for (const bad of [
      service,
      wrongDevice,
      strangerEphemeral,
      good.slice(0, -1),
      new Uint8Array(good.length + 1),
      new Uint8Array(1_000_000),
      Array.from(good),
      "text",
      null,
    ])
      await expect(call(ELEVATED_VIEWER_COMMANDS.sign, win(1), bad)).rejects.toThrow();
    // Another window cannot use this window's ephemeral either.
    await expect(call(ELEVATED_VIEWER_COMMANDS.sign, win(2), good)).rejects.toThrow("EPHEMERAL");
    await expect(call(ELEVATED_VIEWER_COMMANDS.sign, win(1), good)).resolves.toHaveLength(64);
  });

  test("an ephemeral key is bound to its window and works once", async () => {
    await setup();
    const own = (await call(ELEVATED_VIEWER_COMMANDS.ephemeral, win(1))) as Uint8Array;
    const peer = (await call(ELEVATED_VIEWER_COMMANDS.ephemeral, win(2))) as Uint8Array;
    await expect(call(ELEVATED_VIEWER_COMMANDS.ecdh, win(2), own, peer)).rejects.toThrow(
      "EPHEMERAL",
    );
    await expect(call(ELEVATED_VIEWER_COMMANDS.ecdh, win(1), point(8), peer)).rejects.toThrow(
      "EPHEMERAL",
    );
    await expect(call(ELEVATED_VIEWER_COMMANDS.ecdh, win(1), own, peer)).resolves.toHaveLength(32);
    await expect(call(ELEVATED_VIEWER_COMMANDS.ecdh, win(1), own, peer)).rejects.toThrow();
  });

  test("rejects invalid or oversized arguments", async () => {
    await setup();
    const own = (await call(ELEVATED_VIEWER_COMMANDS.ephemeral, win(1))) as Uint8Array;
    for (const bad of [new Uint8Array(64), new Uint8Array(66), new Uint8Array(65), "x", null, {}])
      await expect(call(ELEVATED_VIEWER_COMMANDS.ecdh, win(1), own, bad)).rejects.toThrow(
        "BAD_KEY",
      );
    for (const id of ["", "x".repeat(201), 5, null])
      await expect(call(ELEVATED_VIEWER_COMMANDS.pinGet, win(1), id)).rejects.toThrow(
        "BAD_COMPUTER",
      );
    await expect(
      call(ELEVATED_VIEWER_COMMANDS.pinSet, win(1), "c", new Uint8Array(65)),
    ).rejects.toThrow("BAD_PIN");
    await expect(call(ELEVATED_VIEWER_COMMANDS.pinSet, win(1), "", point(1))).rejects.toThrow(
      "BAD_PIN",
    );
  });

  test("pins round trip and closing removes every handler", async () => {
    await setup();
    expect(await call(ELEVATED_VIEWER_COMMANDS.pinGet, win(1), "c")).toBeNull();
    await call(ELEVATED_VIEWER_COMMANDS.pinSet, win(1), "c", point(2));
    expect(await call(ELEVATED_VIEWER_COMMANDS.pinGet, win(1), "c")).toEqual(point(2));
    expect(handlers.size).toBe(Object.keys(ELEVATED_VIEWER_COMMANDS).length);
  });
});
