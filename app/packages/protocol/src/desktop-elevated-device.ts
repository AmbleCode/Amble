/**
 * The viewing device's half of the elevated input session: the key-store
 * interface a platform implements, and the handshake that uses it.
 *
 * The daemon and every agent are untrusted relays. They carry the frames made
 * here and never hold a device private key. A platform key store (desktop
 * safeStorage today; iOS Secure Enclave and Android Keystore later) implements
 * `ElevatedDeviceKeyStore`; the rest is shared.
 */
import {
  deriveElevatedSessionKeyFromSecret,
  enrollmentCodeFor,
  openElevatedInput,
  sealElevatedInput,
  verifyElevatedTranscript,
} from "./desktop-elevated-crypto.js";
import { elevatedSessionTranscript } from "./desktop-elevated-session.js";
import type { ElevatedPipeFrame, ElevatedRefusal } from "./desktop-elevated-pipe.js";
import type {
  DesktopPermissionCapability,
  DesktopPermissionLevel,
} from "./desktop-permission-levels.js";

export interface ElevatedDeviceKeyStore {
  /** The device identity: an uncompressed P-256 point (65 bytes). */
  getPublicKey(): Promise<Uint8Array>;
  /** ECDSA P-256 over SHA-256 of `transcript`, raw 64-byte r||s. */
  signTranscript(transcript: Uint8Array): Promise<Uint8Array>;
  /** A fresh single-use ephemeral key for one session; returns its public point. */
  newEphemeral(): Promise<Uint8Array>;
  /**
   * The 32-byte ECDH secret of that ephemeral key with the service's ephemeral
   * point. The ephemeral key is discarded; a second call for it fails.
   */
  ecdh(ephemeralPublic: Uint8Array, peerEphemeralPublic: Uint8Array): Promise<Uint8Array>;
}

/** Where a device remembers each computer's service key, learned at enrollment. */
export interface ElevatedServicePins {
  get(computerId: string): Promise<Uint8Array | null>;
  set(computerId: string, serviceKey: Uint8Array): Promise<void>;
}

export interface ElevatedFrameLink {
  send(frame: ElevatedPipeFrame): void | Promise<void>;
  /** Rejects when the connection closes or times out. */
  receive(): Promise<ElevatedPipeFrame>;
}

export type ElevatedHandshakeFailure =
  | "unexpected-frame"
  | "service-key-mismatch"
  | "bad-service-signature"
  | "declined"
  | "link-failed";

export type ElevatedHandshakeResult =
  | { status: "ready"; session: ElevatedDeviceSession; serviceKey: Uint8Array }
  | { status: "refused"; code: ElevatedRefusal }
  /**
   * The service does not know this device (or the device has no pin yet). The
   * session is over and nothing is pinned: the person must match `code` with
   * the computer's before `serviceKey` is trusted. `pinned` is true when this
   * key is already the pin, so only the computer's approval is missing.
   */
  | { status: "enrolling"; code: string; serviceKey: Uint8Array; pinned: boolean }
  | { status: "failed"; reason: ElevatedHandshakeFailure };

export class ElevatedDeviceSession {
  private counter = 0;
  private received = 0;
  constructor(
    readonly level: DesktopPermissionLevel,
    private readonly key: CryptoKey,
    /** What the service said this device holds beyond its level, from READY. */
    readonly capabilities: readonly DesktopPermissionCapability[] = [],
  ) {}

  /** The next sealed input frame. Counters only ever go up. */
  async sealInput(plaintext: Uint8Array): Promise<ElevatedPipeFrame> {
    const counter = this.counter + 1;
    const sealed = await sealElevatedInput(this.key, "to-service", counter, plaintext);
    this.counter = counter;
    return { type: "sealed-input", counter, sealed };
  }

