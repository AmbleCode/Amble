import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  ElevatedKeyStorageUnavailable,
  createDesktopElevatedDeviceKeyStore,
  createDesktopElevatedServicePins,
  type SecretStorage,
} from "./device-key-store.js";

const directories: string[] = [];
const directory = () => {
  const made = mkdtempSync(path.join(tmpdir(), "amble-elevated-keys-"));
  directories.push(made);
  return made;
};
afterEach(() => {
  for (const made of directories.splice(0)) rmSync(made, { recursive: true, force: true });
});

/** Reversible and not the identity, so a test cannot pass by storing plaintext. */
const storage = (overrides: Partial<SecretStorage> = {}): SecretStorage => ({
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(`enc:${Buffer.from(value).toString("hex")}`),
  decryptString: (value) => {
    const text = value.toString();
    if (!text.startsWith("enc:")) throw new Error("not encrypted");
    return Buffer.from(text.slice(4), "hex").toString();
  },
  ...overrides,
});

describe("desktop device key store", () => {
  test("creates a key once, keeps it encrypted, and reuses it after restart", async () => {
    const dir = directory();
    const first = createDesktopElevatedDeviceKeyStore({ directory: dir, storage: storage() });
    const publicKey = await first.getPublicKey();
    expect(publicKey.length).toBe(65);
    const file = readFileSync(path.join(dir, "elevated-device-key.v1.enc"), "utf8");
    expect(file.startsWith("enc:")).toBe(true);
    expect(file).not.toContain("pkcs8");
    const restarted = createDesktopElevatedDeviceKeyStore({ directory: dir, storage: storage() });
    expect(await restarted.getPublicKey()).toEqual(publicKey);
    const signature = await restarted.signTranscript(new Uint8Array([1, 2, 3]));
    expect(signature.length).toBe(64);
  });

  test("refuses to create a key without a real encryption backend", async () => {
    for (const options of [
      { storage: storage({ isEncryptionAvailable: () => false }) },
      {
        storage: storage({ getSelectedStorageBackend: () => "basic_text" }),
        platform: "linux" as const,
      },
    ]) {
      const dir = directory();
      const store = createDesktopElevatedDeviceKeyStore({ directory: dir, ...options });
      await expect(store.getPublicKey()).rejects.toBeInstanceOf(ElevatedKeyStorageUnavailable);
      expect(() => readFileSync(path.join(dir, "elevated-device-key.v1.enc"))).toThrow();
    }
  });

  test("a damaged file is an error, never a silently new identity", async () => {
    const dir = directory();
    writeFileSync(path.join(dir, "elevated-device-key.v1.enc"), "garbage");
    const store = createDesktopElevatedDeviceKeyStore({ directory: dir, storage: storage() });
    await expect(store.getPublicKey()).rejects.toBeInstanceOf(ElevatedKeyStorageUnavailable);
    expect(readFileSync(path.join(dir, "elevated-device-key.v1.enc"), "utf8")).toBe("garbage");
  });

  test("a different user's storage cannot read the file", async () => {
    const dir = directory();
    await createDesktopElevatedDeviceKeyStore({
      directory: dir,
      storage: storage(),
    }).getPublicKey();
    const other = createDesktopElevatedDeviceKeyStore({
      directory: dir,
      storage: storage({
        decryptString: () => {
          throw new Error("wrong user");
        },
      }),
    });
    await expect(other.getPublicKey()).rejects.toBeInstanceOf(ElevatedKeyStorageUnavailable);
  });
});

describe("service pins", () => {
  const key = Object.assign(new Uint8Array(65).fill(7), { 0: 4 });
  test("stores and returns a pin per computer", async () => {
    const pins = createDesktopElevatedServicePins({ directory: directory() });
    expect(await pins.get("pc")).toBeNull();
    await pins.set("pc", key);
    await pins.set("other", Object.assign(new Uint8Array(65).fill(9), { 0: 4 }));
    expect(await pins.get("pc")).toEqual(key);
  });

  test("rejects a malformed key and ignores a damaged file", async () => {
    const dir = directory();
    const pins = createDesktopElevatedServicePins({ directory: dir });
    await expect(pins.set("pc", new Uint8Array(3))).rejects.toThrow();
    writeFileSync(path.join(dir, "elevated-service-pins.v1.json"), "[1,2");
    expect(await pins.get("pc")).toBeNull();
    writeFileSync(
      path.join(dir, "elevated-service-pins.v1.json"),
      JSON.stringify({ pc: Buffer.from([1, 2, 3]).toString("base64") }),
    );
    expect(await pins.get("pc")).toBeNull();
  });
});
