import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type {
  ElevatedDeviceKeyStore,
  ElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device";
import {
  createWebCryptoElevatedDeviceKeyStore,
  generateElevatedDeviceIdentity,
  importElevatedDeviceIdentity,
  type ElevatedDeviceIdentity,
} from "@getpaseo/protocol/desktop-elevated-device-key-store";

/**
 * The desktop viewer's elevated-input device key.
 *
 * Protection, stated plainly: the PKCS#8 private key is encrypted with
 * Electron `safeStorage` (Windows DPAPI, macOS Keychain, Linux secret service)
 * in this user's data folder, and held in memory as a non-extractable
 * WebCrypto key. That keeps the key from other Windows users and from a copied
 * disk. It does NOT keep it from a program running as this user, which can ask
 * the same API to decrypt it, and it is not TPM or Secure Enclave backed. This
 * is the "any program running as that user can use it" row of the README table,
 * not the hardware-backed one. Where the platform has no real encryption
 * backend the store refuses to create a key.
 */

export interface SecretStorage {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
  /** Linux only: "basic_text" means no real keyring. */
  getSelectedStorageBackend?(): string;
}

export interface DesktopDeviceKeyOptions {
  directory: string;
  storage: SecretStorage;
  platform?: NodeJS.Platform;
}

const KEY_FILE = "elevated-device-key.v1.enc";
const PINS_FILE = "elevated-service-pins.v1.json";

export class ElevatedKeyStorageUnavailable extends Error {
  constructor() {
    super("ELEVATED_KEY_STORAGE_UNAVAILABLE");
  }
}

function writeAtomically(file: string, data: string | Buffer): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  writeFileSync(temporary, data, { mode: 0o600 });
  renameSync(temporary, file);
}

function usable(options: DesktopDeviceKeyOptions): boolean {
  try {
    if (!options.storage.isEncryptionAvailable()) return false;
    const platform = options.platform ?? process.platform;
    return !(
      platform === "linux" && options.storage.getSelectedStorageBackend?.() === "basic_text"
    );
  } catch {
    return false;
  }
}

async function loadOrCreate(options: DesktopDeviceKeyOptions): Promise<ElevatedDeviceIdentity> {
  if (!usable(options)) throw new ElevatedKeyStorageUnavailable();
  const file = path.join(options.directory, KEY_FILE);
  try {
    if (existsSync(file)) {
      const stored = JSON.parse(options.storage.decryptString(readFileSync(file))) as {
        v?: number;
        pkcs8?: string;
        publicKey?: string;
      };
      if (
        stored.v !== 1 ||
        typeof stored.pkcs8 !== "string" ||
        typeof stored.publicKey !== "string"
      )
        throw new Error("shape");
      const publicKey = new Uint8Array(Buffer.from(stored.publicKey, "base64"));
      if (publicKey.length !== 65 || publicKey[0] !== 4) throw new Error("shape");
      return await importElevatedDeviceIdentity(
        new Uint8Array(Buffer.from(stored.pkcs8, "base64")),
        publicKey,
      );
    }
    const made = await generateElevatedDeviceIdentity(true);
    const plain = JSON.stringify({
      v: 1,
      pkcs8: Buffer.from(made.pkcs8!).toString("base64"),
      publicKey: Buffer.from(made.publicKey).toString("base64"),
    });
    writeAtomically(file, options.storage.encryptString(plain));
    // Read it back before trusting it: a key that cannot be reopened is no key.
    if (options.storage.decryptString(readFileSync(file)) !== plain) throw new Error("readback");
    return await importElevatedDeviceIdentity(made.pkcs8!, made.publicKey);
  } catch {
    throw new ElevatedKeyStorageUnavailable();
  }
}

/** Creates the key on first use; every later call, and every restart, reuses it. */
export function createDesktopElevatedDeviceKeyStore(
  options: DesktopDeviceKeyOptions,
): ElevatedDeviceKeyStore {
  let inner: Promise<ElevatedDeviceKeyStore> | undefined;
  const store = () => {
    inner ??= loadOrCreate(options).then(createWebCryptoElevatedDeviceKeyStore);
    // A failed load is retried next time instead of caching the failure.
    inner.catch(() => {
      inner = undefined;
    });
    return inner;
  };
  return {
    getPublicKey: async () => (await store()).getPublicKey(),
    signTranscript: async (transcript) => (await store()).signTranscript(transcript),
    newEphemeral: async () => (await store()).newEphemeral(),
    ecdh: async (own, peer) => (await store()).ecdh(own, peer),
  };
}

/**
 * Service keys this device has pinned, by computer. A pin is public data, so it
 * is not encrypted; a program running as this user could still rewrite it, which
 * is why the person's code match at enrollment, and the service's own grant
 * list, are the checks that matter.
 */
export function createDesktopElevatedServicePins(options: {
  directory: string;
}): ElevatedServicePins {
  const file = path.join(options.directory, PINS_FILE);
  const read = (): Record<string, string> => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return Object.fromEntries(
        Object.entries(parsed).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
    } catch {
      return {};
    }
  };
  return {
    get(computerId) {
      const value = read()[computerId];
      if (!value) return Promise.resolve(null);
      const key = new Uint8Array(Buffer.from(value, "base64"));
      return Promise.resolve(key.length === 65 && key[0] === 4 ? key : null);
    },
    set(computerId, serviceKey) {
      if (serviceKey.length !== 65 || serviceKey[0] !== 4) return Promise.reject(new Error("key"));
      writeAtomically(
        file,
        JSON.stringify({ ...read(), [computerId]: Buffer.from(serviceKey).toString("base64") }),
      );
      return Promise.resolve();
    },
  };
}

/** Main-process only. Neither the private key nor arbitrary signing crosses IPC. */
export async function desktopElevatedViewerKeys() {
  const { app, safeStorage } = await import("electron");
  const directory = app.getPath("userData");
  return {
    keys: createDesktopElevatedDeviceKeyStore({ directory, storage: safeStorage }),
    pins: createDesktopElevatedServicePins({ directory }),
  };
}
