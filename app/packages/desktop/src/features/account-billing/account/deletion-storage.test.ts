import { expect, test } from "vitest";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm, readdir, link } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createDeletionReceiptStorage } from "./deletion-storage.js";
const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const record = { userId: "11111111-1111-4111-8111-111111111111", receipt: "a".repeat(64) };
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "amble-deletion-storage-"));
  const key = randomBytes(32);
  const encryption = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "os",
    encryptString(value: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]);
    },
    decryptString(value: Buffer) {
      const cipher = createDecipheriv("aes-256-gcm", key, value.subarray(0, 12));
      cipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString("utf8");
    },
  };
  return {
    directory,
    encryption,
    target: join(directory, "account-deletion-receipts.enc"),
    store: createDeletionReceiptStorage(directory, encryption, { projectUrl }),
    async close() {
      expect(dirname(resolve(directory))).toBe(resolve(tmpdir()));
      expect(basename(directory)).toMatch(/^amble-deletion-storage-/);
      await rm(directory, { recursive: true, force: true });
    },
  };
}
test("receipts are encrypted and atomic without altering account or pairing files", async () => {
  const f = await fixture();
  try {
    await writeFile(join(f.directory, "account-session.enc"), "unrelated-account");
    expect(await f.store.read()).toEqual([]);
    await f.store.write([record]);
    expect(await f.store.read()).toEqual([record]);
    expect((await readFile(f.target)).includes(Buffer.from(record.receipt))).toBe(false);
    await f.store.write([]);
    expect(await f.store.read()).toEqual([]);
    expect(await readFile(join(f.directory, "account-session.enc"), "utf8")).toBe(
      "unrelated-account",
    );
    expect((await readdir(f.directory)).sort()).toEqual([
      "account-deletion-receipts.enc",
      "account-session.enc",
    ]);
  } finally {
    await f.close();
  }
});
test("unsafe encryption, wrong project, duplicate receipts and replacement failures preserve existing data", async () => {
  const f = await fixture();
  try {
    await f.store.write([record]);
    const before = await readFile(f.target);
    const disabled = createDeletionReceiptStorage(
      f.directory,
      { ...f.encryption, getSelectedStorageBackend: () => "basic_text" },
      { projectUrl, platform: "linux" },
    );
    await expect(disabled.write([])).rejects.toThrow("STORAGE_UNAVAILABLE");
    const wrongProject = createDeletionReceiptStorage(f.directory, f.encryption, {
      projectUrl: "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
    });
    await expect(wrongProject.read()).rejects.toThrow("STORAGE_UNAVAILABLE");
    expect(() => f.store.write([record, record])).toThrow("STORAGE_UNAVAILABLE");
    const failed = createDeletionReceiptStorage(f.directory, f.encryption, {
      projectUrl,
      replaceFile: async () => {
        throw new Error("private path");
      },
    });
    await expect(failed.write([])).rejects.toThrow("STORAGE_UNAVAILABLE");
    expect(await readFile(f.target)).toEqual(before);
  } finally {
    await f.close();
  }
});
test("hard-linked or oversized receipt files are denied before decryption or replacement", async () => {
  const f = await fixture();
  try {
    await f.store.write([record]);
    await link(f.target, join(f.directory, "linked.enc"));
    await expect(f.store.read()).rejects.toThrow("STORAGE_UNAVAILABLE");
    await expect(f.store.write([])).rejects.toThrow("STORAGE_UNAVAILABLE");
    await rm(join(f.directory, "linked.enc"));
    await writeFile(f.target, Buffer.alloc(8193));
    await expect(f.store.read()).rejects.toThrow("STORAGE_UNAVAILABLE");
  } finally {
    await f.close();
  }
});
