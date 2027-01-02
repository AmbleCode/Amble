import {
  deriveElevatedSessionKeyFromSecret,
  enrollmentCodeFor,
  openElevatedInput,
  sealElevatedInput,
  setElevatedSubtle,
} from "@getpaseo/protocol/desktop-elevated-crypto";
import { runElevatedDeviceHandshake } from "@getpaseo/protocol/desktop-elevated-device";
import type { ElevatedPipeFrame } from "@getpaseo/protocol/desktop-elevated-pipe";
import { elevatedSessionTranscript } from "@getpaseo/protocol/desktop-elevated-session";
import { afterEach, describe, expect, test } from "vitest";
import {
  createPhoneElevatedDeviceKeyStore,
  fromHex,
  newPhoneIdentitySecret,
  phoneElevatedSubtle,
  toHex,
} from "./elevated-phone-crypto";

// The service side here is WebCrypto, as the desktop viewer's tests hold it to the Windows service.
const subtle = globalThis.crypto.subtle;
const ECDSA = { name: "ECDSA", hash: "SHA-256" };
const copy = (bytes: Uint8Array) => new Uint8Array(bytes);
const raw = async (key: CryptoKey) => new Uint8Array(await subtle.exportKey("raw", key));

async function service() {
  const identity = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
    "sign",
    "verify",
  ]);
  const ephemeral = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveBits",
  ]);
  return {
    identity,
    key: await raw(identity.publicKey),
    ephemeral: await raw(ephemeral.publicKey),
    secret: async (peer: Uint8Array) => {
      const point = await subtle.importKey(
        "raw",
        copy(peer),
        { name: "ECDH", namedCurve: "P-256" },
        false,
        [],
      );
      return new Uint8Array(
        await subtle.deriveBits({ name: "ECDH", public: point }, ephemeral.privateKey, 256),
      );
    },
  };
}

const identity = newPhoneIdentitySecret();
const store = createPhoneElevatedDeviceKeyStore(() => Promise.resolve(identity));

afterEach(() => setElevatedSubtle(null));

describe("phone elevated cryptography", () => {
  test("completes a session with a WebCrypto service and seals the same bytes", async () => {
    const other = await service();
    const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const sent: ElevatedPipeFrame[] = [];
    const values = () => {
      const hello = sent[0] as Extract<ElevatedPipeFrame, { type: "hello-device" }>;
      return {
        deviceKey: hello.deviceKey,
        serviceKey: other.key,
        deviceEphemeral: hello.deviceEphemeral,
        serviceEphemeral: other.ephemeral,
        challenge,
      };
    };
    setElevatedSubtle(phoneElevatedSubtle);
    const result = await runElevatedDeviceHandshake(
      store,
      {
        send: (frame) => void sent.push(frame),
        receive: async () => {
          if (sent.length === 1)
            return {
              type: "hello-service",
              serviceKey: other.key,
              serviceEphemeral: other.ephemeral,
              challenge,
              serviceSignature: new Uint8Array(
                await subtle.sign(
                  ECDSA,
                  other.identity.privateKey,
                  copy(elevatedSessionTranscript("service", values())),
                ),
              ),
            };
          return { type: "ready", level: "standard", capabilities: ["lock-screen"] };
        },
      },
      { pinned: other.key },
    );
    if (result.status !== "ready") throw new Error(result.status);

    const proof = sent[1] as Extract<ElevatedPipeFrame, { type: "device-proof" }>;
    const devicePublic = await subtle.importKey(
      "raw",
      copy(values().deviceKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    expect(
      await subtle.verify(
        ECDSA,
        devicePublic,
        copy(proof.deviceSignature),
        copy(elevatedSessionTranscript("device", values())),
      ),
    ).toBe(true);

    const typed = new TextEncoder().encode("throwaway");
    const frame = (await result.session.sealInput(typed)) as Extract<
      ElevatedPipeFrame,
      { type: "sealed-input" }
    >;
    setElevatedSubtle(null);
    const key = await deriveElevatedSessionKeyFromSecret(
      await other.secret(values().deviceEphemeral),
      values(),
    );
    expect(await openElevatedInput(key, "to-service", 0, frame.counter, frame.sealed)).toEqual(
      typed,
    );

    const reply = await sealElevatedInput(key, "to-device", 1, typed);
    setElevatedSubtle(phoneElevatedSubtle);
    const altered = copy(reply);
    altered[0]! ^= 1;
    expect(await result.session.openFromService({ counter: 1, sealed: altered })).toBeNull();
    expect(await result.session.openFromService({ counter: 1, sealed: reply })).toEqual(typed);
  });

  test("shows the same enrollment code as WebCrypto", async () => {
    const other = await service();
    const deviceKey = await store.getPublicKey();
    const expected = await enrollmentCodeFor(deviceKey, other.key);
    setElevatedSubtle(phoneElevatedSubtle);
    expect(await enrollmentCodeFor(deviceKey, other.key)).toBe(expected);
  });

  test("uses an ephemeral key once", async () => {
    const other = await service();
    const own = await store.newEphemeral();
    await store.ecdh(own, other.ephemeral);
    await expect(store.ecdh(own, other.ephemeral)).rejects.toThrow("unknown ephemeral key");
  });

  test("reads only whole stored keys", () => {
    expect(fromHex(toHex(identity), 32)).toEqual(identity);
    expect(fromHex(toHex(identity).slice(2), 32)).toBeNull();
    expect(fromHex("zz".repeat(32), 32)).toBeNull();
  });
});
