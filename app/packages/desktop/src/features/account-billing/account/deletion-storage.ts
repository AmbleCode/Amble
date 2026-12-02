import * as fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { isAbsolute, join } from "node:path";
import { AccountStorageError, type AccountEncryption } from "./storage.js";

export interface DeletionReceipt {
  userId: string;
  receipt: string;
}
export interface DeletionReceiptStorage {
  read(): Promise<DeletionReceipt[]>;
  write(value: DeletionReceipt[]): Promise<void>;
}
const limit = 8192;
export function parseDeletionReceipts(value: unknown): DeletionReceipt[] {
  if (!Array.isArray(value) || value.length > 8) throw new AccountStorageError();
  const users = new Set<string>();
  for (const item of value) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).sort().join(",") !== "receipt,userId" ||
      typeof item.userId !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(item.userId) ||
      users.has(item.userId) ||
      typeof item.receipt !== "string" ||
      !/^[a-f0-9]{64}$/.test(item.receipt)
    )
      throw new AccountStorageError();
    users.add(item.userId);
  }
  return value.map((item) => ({ userId: item.userId, receipt: item.receipt }));
}
export function createDeletionReceiptStorage(
  directory: string,
  encryption: AccountEncryption,
  options: {
    projectUrl: string;
    platform?: NodeJS.Platform;
    replaceFile?: typeof fs.rename;
  },
): DeletionReceiptStorage {
  if (!isAbsolute(directory) || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(options.projectUrl))
    throw new AccountStorageError();
  const target = join(directory, "account-deletion-receipts.enc");
  let operations: Promise<unknown> = Promise.resolve();
  function serial<T>(operation: () => Promise<T>) {
    const result = operations.then(async () => {
      try {
        if (
          !(await encryption.isEncryptionAvailable()) ||
          ((options.platform ?? process.platform) === "linux" &&
            encryption.getSelectedStorageBackend() === "basic_text")
        )
          throw new AccountStorageError();
        return await operation();
      } catch {
        throw new AccountStorageError();
      }
    });
    operations = result.catch(() => {});
    return result;
  }
  async function checkDirectory() {
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new AccountStorageError();
  }
  async function read() {
    let stat;
    try {
      await checkDirectory();
      stat = await fs.lstat(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > limit)
      throw new AccountStorageError();
    const file = await fs.open(target, "r");
    try {
      const opened = await file.stat();
      if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1)
        throw new AccountStorageError();
      const bytes = Buffer.alloc(limit + 1);
      let size = 0;
      while (size < bytes.length) {
        const result = await file.read(bytes, size, bytes.length - size, size);
        if (!result.bytesRead) break;
        size += result.bytesRead;
      }
      if (size > limit) throw new AccountStorageError();
      const plain = await encryption.decryptString(bytes.subarray(0, size));
      if (Buffer.byteLength(plain) > limit) throw new AccountStorageError();
      const value: unknown = JSON.parse(plain);
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        Object.keys(value).sort().join(",") !== "projectUrl,receipts" ||
        (value as { projectUrl?: unknown }).projectUrl !== options.projectUrl
      )
        throw new AccountStorageError();
      return parseDeletionReceipts((value as { receipts?: unknown }).receipts);
    } finally {
      await file.close();
    }
  }
  return {
    read: () => serial(read),
    write(value) {
      const receipts = parseDeletionReceipts(value);
      return serial(async () => {
        await fs.mkdir(directory, { recursive: true });
        await checkDirectory();
        await read();
        const bytes = await encryption.encryptString(
          JSON.stringify({ projectUrl: options.projectUrl, receipts }),
        );
        if (!bytes.length || bytes.length > limit) throw new AccountStorageError();
        const temporary = join(directory, `account-deletion-${randomUUID()}.tmp`);
        const file = await fs.open(temporary, "wx", 0o600);
        try {
          try {
            await file.writeFile(bytes);
            await file.sync();
          } finally {
            await file.close();
          }
          await (options.replaceFile ?? fs.rename)(temporary, target);
        } finally {
          await fs.rm(temporary, { force: true });
        }
      });
    },
  };
}
