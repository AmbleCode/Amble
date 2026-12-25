import { describe, expect, test } from "vitest";
import {
  deriveElevatedSessionKey,
  openElevatedInput,
  signElevatedTranscript,
} from "./desktop-elevated-crypto.js";
import {
  enrollElevatedDevice,
  runElevatedDeviceHandshake,
  type ElevatedFrameLink,
} from "./desktop-elevated-device.js";
import {
  createFakeElevatedDeviceKeyStore,
  createFakeElevatedServicePins,
} from "./desktop-elevated-device-fake.js";
import {
  createWebCryptoElevatedDeviceKeyStore,
  generateElevatedDeviceIdentity,
  importElevatedDeviceIdentity,
} from "./desktop-elevated-device-key-store.js";
import type { ElevatedPipeFrame } from "./desktop-elevated-pipe.js";
import { enrollmentCodeFor } from "./desktop-elevated-crypto.js";

const raw = async (key: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey("raw", key));

/** The service side, using the reference crypto the native service must match. */
async function fakeService(
  options: { tamper?: boolean; refuse?: "not-granted"; pending?: boolean } = {},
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
  const inbox: ElevatedPipeFrame[] = [];
  const outbox: ElevatedPipeFrame[] = [];
  let values: Parameters<typeof signElevatedTranscript>[2] | undefined;
  const sealed: Array<Uint8Array | null> = [];
  let last = 0;
  const link: ElevatedFrameLink = {
    async send(frame) {
      if (frame.type === "hello-device") {
        if (options.pending) {
          inbox.push(frame);
          outbox.push({ type: "enroll-pending", serviceKey });
          return;
        }
        if (options.refuse) {
          outbox.push({ type: "refused", code: options.refuse });
          return;
        }
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        values = {
          deviceKey: frame.deviceKey,
          serviceKey,
          deviceEphemeral: frame.deviceEphemeral,
          serviceEphemeral,
          challenge,
        };
        const signature = await signElevatedTranscript(identity.privateKey, "service", values);
        if (options.tamper) signature[0] ^= 1;
        outbox.push({
          type: "hello-service",
          serviceKey,
          serviceEphemeral,
          challenge,
          serviceSignature: signature,
        });
      } else if (frame.type === "device-proof") {
        outbox.push({ type: "ready", level: "security-prompts" });
      } else if (frame.type === "sealed-input") {
        const key = await deriveElevatedSessionKey(
          eph.privateKey,
          values!.deviceEphemeral,
          values!,
        );
        const opened = await openElevatedInput(
          key,
          "to-service",
          last,
          frame.counter,
          frame.sealed,
        );
        if (opened) last = frame.counter;
        sealed.push(opened);
      }
      inbox.push(frame);
    },
    receive() {
      const next = outbox.shift();
      return next ? Promise.resolve(next) : Promise.reject(new Error("closed"));
    },
  };
  return { link, serviceKey, inbox, sealed };
}

