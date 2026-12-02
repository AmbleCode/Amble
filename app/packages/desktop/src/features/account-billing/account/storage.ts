import * as fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { isAbsolute, join } from "node:path";

const MAX_BYTES = 32_768;
const PROJECT_URL = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/** Compatible with the legacy main-owned account-session.enc plaintext schema. */
export interface AccountSavedSession {
  hostId: string;
  projectUrl: string;
  refreshToken?: string;
}

/** Inject Electron safeStorage after readiness; this module never loads Electron. */
export interface AccountEncryption {
  isEncryptionAvailable(): boolean | Promise<boolean>;
  getSelectedStorageBackend(): string;
  encryptString(value: string): Buffer | Promise<Buffer>;
  decryptString(value: Buffer): string | Promise<string>;
}

export interface AccountStorage {
  read(): Promise<AccountSavedSession | null>;
  write(value: AccountSavedSession): Promise<void>;
}

export class AccountStorageError extends Error {
  readonly code = "ACCOUNT_STORAGE_UNAVAILABLE";
  constructor() {
    super("ACCOUNT_STORAGE_UNAVAILABLE: Secure account storage is unavailable.");
    this.name = "AccountStorageError";
  }
}

function parseRecord(value: unknown): AccountSavedSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AccountStorageError();
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !["hostId", "projectUrl", "refreshToken"].includes(key)) ||
    typeof record.hostId !== "string" ||
    !UUID.test(record.hostId) ||
    typeof record.projectUrl !== "string" ||
    !PROJECT_URL.test(record.projectUrl) ||
    (record.refreshToken !== undefined &&
      (typeof record.refreshToken !== "string" ||
        !record.refreshToken.length ||
        record.refreshToken.length > 8192 ||
        /[\r\n]/.test(record.refreshToken) ||
        record.refreshToken.includes("\0")))
  )
    throw new AccountStorageError();
  return {
    hostId: record.hostId,
    projectUrl: record.projectUrl,
    ...(typeof record.refreshToken === "string" ? { refreshToken: record.refreshToken } : {}),
  };
}

/** The directory is supplied by the trusted desktop profile owner, never by a renderer. */
export function createAccountStorage(
  directory: string,
  encryption: AccountEncryption,
  options: {
    projectUrl: string;
    platform?: NodeJS.Platform;
    /** Trusted injection for atomic replacement and failure testing. */
    replaceFile?: typeof fs.rename;
  },
): AccountStorage {
  return createEncryptedAccountRecordStorage(directory, encryption, options, {
    name: "account-session",
    parse: parseRecord,
  });
}

/** Feature-internal store: both records retain the same encryption and file boundaries. */
export function createEncryptedAccountRecordStorage<T extends { projectUrl: string }>(
  directory: string,
  encryption: AccountEncryption,
  options: { projectUrl: string; platform?: NodeJS.Platform; replaceFile?: typeof fs.rename },
  format: {
    name: "account-session" | "account-host-identities" | "account-sign-in-method";
    parse(value: unknown): T;
  },
): { read(): Promise<T | null>; write(value: T): Promise<void>; remove(): Promise<void> } {
  if (!isAbsolute(directory) || !PROJECT_URL.test(options.projectUrl))
    throw new AccountStorageError();
  const target = join(directory, `${format.name}.enc`);
  const platform = options.platform ?? process.platform;
  let operations: Promise<unknown> = Promise.resolve();
  function serial<Result>(operation: () => Promise<Result>): Promise<Result> {
    const result = operations.then(async () => {
      try {
        if (
          !(await encryption.isEncryptionAvailable()) ||
          (platform === "linux" && encryption.getSelectedStorageBackend() === "basic_text")
        ) {
          throw new AccountStorageError();
        }
        return await operation();
      } catch {
        // Never attach raw filesystem, crypto, JSON or provider errors as causes.
        throw new AccountStorageError();
      }
    });
    operations = result.catch(() => undefined);
    return result;
  }
  async function checkDirectory() {
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new AccountStorageError();
  }
  async function readRecord(): Promise<T | null> {
    let stat;
    try {
      await checkDirectory();
      stat = await fs.lstat(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > MAX_BYTES) {
      throw new AccountStorageError();
    }
    const file = await fs.open(target, "r");
    try {
      const opened = await file.stat();
      if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) {
        throw new AccountStorageError();
      }
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let size = 0;
      while (size < buffer.length) {
        const result = await file.read(buffer, size, buffer.length - size, size);
        if (!result.bytesRead) break;
        size += result.bytesRead;
      }
      if (size > MAX_BYTES) throw new AccountStorageError();
      const plaintext = await encryption.decryptString(buffer.subarray(0, size));
      if (Buffer.byteLength(plaintext) > MAX_BYTES) throw new AccountStorageError();
      const record = format.parse(JSON.parse(plaintext));
      if (record.projectUrl !== options.projectUrl) throw new AccountStorageError();
      return record;
    } finally {
      await file.close();
    }
  }
  return {
    read: () => serial(readRecord),
    // Deleting needs no encryption, so it also works while the keychain is unavailable.
    remove: () => {
      const result = operations.then(() =>
        fs.rm(target, { force: true }).catch(() => {
          throw new AccountStorageError();
        }),
      );
      operations = result.catch(() => undefined);
      return result;
    },
    write: (value) => {
      let record: T;
      try {
        // Snapshot at invocation so callers cannot mutate a queued rotation.
        record = format.parse(value);
      } catch {
        return Promise.reject(new AccountStorageError());
      }
      return serial(async () => {
        if (record.projectUrl !== options.projectUrl) throw new AccountStorageError();
        await fs.mkdir(directory, { recursive: true });
        await checkDirectory();
        // Do not overwrite an unreadable or differently scoped existing session.
        await readRecord();
        const bytes = await encryption.encryptString(JSON.stringify(record));
        if (!bytes.length || bytes.length > MAX_BYTES) throw new AccountStorageError();
        const temporary = join(directory, `${format.name}-${randomUUID()}.tmp`);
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
