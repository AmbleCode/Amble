import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import {
  getDownloadableFileInfo,
  openDownloadFile,
} from "../../../server/file-explorer/service.js";
import { extractVideoThumbnail, MAX_THUMBNAIL_BYTES } from "./native.js";

type FileInfo = Awaited<ReturnType<typeof getDownloadableFileInfo>>;
export interface VideoThumbnailRequest {
  root: string;
  relativePath: string;
  signal: AbortSignal;
  authorize(): Promise<boolean>;
}
export interface VideoThumbnailResult {
  info: FileInfo;
  uri: string | null;
}
type ExtractPoster = typeof extractVideoThumbnail;
const MAX_CACHE_ENTRIES = 64;
const FAILURE_TTL_MS = 5 * 60_000;
const PNG_SIGNATURE = "89504e470d0a1a0a";

function validPng(bytes: Buffer): boolean {
  return (
    bytes.length >= 24 &&
    bytes.length <= MAX_THUMBNAIL_BYTES &&
    bytes.subarray(0, 8).toString("hex") === PNG_SIGNATURE &&
    bytes.readUInt32BE(16) > 0 &&
    bytes.readUInt32BE(16) <= 320 &&
    bytes.readUInt32BE(20) > 0 &&
    bytes.readUInt32BE(20) <= 320
  );
}

/** A daemon-owned disk cache and one bounded extraction queue shared by its sessions. */
export class VideoThumbnailCache {
  private tail: Promise<unknown> = Promise.resolve();
  private queued = 0;
  private readonly stopped = new AbortController();
  private readonly failures = new Map<string, number>();
  private prepared: Promise<void> | undefined;
  constructor(
    private readonly directory: string,
    private readonly extract: ExtractPoster = extractVideoThumbnail,
  ) {}

  dispose(): void {
    this.stopped.abort();
  }

  async get(request: VideoThumbnailRequest): Promise<VideoThumbnailResult> {
    const signal = AbortSignal.any([request.signal, this.stopped.signal]);
    const allowed = async () => {
      signal.throwIfAborted();
      if (!(await request.authorize())) throw new Error("DOWNLOAD_DENIED");
      signal.throwIfAborted();
    };
    await allowed();
    const info = await getDownloadableFileInfo(request);
    if (!/^video\/(mp4|x-m4v|quicktime|webm|ogg)$/.test(info.mimeType))
      throw new Error("DOWNLOAD_DENIED");
    const key = createHash("sha256")
      .update(JSON.stringify([request.root, info.path, info.revision]))
      .digest("hex");
    const cachePath = join(this.directory, `${key}.png`);
    const current = async () => {
      await allowed();
      if ((await getDownloadableFileInfo(request)).revision !== info.revision)
        throw new Error("DOWNLOAD_CHANGED");
      await allowed();
    };
    await this.prepare();
    const cached = await this.read(cachePath);
    if (cached) {
      await current();
      return { info, uri: this.uri(cached) };
    }
    if (this.queued >= MAX_CACHE_ENTRIES) throw new Error("DOWNLOAD_LIMIT");
    this.queued++;
    const work = this.tail.then(async () => {
      await current();
      const existing = await this.read(cachePath);
      if (existing) {
        await current();
        return { info, uri: this.uri(existing) };
      }
      if ((this.failures.get(key) ?? 0) > Date.now()) return { info, uri: null };
      // Leave connection/typing work a turn before starting optional native work.
      await new Promise<void>((resolve) => setImmediate(resolve));
      await current();
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const staging = await mkdtemp(join(this.directory, "pending-"));
      try {
        // Hard-link a validated inode, without copying or reading the whole video.
        // The private pinned path prevents a source symlink swap during OS extraction.
        const pinned = join(staging, `video${extname(info.fileName)}`);
        await link(info.absolutePath, pinned);
        const snapshot = await openDownloadFile({
          root: staging,
          relativePath: `video${extname(info.fileName)}`,
        });
        try {
          if (snapshot.revision !== info.revision) throw new Error("DOWNLOAD_CHANGED");
          await current();
          const bytes = await this.extract(pinned, staging, signal);
          await current();
          if (!bytes || !validPng(bytes)) {
            this.rememberFailure(key);
            return { info, uri: null };
          }
          const pending = join(staging, "poster.png");
          await writeFile(pending, bytes, { mode: 0o600 });
          await rename(pending, cachePath);
          await this.prune();
          await current();
          return { info, uri: this.uri(bytes) };
        } finally {
          await snapshot.handle.close();
        }
      } catch (error) {
        await current();
        if (
          error instanceof Error &&
          ["DOWNLOAD_CHANGED", "DOWNLOAD_DENIED"].includes(error.message)
        )
          throw error;
        this.rememberFailure(key);
        return { info, uri: null };
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    });
    this.tail = work.catch(() => undefined);
    try {
      return await work;
    } finally {
      this.queued--;
    }
  }

  private uri(bytes: Buffer): string {
    return `data:image/png;base64,${bytes.toString("base64")}`;
  }
  private prepare(): Promise<void> {
    if (!this.prepared) {
      this.prepared = (async () => {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        // Retire private hard links left by a previous daemon crash. One daemon
        // owns this home; live requests create staging only after preparation.
        const entries = await readdir(this.directory, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && /^pending-[A-Za-z0-9]{6}$/.test(entry.name))
            await rm(join(this.directory, entry.name), { recursive: true, force: true });
        }
        await this.prune();
      })().catch((error) => {
        this.prepared = undefined;
        throw error;
      });
    }
    return this.prepared;
  }
  private rememberFailure(key: string): void {
    this.failures.delete(key);
    this.failures.set(key, Date.now() + FAILURE_TTL_MS);
    if (this.failures.size > MAX_CACHE_ENTRIES)
      this.failures.delete(this.failures.keys().next().value!);
  }
  private async read(path: string): Promise<Buffer | null> {
    try {
      const handle = await open(path, "r");
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > MAX_THUMBNAIL_BYTES) return null;
        const bytes = Buffer.alloc(info.size);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        return bytesRead === bytes.length && validPng(bytes) ? bytes : null;
      } finally {
        await handle.close();
      }
    } catch {
      return null;
    }
  }
  private async prune(): Promise<void> {
    const names = (await readdir(this.directory)).filter((name) =>
      /^[a-f0-9]{64}\.png$/.test(name),
    );
    if (names.length <= MAX_CACHE_ENTRIES) return;
    const entries = await Promise.all(
      names.map(async (name) => ({ name, time: (await stat(join(this.directory, name))).mtimeMs })),
    );
    entries.sort((a, b) => b.time - a.time);
    for (const entry of entries.slice(MAX_CACHE_ENTRIES))
      await rm(join(this.directory, entry.name), { force: true });
  }
}
