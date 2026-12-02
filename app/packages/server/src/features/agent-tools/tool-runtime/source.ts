import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import { fromBufferPromise } from "yauzl";
import { InstallError, installFailureReason } from "./errors.js";

const MAX_BYTES = 160 * 1024 * 1024;
const MAX_EXPANDED = 512 * 1024 * 1024;

interface VerifiedDownloadInput {
  url: string;
  sha256: string;
  destination: string;
  maxBytes: number;
  expectedBytes?: number;
  signal: AbortSignal;
  onProgress?: (downloadedBytes: number, totalBytes: number | null) => void;
  fetcher?: typeof fetch;
}

function invalidDownloadSource(input: VerifiedDownloadInput): boolean {
  return (
    !input.url.startsWith("https://") ||
    !/^[a-f0-9]{64}$/i.test(input.sha256) ||
    !Number.isSafeInteger(input.maxBytes) ||
    input.maxBytes < 1 ||
    (input.expectedBytes !== undefined &&
      (!Number.isSafeInteger(input.expectedBytes) ||
        input.expectedBytes < 1 ||
        input.expectedBytes > input.maxBytes))
  );
}

function usableDownloadResponse(
  response: Response,
  total: number | null,
  maxBytes: number,
): response is Response & { body: NonNullable<Response["body"]> } {
  return !(
    !response.ok ||
    !response.url.startsWith("https://") ||
    !response.body ||
    (total !== null && (!Number.isSafeInteger(total) || total > maxBytes))
  );
}

