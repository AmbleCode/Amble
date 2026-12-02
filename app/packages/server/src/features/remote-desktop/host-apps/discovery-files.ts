import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, opendir } from "node:fs/promises";
import { join } from "node:path";
import { HOST_APPS_MAX, type HostApp } from "@getpaseo/protocol/host-apps";

/** Bound traversal as well as output; never crawl an entire home directory. */
const MAX_ENTRIES = 8_000;
const MAX_DEPTH = 5;
export const METADATA_MAX_BYTES = 256 * 1024;

export function missingFile(error: unknown): boolean {
  return ["ENOENT", "ENOTDIR", "ELOOP"].includes((error as NodeJS.ErrnoException)?.code ?? "");
}

/** Follow launcher file links (Flatpak uses them), but never directory links. */
export async function* applicationFiles(
  roots: readonly string[],
  suffix: string,
  signal: AbortSignal,
): AsyncGenerator<{ path: string; relativePath: string }> {
  let visited = 0;
  async function* walk(
    directory: string,
    relativePath: string,
    depth: number,
  ): AsyncGenerator<{
    path: string;
    relativePath: string;
  }> {
    signal.throwIfAborted();
    let handle;
    try {
      handle = await opendir(directory);
    } catch (error) {
      if (missingFile(error)) return;
      throw error;
    }
    for await (const entry of handle) {
      signal.throwIfAborted();
      if (++visited > MAX_ENTRIES) return;
      if (entry.name.startsWith(".")) continue;
      const path = join(directory, entry.name);
      const relative = relativePath ? `${relativePath}/${entry.name}` : entry.name;
      if (entry.name.endsWith(suffix)) {
        yield { path, relativePath: relative };
      } else if (
        entry.isDirectory() &&
        !/\.(app|framework|bundle)$/.test(entry.name) &&
        depth < MAX_DEPTH
      ) {
        yield* walk(path, relative, depth + 1);
      }
    }
  }
  for (const root of roots) {
    if (visited >= MAX_ENTRIES) break;
    yield* walk(root, "", 0);
  }
}

/** Nonblocking open plus fstat excludes FIFOs/devices and bounds growing files. */
export async function readMetadata(path: string): Promise<Buffer | null> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    const info = await handle.stat();
    if (!info.isFile() || info.size > METADATA_MAX_BYTES) return null;
    const bytes = Buffer.alloc(METADATA_MAX_BYTES + 1);
    let size = 0;
    while (size < bytes.length) {
      const read = await handle.read(bytes, size, bytes.length - size, null);
      if (!read.bytesRead) break;
      size += read.bytesRead;
    }
    return size > METADATA_MAX_BYTES ? null : bytes.subarray(0, size);
  } catch (error) {
    if (missingFile(error)) return null;
    throw error;
  } finally {
    await handle?.close();
  }
}

function isControlCharacter(character: string): boolean {
  const code = character.charCodeAt(0);
  return code < 32 || code === 127;
}

export function discoveredApp(identity: string, name: string, target: string): HostApp | null {
  const label = Array.from(name.trim())
    .map((character) => (isControlCharacter(character) ? " " : character))
    .join("")
    .slice(0, 200);
  // A truncated path could select a different target. Omit it instead.
  if (!label || !target || target.length > 500 || Array.from(target).some(isControlCharacter))
    return null;
  return {
    id: `app-${createHash("sha256").update(identity).digest("hex").slice(0, 32)}`,
    name: label,
    target,
  };
}

export function sortDiscoveredApps(apps: HostApp[]): HostApp[] {
  return apps.sort((a, b) => a.name.localeCompare(b.name)).slice(0, HOST_APPS_MAX);
}
