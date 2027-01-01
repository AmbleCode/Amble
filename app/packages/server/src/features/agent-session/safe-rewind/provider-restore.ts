import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

const OUTSIDE = "REWIND_OUTSIDE_PROJECT";

function leaves(path: string): boolean {
  return !path || path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path);
}

async function assertNoLink(root: string, parts: readonly string[]): Promise<void> {
  let at = root;
  for (const part of parts) {
    at = join(at, part);
    try {
      if ((await lstat(at)).isSymbolicLink()) throw new Error(OUTSIDE);
    } catch (error) {
      // Nothing there yet: the provider would create it, and there is no link to follow.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw new Error(OUTSIDE, { cause: error });
    }
  }
}

/**
 * The project-relative paths of the files a provider says its own rewind would change. Refuses a
 * file outside the project or reached through a link, which a reviewed restore refuses too.
 */
export async function providerRewindPaths(
  cwd: string,
  files: readonly string[],
): Promise<string[]> {
  const root = await realpath(cwd);
  return Promise.all(
    files.map(async (file) => {
      const target = resolve(cwd, file);
      let inside = relative(cwd, target);
      if (leaves(inside)) inside = relative(root, target);
      if (leaves(inside)) throw new Error(OUTSIDE);
      const parts = inside.split(sep);
      await assertNoLink(root, parts);
      return parts.join("/");
    }),
  );
}

const REASONS: Record<string, string> = {
  REWIND_UNTRACKED_CHANGES: "This project has new files that Git does not track yet.",
  REWIND_DIVERGENT_EDITS: "Files were changed after the agent edited them.",
  REWIND_COVERAGE_UNKNOWN:
    "Amble did not see every change since that message, for example edits made by a command or before the chat was resumed.",
  REWIND_PREVIEW_LIMIT: "The changes are too large to show and check.",
  REWIND_SCOPE_DENIED: "Some changed files are of a kind Amble cannot check.",
  REWIND_CHECKPOINT_UNAVAILABLE: "There is no saved checkpoint for that message.",
  REWIND_ACCESS_DENIED: "Your access to these files does not allow it.",
  REWIND_STALE_REVIEW: "Something changed while Amble was checking.",
  REWIND_NO_PREVIEW: "Amble cannot preview file changes for this provider.",
};

/** Why a reviewed restore cannot be offered, in words for the person. */
export function rewindPreviewRefusal(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const [code = ""] = message.split(":", 1);
  // That refusal is Amble's own sentence and names the file.
  const reason =
    code === "REWIND_FILE_UNVERIFIABLE"
      ? message.slice(code.length + 2)
      : (REASONS[code] ?? "Amble cannot check the files for this chat.");
  return `REWIND_PREVIEW_UNAVAILABLE: ${reason} Nothing was restored.`;
}