/** Stream a feature-owned pinned archive into private storage without buffering it in memory. */
export async function downloadVerifiedToFile(input: VerifiedDownloadInput): Promise<void> {
  assertHostOperation(resolveHostDistribution(), "runtime-install");
  if (invalidDownloadSource(input)) {
    throw new InstallError("TOOL_RUNTIME_SOURCE");
  }
  input.signal.throwIfAborted();
  const folder = path.dirname(input.destination);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = path.join(
    folder,
    `.${path.basename(input.destination)}.${randomUUID()}.partial`,
  );
  let file: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const active = AbortSignal.any([input.signal, AbortSignal.timeout(20 * 60_000)]);
    const response = await (input.fetcher ?? fetch)(input.url, {
      signal: active,
      redirect: "follow",
      credentials: "omit",
      headers: { "Accept-Encoding": "identity" },
    });
    const declared = response.headers.get("content-length");
    const total = declared === null ? null : Number(declared);
    if (!usableDownloadResponse(response, total, input.maxBytes)) {
      await response.body?.cancel();
      throw new InstallError("TOOL_RUNTIME_DOWNLOAD", `E${response.status}`);
    }
    file = await open(temporary, "wx", 0o600);
    const digest = createHash("sha256");
    const reader = response.body.getReader();
    let downloaded = 0;
    try {
      while (true) {
        active.throwIfAborted();
        const item = await reader.read();
        if (item.done) break;
        downloaded += item.value.byteLength;
        if (downloaded > input.maxBytes) throw new InstallError("TOOL_RUNTIME_DOWNLOAD");
        digest.update(item.value);
        let offset = 0;
        while (offset < item.value.byteLength) {
          const { bytesWritten } = await file.write(
            item.value,
            offset,
            item.value.byteLength - offset,
          );
          offset += bytesWritten;
        }
        input.onProgress?.(downloaded, total);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    if (
      (total !== null && downloaded !== total) ||
      (input.expectedBytes !== undefined && downloaded !== input.expectedBytes)
    ) {
      throw new InstallError("TOOL_RUNTIME_DOWNLOAD");
    }
    if (digest.digest("hex").toLowerCase() !== input.sha256.toLowerCase()) {
      throw new InstallError("TOOL_RUNTIME_INTEGRITY");
    }
    await file.sync();
    await file.close();
    file = undefined;
    input.signal.throwIfAborted();
    await rename(temporary, input.destination);
  } catch (error) {
    if (input.signal.aborted) throw new InstallError("TOOL_RUNTIME_CANCELLED");
    if (error instanceof InstallError) throw error;
    throw new InstallError("TOOL_RUNTIME_DOWNLOAD", installFailureReason(error));
  } finally {
    await file?.close().catch(() => undefined);
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

export async function downloadVerified(
  url: string,
  sha256: string,
  signal: AbortSignal,
  maxBytes = MAX_BYTES,
  fetcher: typeof fetch = fetch,
): Promise<Buffer> {
  assertHostOperation(resolveHostDistribution(), "runtime-install");
  const timeout = AbortSignal.timeout(120_000);
  const active = AbortSignal.any([signal, timeout]);
  try {
    const response = await fetcher(url, {
      signal: active,
      redirect: "error",
      credentials: "omit",
      headers: { "Accept-Encoding": "identity" },
    });
    if (
      !response.ok ||
      !response.body ||
      Number(response.headers.get("content-length")) > maxBytes
    ) {
      await response.body?.cancel();
      throw new InstallError("TOOL_RUNTIME_DOWNLOAD", `E${response.status}`);
    }
    const chunks: Uint8Array[] = [];
    const reader = response.body.getReader();
    let size = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.byteLength;
        if (size > maxBytes) throw new InstallError("TOOL_RUNTIME_DOWNLOAD");
        chunks.push(result.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    signal.throwIfAborted();
    const bytes = Buffer.concat(chunks);
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
      throw new InstallError("TOOL_RUNTIME_INTEGRITY");
    }
    return bytes;
  } catch (error) {
    if (signal.aborted) throw new InstallError("TOOL_RUNTIME_CANCELLED");
    if (error instanceof InstallError) throw error;
    throw new InstallError("TOOL_RUNTIME_DOWNLOAD", installFailureReason(error));
  }
}

export function validateImportPath(name: string): string {
  if (
    !name ||
    name.length > 1024 ||
    /[\\:]/.test(name) ||
    [...name].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  ) {
    throw new InstallError("TOOL_RUNTIME_ARCHIVE");
  }
  const clean = name.replace(/\/$/, "");
  const parts = clean.split("/");
  if (
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        /[. ]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
    )
  ) {
    throw new InstallError("TOOL_RUNTIME_ARCHIVE");
  }
  return clean;
}

export function excludedSource(name: string): boolean {
  return name
    .split("/")
    .some(
      (part) =>
        [
          ".git",
          ".amble",
          ".lyre",
          "node_modules",
          ".expo",
          ".next",
          ".medusa",
          "dist",
          "build",
        ].includes(part) ||
        (/^\.env(?:\.|$)/.test(part) && !/\.(example|template|sample)$/.test(part)) ||
        /\.(p8|p12|pfx|pem|key|keystore|jks)$/i.test(part),
    );
}

// The caller owns a freshly created directory. No extraction into an existing project.
export async function extractSourceZip(
  bytes: Buffer,
  destination: string,
  signal: AbortSignal,
  sourceOnly = true,
): Promise<void> {
  try {
    const zip = await fromBufferPromise(bytes, {
      lazyEntries: true,
      strictFileNames: true,
      validateEntrySizes: true,
    });
    const seen = new Set<string>();
    let prefix: string | undefined;
    let total = 0;
    let count = 0;
    try {
      for await (const entry of zip.eachEntry()) {
        signal.throwIfAborted();
        const name = validateImportPath(entry.fileName);
        const parts = name.split("/");
        prefix ??= parts[0];
        if (parts[0] !== prefix || ++count > 30_000 || entry.isEncrypted())
          throw new Error("archive");
        const type = (entry.externalFileAttributes >>> 16) & 0xf000;
        if (type !== 0 && type !== 0x8000 && type !== 0x4000) throw new Error("archive");
        total += entry.uncompressedSize;
        if (total > MAX_EXPANDED || entry.uncompressedSize > 128 * 1024 * 1024)
          throw new Error("archive");
        const relative = parts.slice(1).join("/");
        if (!relative) continue;
        const key = relative.normalize("NFC").toLowerCase();
        if (seen.has(key)) throw new Error("archive");
        seen.add(key);
        if (sourceOnly && excludedSource(relative)) continue;
        const target = path.join(destination, relative);
        if (entry.fileName.endsWith("/")) {
          await mkdir(target, { recursive: true });
        } else {
          await mkdir(path.dirname(target), { recursive: true });
          await pipeline(
            await zip.openReadStreamPromise(entry),
            createWriteStream(target, { flags: "wx", mode: 0o644 }),
            { signal },
          );
        }
      }
    } finally {
      zip.close();
    }
  } catch (error) {
    throw new InstallError(
      signal.aborted ? "TOOL_RUNTIME_CANCELLED" : "TOOL_RUNTIME_ARCHIVE",
      installFailureReason(error),
    );
  }
}
import {
  assertHostOperation,
  resolveHostDistribution,
} from "../../host-presence/host-distribution/index.js";
