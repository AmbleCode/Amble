import { afterEach, expect, test } from "vitest";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { link, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createAccountStorage, type AccountEncryption } from "./storage.js";
import { createAccountHostIdentityStorage } from "./host-identities.js";
import { createAccountSignInMethodStorage } from "./sign-in-method.js";

const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const otherProject = "https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "amble-account-storage-"));
  roots.push(root);
  const key = randomBytes(32);
  const encryption = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString(value) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
    },
    decryptString(value) {
      const cipher = createDecipheriv("aes-256-gcm", key, value.subarray(0, 12));
      cipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString("utf8");
    },
  } satisfies AccountEncryption;
  const record = { hostId: randomUUID(), projectUrl, refreshToken: "fixture-refresh-credential" };
  const path = join(root, "account-session.enc");
  const store = createAccountStorage(root, encryption, { projectUrl });
  return { root, encryption, record, path, store };
}

test("the encrypted account map leaves the exact previous-release session schema readable", async () => {
  const { root, encryption, record, store, path } = await fixture();
  await store.write(record);
  const identities = createAccountHostIdentityStorage(root, encryption, { projectUrl });
  const userId = randomUUID();
  const map = {
    version: 1 as const,
    projectUrl,
    bindings: [{ userId, hostId: record.hostId }],
    candidates: [randomUUID()],
  };
  expect(await identities.read()).toBeNull();
  await identities.write(map);
  expect(await identities.read()).toEqual(map);
  expect(
    (await readFile(join(root, "account-host-identities.enc"))).includes(Buffer.from(userId)),
  ).toBe(false);
  const oldSchema = JSON.parse(encryption.decryptString(await readFile(path)));
  expect(Object.keys(oldSchema).sort()).toEqual(["hostId", "projectUrl", "refreshToken"]);
  expect(oldSchema).toEqual(record);
  expect(await createAccountStorage(root, encryption, { projectUrl }).read()).toEqual(record);
});

test("invalid or cross-project account maps never overwrite retained associations", async () => {
  const { root, encryption, record } = await fixture();
  const identities = createAccountHostIdentityStorage(root, encryption, { projectUrl });
  const binding = { userId: randomUUID(), hostId: record.hostId };
  const map = { version: 1 as const, projectUrl, bindings: [binding], candidates: [] as string[] };
  await identities.write(map);
  for (const invalid of [
    { ...map, projectUrl: otherProject },
    { ...map, candidates: [binding.hostId] },
    { ...map, bindings: [binding, { ...binding, hostId: randomUUID() }] },
    { ...map, candidates: Array.from({ length: 64 }, () => randomUUID()) },
    { ...map, refreshToken: "unwanted-secret" },
  ])
    await expect(identities.write(invalid)).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(await identities.read()).toEqual(map);
  const plaintext = createAccountHostIdentityStorage(
    root,
    { ...encryption, getSelectedStorageBackend: () => "basic_text" },
    { projectUrl, platform: "linux" },
  );
  await expect(plaintext.read()).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
});

test("reads legacy encrypted records and rotates refresh credentials without changing identity or pairing files", async () => {
  const { root, encryption, record, path, store } = await fixture();
  expect(await store.read()).toBeNull();
  await writeFile(path, encryption.encryptString(JSON.stringify(record)));
  const pairing = join(root, "remote-owner-connections.enc");
  await writeFile(pairing, "unrelated-pairing-fixture");
  expect(await store.read()).toEqual(record);
  await store.write({ ...record, refreshToken: "rotated-fixture" });
  expect(await store.read()).toEqual({ ...record, refreshToken: "rotated-fixture" });
  expect((await readFile(path)).includes(Buffer.from("rotated-fixture"))).toBe(false);
  await store.write({ hostId: record.hostId, projectUrl });
  expect(await store.read()).toEqual({ hostId: record.hostId, projectUrl });
  expect(await readFile(pairing, "utf8")).toBe("unrelated-pairing-fixture");
  expect((await readdir(root)).sort()).toEqual([
    "account-session.enc",
    "remote-owner-connections.enc",
  ]);
});

test("denies unavailable encryption and Linux plaintext fallback before reading or writing", async () => {
  const { root, encryption, record } = await fixture();
  for (const unavailable of [
    { ...encryption, isEncryptionAvailable: () => false },
    { ...encryption, getSelectedStorageBackend: () => "basic_text" },
    {
      ...encryption,
      isEncryptionAvailable: () => {
        throw new Error("private OS details");
      },
    },
  ]) {
    const store = createAccountStorage(root, unavailable, { projectUrl, platform: "linux" });
    await expect(store.read()).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
    await expect(store.write(record)).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  }
  expect(await readdir(root)).toEqual([]);
});

