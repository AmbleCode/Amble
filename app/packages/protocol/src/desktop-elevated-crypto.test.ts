import { describe, expect, test } from "vitest";
import {
  deriveElevatedSessionKey,
  enrollmentCodeFor,
  openElevatedInput,
  sealElevatedInput,
  signElevatedTranscript,
  verifyElevatedTranscript,
} from "./desktop-elevated-crypto.js";

const pair = (usage: KeyUsage[]) =>
  crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, usage);
const ecdh = () =>
  crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const raw = async (key: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey("raw", key));

async function handshake() {
  const device = await pair(["sign", "verify"]);
  const service = await pair(["sign", "verify"]);
  const deviceEph = await ecdh();
  const serviceEph = await ecdh();
  const values = {
    deviceKey: await raw(device.publicKey),
    serviceKey: await raw(service.publicKey),
    deviceEphemeral: await raw(deviceEph.publicKey),
    serviceEphemeral: await raw(serviceEph.publicKey),
    challenge: crypto.getRandomValues(new Uint8Array(32)),
  };
  return { device, service, deviceEph, serviceEph, values };
}

describe("elevated input session cryptography", () => {
  test("each side's signature verifies only for its own role and exact values", async () => {
    const { device, service, values } = await handshake();
    const fromDevice = await signElevatedTranscript(device.privateKey, "device", values);
    expect(fromDevice).toHaveLength(64);
    expect(await verifyElevatedTranscript(values.deviceKey, "device", values, fromDevice)).toBe(
      true,
    );
    expect(await verifyElevatedTranscript(values.deviceKey, "service", values, fromDevice)).toBe(
      false,
    );
    expect(await verifyElevatedTranscript(values.serviceKey, "device", values, fromDevice)).toBe(
      false,
    );
    const altered = { ...values, challenge: new Uint8Array(32).fill(9) };
    expect(await verifyElevatedTranscript(values.deviceKey, "device", altered, fromDevice)).toBe(
      false,
    );
    const fromService = await signElevatedTranscript(service.privateKey, "service", values);
    expect(await verifyElevatedTranscript(values.serviceKey, "service", values, fromService)).toBe(
      true,
    );
    expect(
      await verifyElevatedTranscript(values.deviceKey, "device", values, fromDevice.slice(1)),
    ).toBe(false);
  });

  test("both sides derive a key that carries input in order and nothing else", async () => {
    const { deviceEph, serviceEph, values } = await handshake();
    const deviceKey = await deriveElevatedSessionKey(
      deviceEph.privateKey,
      values.serviceEphemeral,
      values,
    );
    const serviceKey = await deriveElevatedSessionKey(
      serviceEph.privateKey,
      values.deviceEphemeral,
      values,
    );
    const message = new TextEncoder().encode('{"kind":"mouse"}');
    const sealed = await sealElevatedInput(deviceKey, "to-service", 1, message);
    expect(await openElevatedInput(serviceKey, "to-service", 0, 1, sealed)).toEqual(message);
    // Replay, reorder, wrong direction and a different counter all fail.
    expect(await openElevatedInput(serviceKey, "to-service", 1, 1, sealed)).toBeNull();
    expect(await openElevatedInput(serviceKey, "to-device", 0, 1, sealed)).toBeNull();
    expect(await openElevatedInput(serviceKey, "to-service", 0, 2, sealed)).toBeNull();
    const flipped = Uint8Array.from(sealed);
    flipped[0]! ^= 1;
    expect(await openElevatedInput(serviceKey, "to-service", 0, 1, flipped)).toBeNull();
  });

  test("a different challenge gives a key that cannot open the frame", async () => {
    const { deviceEph, serviceEph, values } = await handshake();
    const a = await deriveElevatedSessionKey(deviceEph.privateKey, values.serviceEphemeral, values);
    const other = { ...values, challenge: new Uint8Array(32).fill(7) };
    const b = await deriveElevatedSessionKey(serviceEph.privateKey, values.deviceEphemeral, other);
    const sealed = await sealElevatedInput(a, "to-service", 5, new Uint8Array([1, 2, 3]));
    expect(await openElevatedInput(b, "to-service", 0, 5, sealed)).toBeNull();
  });

  test("oversized frames are refused before any work", async () => {
    const { deviceEph, values } = await handshake();
    const key = await deriveElevatedSessionKey(
      deviceEph.privateKey,
      values.serviceEphemeral,
      values,
    );
    await expect(sealElevatedInput(key, "to-service", 1, new Uint8Array(4097))).rejects.toThrow();
    expect(await openElevatedInput(key, "to-service", 0, 1, new Uint8Array(4113))).toBeNull();
  });

  test("the enrollment code is the same on both screens and changes with either key", async () => {
    const { values } = await handshake();
    const code = await enrollmentCodeFor(values.deviceKey, values.serviceKey);
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(await enrollmentCodeFor(values.deviceKey, values.serviceKey)).toBe(code);
    expect(await enrollmentCodeFor(values.serviceKey, values.deviceKey)).not.toBe(code);
  });
});
