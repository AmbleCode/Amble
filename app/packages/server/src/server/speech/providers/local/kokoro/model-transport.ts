import { createWriteStream } from "node:fs";
import { lstat, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import { spawnProcess } from "../../../../../utils/spawn.js";
import type { KokoroSource } from "./model-assets.js";

function archiveTar(): string {
  // GNU tar can interpret a Windows drive-letter path as a remote archive.
  return os.platform() === "win32"
    ? path.win32.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
    : "tar";
}

function limitedHashStream(limit: number, expected: string): Transform {
  let count = 0;
  const hash = createHash("sha256");
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      count += chunk.length;
      if (count > limit) {
        callback(new Error("KOKORO_DOWNLOAD_TOO_LARGE"));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    },
    flush(callback) {
      callback(hash.digest("hex") === expected ? null : new Error("KOKORO_DOWNLOAD_HASH_MISMATCH"));
    },
  });
}

async function* responseBytes(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) return;
      yield result.value;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function listMembers(archive: string, signal?: AbortSignal): Promise<string[]> {
  const child = spawnProcess(archiveTar(), ["tvf", archive], {
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    signal,
  });
  if (!child.stdout) throw new Error("KOKORO_ARCHIVE_LIST_FAILED");
  const exit = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error("KOKORO_ARCHIVE_LIST_FAILED")),
    );
  });
  // Observe early exits even while stdout is being drained.
  void exit.catch(() => undefined);
  child.stderr?.resume();
  const buffers: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of child.stdout) {
      const bytes = Buffer.from(chunk);
      total += bytes.length;
      if (total > 4 * 1024 * 1024) throw new Error("KOKORO_ARCHIVE_LIST_TOO_LARGE");
      buffers.push(bytes);
    }
    await exit;
    return Buffer.concat(buffers).toString("utf8").split(/\r?\n/u).filter(Boolean);
  } catch (error) {
    child.kill();
    await exit.catch(() => undefined);
    throw error;
  }
}

export async function readKokoroArchiveMembers(options: {
  source: KokoroSource;
  staging: string;
  signal?: AbortSignal;
}): Promise<string> {
  options.signal?.throwIfAborted();
  const archive = path.join(options.staging, ".transport.tar.bz2");
  const response = await fetch(options.source.archiveUrl, { signal: options.signal });
  if (!response.ok || !response.body) throw new Error("KOKORO_DOWNLOAD_FAILED");
  await pipeline(
    responseBytes(response.body),
    limitedHashStream(1024 * 1024 * 1024, options.source.archiveSha256!),
    createWriteStream(archive, { flags: "wx" }),
    { signal: options.signal },
  );
  const entries = await listMembers(archive, options.signal);
  for (const file of options.source.files) {
    // Every pinned archive stores its members under a directory named after the model.
    const member = `${options.source.modelId}/${file.name}`;
    const matches = entries.filter((entry) => entry.endsWith(` ${member}`));
    if (matches.length !== 1 || !matches[0].startsWith("-"))
      throw new Error("KOKORO_ARCHIVE_MEMBER_INVALID");
  }
  return archive;
}

/** Fetches each member on its own from an immutable revision, checking size and hash. */
export async function downloadKokoroFiles(options: {
  filesBaseUrl: string;
  source: KokoroSource;
  staging: string;
  signal?: AbortSignal;
}): Promise<void> {
  for (const file of options.source.files) {
    options.signal?.throwIfAborted();
    const response = await fetch(`${options.filesBaseUrl}/${file.name}`, {
      signal: options.signal,
    });
    if (!response.ok || !response.body) throw new Error("KOKORO_DOWNLOAD_FAILED");
    await pipeline(
      responseBytes(response.body),
      limitedHashStream(file.bytes!, file.sha256!),
      createWriteStream(path.join(options.staging, file.name), { flags: "wx" }),
      { signal: options.signal },
    );
  }
}

export async function extractKokoroMember(options: {
  archive: string;
  staging: string;
  modelId: string;
  file: KokoroSource["files"][number];
  signal?: AbortSignal;
}): Promise<void> {
  const child = spawnProcess(
    archiveTar(),
    ["xOf", options.archive, `${options.modelId}/${options.file.name}`],
    { shell: false, stdio: ["ignore", "pipe", "pipe"], signal: options.signal },
  );
  if (!child.stdout) throw new Error("KOKORO_ARCHIVE_EXTRACT_FAILED");
  child.stderr?.resume();
  const exit = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error("KOKORO_ARCHIVE_EXTRACT_FAILED")),
    );
  });
  void exit.catch(() => undefined);
  const destination = path.join(options.staging, options.file.name);
  try {
    await pipeline(
      child.stdout,
      limitedHashStream(options.file.bytes!, options.file.sha256!),
      createWriteStream(destination, { flags: "wx" }),
      { signal: options.signal },
    );
    await exit;
    if ((await lstat(destination)).size !== options.file.bytes)
      throw new Error("KOKORO_MODEL_MEMBER_SIZE_INVALID");
  } catch (error) {
    child.kill();
    await exit.catch(() => undefined);
    throw error;
  }
}

export async function removeKokoroTransport(staging: string): Promise<void> {
  const archive = path.join(staging, ".transport.tar.bz2");
  // Remove only the exact exclusively-created transport file, never a user tree.
  await rm(archive, { force: true });
}
