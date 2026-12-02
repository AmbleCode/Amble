import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const state = vi.hoisted(() => ({ home: "", available: true }));
vi.mock("electron", () => ({
  app: { getPath: () => state.home },
  safeStorage: {
    isEncryptionAvailable: () => state.available,
    getSelectedStorageBackend: () => "os_crypt",
    encryptString: (value: string) => Buffer.from("protected:" + value),
    decryptString: (value: Buffer) => value.toString().slice(10),
  },
}));
import { installationIdentity } from "./index.js";
beforeEach(() => {
  state.home = mkdtempSync(path.join(tmpdir(), "amble-signing-"));
  state.available = true;
});
afterEach(() => rmSync(state.home, { recursive: true, force: true }));
test("desktop key is persisted through secure storage and reused", async () => {
  const key = await installationIdentity();
  expect((await installationIdentity()).publicKey).toBe(key.publicKey);
  expect(
    readFileSync(path.join(state.home, "client-signing-identity.v1.enc"), "utf8").startsWith(
      "protected:",
    ),
  ).toBe(true);
});
test("desktop refuses insecure storage and retains corrupt protected record for repair", async () => {
  state.available = false;
  await expect(installationIdentity()).rejects.toThrow("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
  state.available = true;
  const file = path.join(state.home, "client-signing-identity.v1.enc");
  writeFileSync(file, "protected:invalid");
  await expect(installationIdentity()).rejects.toThrow("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
  expect(readFileSync(file, "utf8")).toBe("protected:invalid");
});