test("rejects corrupt, oversized and malformed persisted records with sanitized errors", async () => {
  const { encryption, path, store, record } = await fixture();
  for (const bytes of [
    Buffer.alloc(32769),
    Buffer.from("corrupt ciphertext"),
    encryption.encryptString("private invalid JSON"),
    encryption.encryptString(JSON.stringify({ ...record, hostId: "bad" })),
    encryption.encryptString(JSON.stringify({ ...record, refreshToken: "x".repeat(8193) })),
    encryption.encryptString(JSON.stringify({ ...record, accessToken: "private" })),
    encryption.encryptString(JSON.stringify({ ...record, projectUrl: "https://foreign.example" })),
  ]) {
    await writeFile(path, bytes);
    try {
      await store.read();
      throw new Error("read unexpectedly succeeded");
    } catch (error) {
      expect((error as Error).message).toBe(
        "ACCOUNT_STORAGE_UNAVAILABLE: Secure account storage is unavailable.",
      );
      expect((error as Error).cause).toBeUndefined();
    }
    await expect(store.write(record)).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
    expect(await readFile(path)).toEqual(bytes);
  }
});

test("refuses project mismatch without returning or replacing another project's refresh credential", async () => {
  const { root, encryption, record, path, store } = await fixture();
  await store.write(record);
  const before = await readFile(path);
  const foreign = createAccountStorage(root, encryption, { projectUrl: otherProject });
  await expect(foreign.read()).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  await expect(foreign.write({ ...record, projectUrl: otherProject })).rejects.toThrow(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  await expect(store.write({ ...record, projectUrl: otherProject })).rejects.toThrow(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(await readFile(path)).toEqual(before);
});

test("failed atomic replacement preserves old credentials and removes only its temporary file", async () => {
  const { root, encryption, record, path, store } = await fixture();
  await store.write(record);
  const before = await readFile(path);
  let readyForCommit = false;
  const failing = createAccountStorage(root, encryption, {
    projectUrl,
    replaceFile: async (temporary) => {
      const payload = await readFile(temporary);
      expect(JSON.parse(encryption.decryptString(payload)).refreshToken).toBe("new-fixture");
      expect(await readFile(path)).toEqual(before);
      readyForCommit = true;
      throw new Error("private filesystem path and credential");
    },
  });
  await expect(failing.write({ ...record, refreshToken: "new-fixture" })).rejects.toThrow(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(readyForCommit).toBe(true);
  expect(await store.read()).toEqual(record);
  expect(await readdir(root)).toEqual(["account-session.enc"]);
});

test("serializes rotation and sign-out; encryption failure cannot destroy the prior session", async () => {
  const { root, encryption, record, store } = await fixture();
  await store.write(record);
  const broken = createAccountStorage(
    root,
    {
      ...encryption,
      encryptString: () => {
        throw new Error("private encryption data");
      },
    },
    { projectUrl },
  );
  await expect(broken.write({ ...record, refreshToken: "new-fixture" })).rejects.toThrow(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(await store.read()).toEqual(record);
  await Promise.all([
    store.write({ ...record, refreshToken: "rotated-fixture" }),
    store.write({ hostId: record.hostId, projectUrl }),
  ]);
  expect(await store.read()).toEqual({ hostId: record.hostId, projectUrl });
});

test("rejects linked storage without changing the linked record", async () => {
  const { root, path, record, store } = await fixture();
  await store.write(record);
  const before = await readFile(path);
  const alias = join(root, "unrelated-link");
  await link(path, alias);
  await expect(store.read()).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  await expect(store.write({ ...record, refreshToken: "new-fixture" })).rejects.toThrow(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(await readFile(alias)).toEqual(before);
  expect(await readFile(path)).toEqual(before);
});

test("snapshots queued rotations before the caller can mutate the record", async () => {
  const { store, record } = await fixture();
  const initial = store.write(record);
  const rotation = { ...record, refreshToken: "intended-rotation" };
  const queued = store.write(rotation);
  rotation.refreshToken = "mutated-rotation";
  rotation.hostId = randomUUID();
  record.refreshToken = "mutated-initial";
  await Promise.all([initial, queued]);
  expect(await store.read()).toEqual({ ...record, refreshToken: "intended-rotation" });
});

test("bounds both encryptor output and decrypted plaintext without overwriting a prior record", async () => {
  const { root, encryption, record, path, store } = await fixture();
  await store.write(record);
  const before = await readFile(path);
  for (const encryptString of [() => Buffer.alloc(32769), () => Buffer.alloc(0)]) {
    const oversized = createAccountStorage(root, { ...encryption, encryptString }, { projectUrl });
    await expect(oversized.write(record)).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
    expect(await readFile(path)).toEqual(before);
    expect(await readdir(root)).toEqual(["account-session.enc"]);
  }
  const expanded = createAccountStorage(
    root,
    { ...encryption, decryptString: () => " ".repeat(32769) },
    { projectUrl },
  );
  await expect(expanded.read()).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(await readFile(path)).toEqual(before);
});

test("removing the sign-in method deletes its file and leaves the session", async () => {
  const { root, encryption, record, store } = await fixture();
  await store.write(record);
  const methods = createAccountSignInMethodStorage(root, encryption, { projectUrl });
  await methods.write({ projectUrl, userId: randomUUID(), provider: "github" });
  expect(await readdir(root)).toContain("account-sign-in-method.enc");
  await methods.remove();
  expect(await readdir(root)).not.toContain("account-sign-in-method.enc");
  expect(await methods.read()).toBeNull();
  await methods.remove();
  expect(await store.read()).toEqual(record);
});