describe("elevated device handshake", () => {
  test("enrolls after the person confirms the code, pins, then reconnects without asking", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const pins = createFakeElevatedServicePins();
    const service = await fakeService();
    let shown = "";
    const result = await enrollElevatedDevice(store, pins, "pc", service.link, (code) => {
      shown = code;
      return Promise.resolve(true);
    });
    expect(result.status).toBe("ready");
    expect(shown).toBe(await enrollmentCodeFor(await store.getPublicKey(), service.serviceKey));
    expect(shown).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(await pins.get("pc")).toEqual(service.serviceKey);
    expect(service.inbox.map((f) => f.type)).toEqual(["hello-device", "device-proof"]);

    const again = await fakeService();
    // A different service key than the pin is refused before anything is signed.
    const mismatch = await runElevatedDeviceHandshake(store, again.link, {
      pinned: service.serviceKey,
    });
    expect(mismatch).toEqual({ status: "failed", reason: "service-key-mismatch" });
    expect(again.inbox.map((f) => f.type)).toEqual(["hello-device"]);
  });

  test("an unknown device gets ENROLL_PENDING: a code to match, nothing signed, nothing pinned", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const service = await fakeService({ pending: true });
    const result = await runElevatedDeviceHandshake(store, service.link, { pinned: null });
    expect(result).toMatchObject({ status: "enrolling", pinned: false });
    if (result.status !== "enrolling") throw new Error("expected enrolling");
    expect(result.code).toBe(
      await enrollmentCodeFor(await store.getPublicKey(), result.serviceKey),
    );
    expect(result.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    expect(service.inbox.map((f) => f.type)).toEqual(["hello-device"]);
  });

  test("a pending answer from the pinned key says only that approval is missing; another key is a hard failure", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const service = await fakeService({ pending: true });
    const first = await runElevatedDeviceHandshake(store, service.link, { pinned: null });
    if (first.status !== "enrolling") throw new Error("expected enrolling");
    const same = await runElevatedDeviceHandshake(store, service.link, {
      pinned: first.serviceKey,
    });
    expect(same).toMatchObject({ status: "enrolling", pinned: true });
    const other = await fakeService({ pending: true });
    const pinnedToThis = await runElevatedDeviceHandshake(store, other.link, {
      pinned: first.serviceKey,
    });
    // `other` is a different service identity than the pin.
    expect(pinnedToThis).toEqual({ status: "failed", reason: "service-key-mismatch" });
  });

  test("a granted but unpinned device with no confirm hook is told to enroll, and signs nothing", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const service = await fakeService();
    const result = await runElevatedDeviceHandshake(store, service.link, { pinned: null });
    expect(result).toMatchObject({ status: "enrolling", pinned: false });
    expect(service.inbox.map((f) => f.type)).toEqual(["hello-device"]);
  });

  test("a declined enrollment never sends a proof or saves a pin", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const pins = createFakeElevatedServicePins();
    const service = await fakeService();
    const result = await enrollElevatedDevice(store, pins, "pc", service.link, () =>
      Promise.resolve(false),
    );
    expect(result).toEqual({ status: "failed", reason: "declined" });
    expect(service.inbox.map((f) => f.type)).toEqual(["hello-device"]);
    expect(pins.entries.size).toBe(0);
  });

  test("a bad service signature is rejected before the person is asked", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const service = await fakeService({ tamper: true });
    let asked = false;
    const result = await runElevatedDeviceHandshake(store, service.link, {
      pinned: null,
      confirm: () => {
        asked = true;
        return Promise.resolve(true);
      },
    });
    expect(result).toEqual({ status: "failed", reason: "bad-service-signature" });
    expect(asked).toBe(false);
  });

  test("a pinned service session seals input the service opens, counters rising", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const service = await fakeService();
    const pinnedKey = service.serviceKey;
    const result = await runElevatedDeviceHandshake(store, service.link, { pinned: pinnedKey });
    if (result.status !== "ready") throw new Error("not ready");
    expect(result.session.level).toBe("security-prompts");
    const one = await result.session.sealInput(new TextEncoder().encode("a"));
    const two = await result.session.sealInput(new TextEncoder().encode("b"));
    expect([one, two].map((f) => (f.type === "sealed-input" ? f.counter : 0))).toEqual([1, 2]);
    await service.link.send(one);
    await service.link.send(two);
    await service.link.send(one);
    expect(service.sealed.map((o) => (o ? new TextDecoder().decode(o) : null))).toEqual([
      "a",
      "b",
      null,
    ]);
  });

  test("the service's refusal is reported, not treated as failure to link", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const service = await fakeService({ refuse: "not-granted" });
    expect(await runElevatedDeviceHandshake(store, service.link, { pinned: null })).toEqual({
      status: "refused",
      code: "not-granted",
    });
  });

  test("a closed link is a failure, not a throw", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const link: ElevatedFrameLink = {
      send: () => undefined,
      receive: () => Promise.reject(new Error("closed")),
    };
    expect(await runElevatedDeviceHandshake(store, link, { pinned: null })).toEqual({
      status: "failed",
      reason: "link-failed",
    });
  });
});

describe("web crypto device key store", () => {
  test("signs verifiably, and an ephemeral key works once", async () => {
    const store = await createFakeElevatedDeviceKeyStore();
    const peer = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ]);
    const eph = await store.newEphemeral();
    const peerPoint = await raw(peer.publicKey);
    expect((await store.ecdh(eph, peerPoint)).length).toBe(32);
    await expect(store.ecdh(eph, peerPoint)).rejects.toThrow();
    const signature = await store.signTranscript(new Uint8Array([1, 2, 3]));
    expect(signature.length).toBe(64);
  });

  test("a stored identity comes back as the same non-extractable key", async () => {
    const made = await generateElevatedDeviceIdentity(true);
    const restored = await importElevatedDeviceIdentity(made.pkcs8!, made.publicKey);
    await expect(crypto.subtle.exportKey("pkcs8", restored.privateKey)).rejects.toThrow();
    const store = createWebCryptoElevatedDeviceKeyStore(restored);
    const data = new Uint8Array([9]);
    const signature = await store.signTranscript(data);
    const key = await crypto.subtle.importKey(
      "raw",
      made.publicKey,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    expect(
      await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, data),
    ).toBe(true);
  });
});
