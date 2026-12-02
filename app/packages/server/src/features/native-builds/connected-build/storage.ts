import { lstat, mkdir, open, readFile, rename, rm, readdir } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ConnectedBuildManifestSchema,
  ConnectedBuildReceiptSchema,
} from "@getpaseo/protocol/connected-build";
import { checkedManifest, fail, hash, manifestDigest } from "./policy.js";
import type { OwnershipRecord } from "./types.js";

const fileState = z
  .object({
    path: z.string(),
    sha256: z.string().nullable(),
    revision: z.string().nullable(),
    mode: z.number().nullable(),
  })
  .strict();
const recordSchema = z
  .object({
    version: z.literal(1),
    identity: z.string(),
    manifest: ConnectedBuildManifestSchema.nullable(),
    receipt: ConnectedBuildReceiptSchema.nullable(),
    pending: z
      .object({
        transferId: z.string().uuid(),
        principalId: z.string(),
        identity: z.string(),
        digest: z.string(),
        manifest: ConnectedBuildManifestSchema,
        before: z.array(fileState).max(8192),
      })
      .strict()
      .nullable(),
  })
  .strict();

/** Host-private state only. Project bytes always enter/leave through the project gateway. */
export class ConnectedBuildStorage {
  private storedBytes = 0;
  private writes: Promise<void> = Promise.resolve();
  constructor(
    readonly directory: string,
    private readonly maxBytes = 256 * 1024 * 1024,
  ) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) fail("CONNECTED_BUILD_LIMIT");
  }
  async initialize(): Promise<void> {
    if (!path.isAbsolute(this.directory)) fail("CONNECTED_BUILD_STORAGE_FAILED");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const stat = await lstat(this.directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail("CONNECTED_BUILD_STORAGE_FAILED");
    await mkdir(path.join(this.directory, "blobs"), { mode: 0o700 }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "EEXIST") throw error;
      },
    );
    const blobs = await lstat(path.join(this.directory, "blobs"));
    if (!blobs.isDirectory() || blobs.isSymbolicLink()) fail("CONNECTED_BUILD_STORAGE_FAILED");
    const entries = await readdir(path.join(this.directory, "blobs"));
    if (entries.length > 16384) fail("CONNECTED_BUILD_LIMIT");
    for (const name of entries) {
      const entry = await lstat(this.blobPath(name));
      if (!entry.isFile() || entry.isSymbolicLink() || entry.nlink !== 1)
        fail("CONNECTED_BUILD_STORAGE_FAILED");
      this.storedBytes += entry.size;
      if (this.storedBytes > this.maxBytes) fail("CONNECTED_BUILD_LIMIT");
    }
  }
  private recordPath(key: string): string {
    return path.join(this.directory, `${key}.json`);
  }
  blobPath(digest: string): string {
    if (!/^[a-f0-9]{64}$/u.test(digest)) fail("CONNECTED_BUILD_INVALID");
    return path.join(this.directory, "blobs", digest);
  }
  async blob(digest: string): Promise<Buffer> {
    const filename = this.blobPath(digest);
    const stat = await lstat(filename);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 8 * 1024 * 1024)
      fail("CONNECTED_BUILD_TAMPERED");
    const bytes = await readFile(filename);
    if (hash(bytes) !== digest) fail("CONNECTED_BUILD_TAMPERED");
    return bytes;
  }
  async putBlob(bytes: Buffer, live: () => ReadonlySet<string>): Promise<void> {
    const operation = this.writes.then(() => this.writeBlob(bytes, live));
    this.writes = operation.catch(() => undefined);
    return operation;
  }
  private async writeBlob(bytes: Buffer, live: () => ReadonlySet<string>): Promise<void> {
    const digest = hash(bytes);
    const filename = this.blobPath(digest);
    let handle;
    try {
      handle = await open(filename, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      await this.blob(digest);
      return;
    }
    try {
      if (this.storedBytes + bytes.length > this.maxBytes) await this.prune(live());
      if (this.storedBytes + bytes.length > this.maxBytes) fail("CONNECTED_BUILD_LIMIT");
      await handle.writeFile(bytes);
      await handle.sync();
    } catch (error) {
      await handle.close();
      await rm(filename, { force: true });
      throw error;
    }
    await handle.close();
    this.storedBytes += bytes.length;
  }
  async collect(live: ReadonlySet<string>): Promise<void> {
    const operation = this.writes.then(() => this.prune(live));
    this.writes = operation.catch(() => undefined);
    return operation;
  }
  private async prune(live: ReadonlySet<string>): Promise<void> {
    const keep = new Set(live);
    const records = (await readdir(this.directory)).filter((name) =>
      /^[a-f0-9]{64}\.json$/u.test(name),
    );
    if (records.length > 128) fail("CONNECTED_BUILD_LIMIT");
    for (const name of records) {
      const filename = path.join(this.directory, name);
      const stat = await lstat(filename);
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.nlink !== 1 ||
        stat.size > 4 * 1024 * 1024
      )
        fail("CONNECTED_BUILD_STORAGE_FAILED");
      const parsed = recordSchema.safeParse(JSON.parse(await readFile(filename, "utf8")));
      if (!parsed.success) fail("CONNECTED_BUILD_STORAGE_FAILED");
      if (parsed.data.pending)
        for (const file of parsed.data.pending.manifest.files) keep.add(file.sha256);
    }
    for (const name of await readdir(path.join(this.directory, "blobs"))) {
      const filename = this.blobPath(name);
      if (keep.has(name)) continue;
      const stat = await lstat(filename);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
        fail("CONNECTED_BUILD_STORAGE_FAILED");
      await rm(filename);
      this.storedBytes -= stat.size;
    }
  }
  async chunk(digest: string, offset: number, expectedBytes: number): Promise<Buffer> {
    const filename = this.blobPath(digest);
    const handle = await open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const stat = await handle.stat({ bigint: true });
      const named = await lstat(filename, { bigint: true });
      if (
        !stat.isFile() ||
        stat.nlink !== 1n ||
        named.isSymbolicLink() ||
        stat.ino !== named.ino ||
        stat.dev !== named.dev ||
        stat.size !== BigInt(expectedBytes)
      )
        fail("CONNECTED_BUILD_TAMPERED");
      const bytes = Buffer.alloc(Math.min(64 * 1024, expectedBytes - offset));
      const read = await handle.read(bytes, 0, bytes.length, offset);
      const after = await handle.stat({ bigint: true });
      if (
        read.bytesRead !== bytes.length ||
        stat.size !== after.size ||
        stat.mtimeNs !== after.mtimeNs ||
        stat.ctimeNs !== after.ctimeNs
      )
        fail("CONNECTED_BUILD_TAMPERED");
      return bytes;
    } finally {
      await handle.close();
    }
  }
  async read(key: string, identity: string): Promise<OwnershipRecord> {
    let text: string;
    try {
      const filename = this.recordPath(key);
      const stat = await lstat(filename);
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.nlink !== 1 ||
        stat.size > 4 * 1024 * 1024
      )
        fail("CONNECTED_BUILD_STORAGE_FAILED");
      text = await readFile(filename, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return { version: 1, identity, manifest: null, receipt: null, pending: null };
    }
    const record = recordSchema.safeParse(JSON.parse(text));
    if (!record.success) fail("CONNECTED_BUILD_STORAGE_FAILED");
    if (record.data.identity !== identity) fail("CONNECTED_BUILD_TARGET_CHANGED");
    if (record.data.manifest) checkedManifest(record.data.manifest);
    if (
      record.data.receipt &&
      (!record.data.manifest || manifestDigest(record.data.manifest) !== record.data.receipt.digest)
    )
      fail("CONNECTED_BUILD_TAMPERED");
    if (
      record.data.pending &&
      manifestDigest(checkedManifest(record.data.pending.manifest)) !== record.data.pending.digest
    )
      fail("CONNECTED_BUILD_TAMPERED");
    return record.data;
  }
  async write(key: string, record: OwnershipRecord): Promise<void> {
    const temporary = path.join(this.directory, `${key}.${randomUUID()}.tmp`);
    const handle = await open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify(record));
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await rename(temporary, this.recordPath(key));
      if (process.platform !== "win32") {
        const directory = await open(this.directory, "r");
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
      }
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
