import { expect, test, vi } from "vitest";
import type { SafeStorage } from "electron";
import { createAccountEncryption } from "./electron-encryption.js";
import { createAccountStorage } from "./storage.js";
import { createDeletionReceiptStorage } from "./deletion-storage.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

function fixture() {
  const value = {
    isAsyncEncryptionAvailable: vi.fn(async () => true),
    encryptStringAsync: vi.fn(async (plain: string) => Buffer.from(plain)),
    decryptStringAsync: vi.fn(async (bytes: Buffer) => ({
      result: bytes.toString(),
      shouldReEncrypt: true,
    })),
    isEncryptionAvailable: vi.fn(() => true),
    getSelectedStorageBackend: vi.fn(() => "basic_text"),
    encryptString: vi.fn((plain: string) => Buffer.from(plain)),
    decryptString: vi.fn((bytes: Buffer) => bytes.toString()),
  };
  return { value, native: value as unknown as SafeStorage };
}

test("Mac uses asynchronous OS storage for both vaults and can retry transient denial", async () => {
  const { value, native } = fixture();
  const directory = await mkdtemp(join(tmpdir(), "amble-async-storage-"));
  try {
    const encryption = createAccountEncryption(native, "darwin");
    const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
    const account = createAccountStorage(directory, encryption, { projectUrl, platform: "darwin" });
    const receipts = createDeletionReceiptStorage(directory, encryption, {
      projectUrl,
      platform: "darwin",
    });
    value.isAsyncEncryptionAvailable.mockResolvedValueOnce(false);
    await expect(account.read()).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
    expect(value.isEncryptionAvailable).not.toHaveBeenCalled();
    expect(await account.read()).toBeNull();
    const record = {
      hostId: "10000000-0000-4000-8000-000000000001",
      projectUrl,
      refreshToken: "fixture-only",
    };
    await account.write(record);
    expect(await account.read()).toEqual(record);
    await receipts.write([]);
    expect(await receipts.read()).toEqual([]);
    expect(value.encryptStringAsync).toHaveBeenCalledTimes(2);
    expect(value.decryptStringAsync).toHaveBeenCalledTimes(2);
    expect(value.encryptString).not.toHaveBeenCalled();
    expect(value.decryptString).not.toHaveBeenCalled();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test.each(["win32", "linux"] as const)(
  "%s keeps its existing OS backend and Linux plaintext denial",
  async (platform) => {
    const { value, native } = fixture();
    const encryption = createAccountEncryption(native, platform);
    expect(await encryption.isEncryptionAvailable()).toBe(true);
    expect(encryption.getSelectedStorageBackend()).toBe(platform === "linux" ? "basic_text" : "os");
    expect(value.isAsyncEncryptionAvailable).not.toHaveBeenCalled();
  },
);
