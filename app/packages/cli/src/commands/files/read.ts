import type { Command } from "commander";
import type { CommandError } from "../../output/index.js";
import {
  connectFilesClient,
  resolveFilesCwd,
  toFilesCommandError,
  type FilesCommandOptions,
} from "./shared.js";

const MAX_READ_BYTES = 64 * 1024 * 1024;

export interface FilesReadOptions extends FilesCommandOptions {
  cwd?: string;
  workspace?: string;
  maxBytes?: string;
}

export function parseMaxBytes(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const value = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isInteger(value) || value < 1 || value > MAX_READ_BYTES) {
    throw {
      code: "INVALID_OPTIONS",
      message: `--max-bytes must be an integer between 1 and ${MAX_READ_BYTES}`,
    } satisfies CommandError;
  }
  return value;
}

/**
 * Write one workspace file to stdout unchanged. Bytes are written verbatim so
 * binary and text files round-trip; errors propagate to the CLI error renderer.
 */
export async function runReadCommand(
  path: string,
  options: FilesReadOptions,
  _command: Command,
): Promise<void> {
  const client = await connectFilesClient(options.daemonTarget);
  try {
    const cwd = await resolveFilesCwd(client, options);
    const file = await client.readFile(cwd, path, undefined, parseMaxBytes(options.maxBytes));
    process.stdout.write(Buffer.from(file.bytes));
  } catch (error) {
    throw toFilesCommandError("FILES_READ_FAILED", "read file", error);
  } finally {
    await client.close().catch(() => {});
  }
}
