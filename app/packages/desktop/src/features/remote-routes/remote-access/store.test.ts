import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ownerConnections, saveOwner, type OwnerConnection } from "./store.js";

const fixture = vi.hoisted(() => ({
  home: "",
  isEncryptionAvailable: vi.fn(() => false),
  encryptString: vi.fn((value: string) => Buffer.from(value)),
  decryptString: vi.fn((value: Buffer) => value.toString()),
}));

vi.mock("electron", () => ({
  app: { getPath: () => fixture.home },
  safeStorage: {
    isEncryptionAvailable: fixture.isEncryptionAvailable,
    getSelectedStorageBackend: () => "keychain",
    encryptString: fixture.encryptString,
    decryptString: fixture.decryptString,
  },
}));

const connection: OwnerConnection = {
  principalId: "owner",
  label: "Desktop",
  credential: "fixture-credential",
  permissions: ["workspace.read"],
  offer: {
    kind: "amble-owner-lan-v1",
    serverId: "host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    endpoint: { address: "192.168.1.2", port: 6792 },
  },
};

beforeEach(() => {
  fixture.home = mkdtempSync(path.join(tmpdir(), "amble-owner-store-"));
  fixture.isEncryptionAvailable.mockReset().mockReturnValue(false);
  fixture.encryptString.mockClear();
  fixture.decryptString.mockClear();
});

afterEach(() => rmSync(fixture.home, { recursive: true, force: true }));

test("a fresh owner store returns an empty list without touching secure storage", () => {
  expect(ownerConnections()).toEqual([]);
  expect(fixture.isEncryptionAvailable).not.toHaveBeenCalled();
  expect(fixture.decryptString).not.toHaveBeenCalled();
});

test("a fresh owner store still refuses writes when secure storage is unavailable", () => {
  expect(() => saveOwner(connection)).toThrow("OWNER_SECURE_STORAGE_UNAVAILABLE");
  expect(fixture.encryptString).not.toHaveBeenCalled();
  expect(existsSync(path.join(fixture.home, "remote-owner-connections.enc"))).toBe(false);
});

test("a saved owner store still refuses reads when secure storage is unavailable", () => {
  writeFileSync(path.join(fixture.home, "remote-owner-connections.enc"), Buffer.from("ciphertext"));
  expect(() => ownerConnections()).toThrow("OWNER_SECURE_STORAGE_UNAVAILABLE");
  expect(fixture.isEncryptionAvailable).toHaveBeenCalledOnce();
  expect(fixture.decryptString).not.toHaveBeenCalled();
});
