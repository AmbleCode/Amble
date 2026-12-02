import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { isSameOrDescendantPath, resolvePathFromBase } from "../../../server/path-utils.js";
import { PaseoToolInputError } from "../../../server/agent/tools/types.js";

/** A file name sent to another computer must stay a plain name, never a path. */
export function transferFileName(value: string | undefined, fallback: string): string {
  const candidate = (value ?? fallback).trim();
  if (
    !candidate ||
    candidate !== candidate.split(/[\\/]/).pop() ||
    Array.from(candidate).some((char) => char.charCodeAt(0) < 32) ||
    candidate.length > 255
  )
    throw new PaseoToolInputError("Use a plain file name without a path.");
  return candidate;
}

/**
 * Resolve a file an agent may send: a regular file at most 1 GiB, inside the caller's
 * workspace or this computer's Downloads folder. Symlinks are resolved before containment.
 */
export async function resolveSendableSourceFile(
  cwd: string,
  requestedPath: string,
): Promise<{ resolved: string; info: Awaited<ReturnType<typeof stat>> }> {
  const requested = resolvePathFromBase(cwd, requestedPath);
  let resolved: string;
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    resolved = await realpath(requested);
    info = await stat(resolved);
  } catch {
    throw new PaseoToolInputError("The source file is unavailable.");
  }
  if (!info.isFile()) throw new PaseoToolInputError("Only regular files can be sent.");
  if (info.size > MAX_FILE_UPLOAD_BYTES)
    throw new PaseoToolInputError("Files must be 1 GiB or smaller.");
  const workspaceRoot = await realpath(cwd).catch(() => null);
  const downloads = await realpath(join(homedir(), "Downloads")).catch(() => null);
  const roots = [workspaceRoot, downloads].filter((root): root is string => root !== null);
  if (!roots.some((root) => isSameOrDescendantPath(root, resolved)))
    throw new PaseoToolInputError(
      "Choose a file inside the current workspace or this computer's Downloads folder.",
    );
  return { resolved, info };
}
