import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import { openPromise } from "yauzl";
import { InstallError } from "./errors.js";
import { validateImportPath } from "./source.js";

export interface VerifiedArchiveInput {
  archivePath: string;
  destination: string;
  format: "zip" | "tar.gz";
  maxEntries: number;
  maxExpandedBytes: number;
  stripComponents?: number;
  /** Reviewed tar distributions sometimes prefix every member with one './'. */
  stripLeadingDot?: boolean;
  signal: AbortSignal;
}

type ArchiveInspector = (
  name: string,
  size: number,
  type: "file" | "directory",
) => { target: string; type: "file" | "directory" } | null;

async function extractZip(input: VerifiedArchiveInput, inspect: ArchiveInspector): Promise<void> {
  const { archivePath, signal } = input;
  const zip = await openPromise(archivePath, {
    lazyEntries: true,
    strictFileNames: true,
    validateEntrySizes: true,
  });
  try {
    for await (const entry of zip.eachEntry()) {
      signal.throwIfAborted();
      if (entry.isEncrypted()) throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      const kind = (entry.externalFileAttributes >>> 16) & 0xf000;
      const directory = entry.fileName.endsWith("/");
      if (kind !== 0 && kind !== (directory ? 0x4000 : 0x8000)) {
        throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      }
      const selected = inspect(
        entry.fileName,
        directory ? 0 : entry.uncompressedSize,
        directory ? "directory" : "file",
      );
      if (!selected) continue;
      if (selected.type === "directory")
        await mkdir(selected.target, { recursive: true, mode: 0o700 });
      else {
        await mkdir(path.dirname(selected.target), { recursive: true, mode: 0o700 });
        await pipeline(
          await zip.openReadStreamPromise(entry),
          createWriteStream(selected.target, { flags: "wx", mode: 0o600 }),
          { signal },
        );
      }
    }
  } finally {
    zip.close();
  }
}

/** Extract only regular files and directories into a new private staging directory. */
export async function extractVerifiedArchive(input: VerifiedArchiveInput): Promise<void> {
  const { archivePath, destination, signal } = input;
  const strip = input.stripComponents ?? 0;
  if (
    !Number.isSafeInteger(input.maxEntries) ||
    input.maxEntries < 1 ||
    !Number.isSafeInteger(input.maxExpandedBytes) ||
    input.maxExpandedBytes < 1 ||
    !Number.isSafeInteger(strip) ||
    strip < 0 ||
    strip > 8
  ) {
    throw new InstallError("TOOL_RUNTIME_ARCHIVE");
  }
  signal.throwIfAborted();
  let created = false;
  let complete = false;
  try {
    await mkdir(destination, { mode: 0o700 });
    created = true;
    let entries = 0;
    let expanded = 0;
    const seen = new Set<string>();
    const inspect = (rawName: string, size: number, type: "file" | "directory") => {
      const name = input.stripLeadingDot && rawName.startsWith("./") ? rawName.slice(2) : rawName;
      if (input.stripLeadingDot && rawName === "./" && type === "directory") return null;
      const clean = validateImportPath(name);
      const relative = clean.split("/").slice(strip).join("/");
      if (!relative) return null;
      validateImportPath(relative);
      if (++entries > input.maxEntries || !Number.isSafeInteger(size) || size < 0) {
        throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      }
      expanded += size;
      if (expanded > input.maxExpandedBytes) throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      const key = relative.normalize("NFC").toLowerCase();
      if (seen.has(key)) throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      seen.add(key);
      const target = path.join(destination, relative);
      const within = path.relative(destination, target);
      if (!within || within.startsWith("..") || path.isAbsolute(within)) {
        throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      }
      return { target, type };
    };
    if (input.format === "zip") {
      await extractZip(input, inspect);
    } else {
      // tar 8 reads the archive itself and extract() settles once. The first refusal (from the
      // filter, the read stream or cancellation) is kept; ending the read stream stops the reader,
      // and the kept refusal is reported instead of the reader's own error.
      const source = createReadStream(archivePath);
      let failure: unknown;
      const fail = (error: unknown) => {
        failure ??= error;
        source.destroy();
      };
      const abort = () => fail(new InstallError("TOOL_RUNTIME_CANCELLED"));
      signal.addEventListener("abort", abort, { once: true });
      try {
        if (signal.aborted) abort();
        await tar.extract({
          input: source,
          cwd: destination,
          strip,
          strict: true,
          preservePaths: false,
          filter: (name, entry) => {
            if (failure) return false;
            try {
              signal.throwIfAborted();
              if (!("type" in entry) || (entry.type !== "File" && entry.type !== "Directory")) {
                throw new InstallError("TOOL_RUNTIME_ARCHIVE");
              }
              return Boolean(
                inspect(
                  name,
                  entry.type === "File" ? entry.size : 0,
                  entry.type === "File" ? "file" : "directory",
                ),
              );
            } catch (error) {
              fail(error);
              return false;
            }
          },
        });
      } catch (error) {
        failure ??= error;
      } finally {
        signal.removeEventListener("abort", abort);
        source.destroy();
      }
      if (failure !== undefined) throw failure;
    }
    complete = true;
  } catch (error) {
    if (signal.aborted) throw new InstallError("TOOL_RUNTIME_CANCELLED");
    if (error instanceof InstallError) throw error;
    throw new InstallError("TOOL_RUNTIME_ARCHIVE");
  } finally {
    if (created && !complete)
      await rm(destination, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
