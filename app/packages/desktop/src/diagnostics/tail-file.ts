// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { closeSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";

const TAIL_CHUNK_BYTES = 64 * 1024;

interface TailFileOptions {
  throwOnReadError?: boolean;
}

export function tailFile(filePath: string, lines = 50, options: TailFileOptions = {}): string {
  try {
    // Zero, negative and non-finite counts retain the existing Array.slice semantics.
    const content =
      Number.isFinite(lines) && lines >= 1
        ? readTail(filePath, Math.trunc(lines))
        : readFileSync(filePath, "utf-8");
    return content.split("\n").filter(Boolean).slice(-lines).join("\n");
  } catch (error) {
    if (options.throwOnReadError && !isMissingFileError(error)) {
      throw error;
    }
    return "";
  }
}

function readTail(filePath: string, lines: number): string {
  const descriptor = openSync(filePath, "r");
  try {
    const stat = fstatSync(descriptor);
    // Non-regular files may have readable contents without a meaningful size.
    if (!stat.isFile()) return readFileSync(descriptor, "utf-8");

    const chunks: Buffer[] = [];
    let position = stat.size;
    let nonemptyLines = 0;
    let hasContent = false;
    while (position > 0) {
      const length = Math.min(TAIL_CHUNK_BYTES, position);
      position -= length;
      const chunk = Buffer.allocUnsafe(length);
      let bytesRead = 0;
      while (bytesRead < length) {
        const count = readSync(
          descriptor,
          chunk,
          bytesRead,
          length - bytesRead,
          position + bytesRead,
        );
        if (count === 0) break;
        bytesRead += count;
      }

      for (let index = bytesRead - 1; index >= 0; index--) {
        if (chunk[index] !== 0x0a) {
          hasContent = true;
          continue;
        }
        if (!hasContent) continue;
        nonemptyLines++;
        hasContent = false;
        if (nonemptyLines === lines) {
          chunks.push(chunk.subarray(index + 1, bytesRead));
          // Decode complete lines together so split UTF-8 characters remain intact.
          // oxlint-disable-next-line unicorn/no-array-reverse -- ES2022 target; local chunks are no longer used.
          return Buffer.concat(chunks.reverse()).toString("utf-8");
        }
      }
      chunks.push(chunk.subarray(0, bytesRead));
    }
    // oxlint-disable-next-line unicorn/no-array-reverse -- ES2022 target; local chunks are no longer used.
    return Buffer.concat(chunks.reverse()).toString("utf-8");
  } finally {
    closeSync(descriptor);
  }
}

function isMissingFileError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