  /**
   * Opens one sealed frame from the service. Null when it was replayed,
   * reordered or altered. Calls must be made one at a time, in arrival order.
   */
  async openFromService(frame: {
    counter: number;
    sealed: Uint8Array;
  }): Promise<Uint8Array | null> {
    const plaintext = await openElevatedInput(
      this.key,
      "to-device",
      this.received,
      frame.counter,
      frame.sealed,
    );
    if (plaintext) this.received = frame.counter;
    return plaintext;
  }
}

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Runs one handshake. `pinned` is the service key learned at enrollment; with
 * `null` this is enrollment, and `confirm` must show the code and return true
 * only after the person matched it with the code on the computer. A pinned
 * service never asks for confirmation, and a different key is refused.
 */
export async function runElevatedDeviceHandshake(
  store: ElevatedDeviceKeyStore,
  link: ElevatedFrameLink,
  options: {
    pinned: Uint8Array | null;
    confirm?: (code: string, serviceKey: Uint8Array) => Promise<boolean>;
  },
): Promise<ElevatedHandshakeResult> {
  try {
    const deviceKey = await store.getPublicKey();
    const deviceEphemeral = await store.newEphemeral();
    await link.send({ type: "hello-device", deviceKey, deviceEphemeral });

    const hello = await link.receive();
    if (hello.type === "refused") return { status: "refused", code: hello.code };
    if (hello.type === "enroll-pending") {
      // A different key than the pin is never re-pinned silently.
      if (options.pinned && !same(options.pinned, hello.serviceKey))
        return { status: "failed", reason: "service-key-mismatch" };
      return {
        status: "enrolling",
        code: await enrollmentCodeFor(deviceKey, hello.serviceKey),
        serviceKey: hello.serviceKey,
        pinned: options.pinned !== null,
      };
    }
    if (hello.type !== "hello-service") return { status: "failed", reason: "unexpected-frame" };
    if (options.pinned && !same(options.pinned, hello.serviceKey))
      return { status: "failed", reason: "service-key-mismatch" };

    const values = {
      deviceKey,
      serviceKey: hello.serviceKey,
      deviceEphemeral,
      serviceEphemeral: hello.serviceEphemeral,
      challenge: hello.challenge,
    };
    if (
      !(await verifyElevatedTranscript(hello.serviceKey, "service", values, hello.serviceSignature))
    )
      return { status: "failed", reason: "bad-service-signature" };

    if (!options.pinned) {
      const code = await enrollmentCodeFor(deviceKey, hello.serviceKey);
      // Without a confirmation hook the person confirms later, outside this session.
      if (!options.confirm)
        return { status: "enrolling", code, serviceKey: hello.serviceKey, pinned: false };
      if (!options.confirm || !(await options.confirm(code, hello.serviceKey)))
        return { status: "failed", reason: "declined" };
    }

    const deviceSignature = await store.signTranscript(elevatedSessionTranscript("device", values));
    await link.send({ type: "device-proof", deviceSignature });

    const ready = await link.receive();
    if (ready.type === "refused") return { status: "refused", code: ready.code };
    if (ready.type !== "ready") return { status: "failed", reason: "unexpected-frame" };

    const secret = await store.ecdh(deviceEphemeral, hello.serviceEphemeral);
    const key = await deriveElevatedSessionKeyFromSecret(secret, values);
    return {
      status: "ready",
      session: new ElevatedDeviceSession(ready.level, key, ready.capabilities ?? []),
      serviceKey: hello.serviceKey,
    };
  } catch {
    return { status: "failed", reason: "link-failed" };
  }
}

/** Enrollment, then a pin: the key is saved only after a ready session. */
export async function enrollElevatedDevice(
  store: ElevatedDeviceKeyStore,
  pins: ElevatedServicePins,
  computerId: string,
  link: ElevatedFrameLink,
  confirm: (code: string, serviceKey: Uint8Array) => Promise<boolean>,
): Promise<ElevatedHandshakeResult> {
  const result = await runElevatedDeviceHandshake(store, link, { pinned: null, confirm });
  if (result.status === "ready") await pins.set(computerId, result.serviceKey);
  return result;
}
