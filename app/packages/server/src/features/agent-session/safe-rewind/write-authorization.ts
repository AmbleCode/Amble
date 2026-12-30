import type { AgentRewindPreview } from "@getpaseo/protocol/messages";
import { RewindFilesystem, fail } from "./filesystem.js";

export function reviewedRewindWriteAuthorization(
  cwd: string,
  file: AgentRewindPreview["files"][number],
  authorize: ((file: string) => Promise<boolean>) & { current?(): boolean },
): (() => Promise<boolean>) & { current(): boolean } {
  const files = new RewindFilesystem(cwd);
  return Object.assign(
    async () => {
      if (!(await authorize(file.path))) return false;
      // Every checkpoint/gateway authorization wait can admit a path replacement.
      // Recheck the reviewed object after that wait, including linked parents/targets.
      const current = await files.read(file.path);
      if (authorize.current?.() === false) return false;
      if (current.revision !== file.revision || current.text !== file.current)
        fail("REWIND_STALE_REVIEW");
      return true;
    },
    { current: () => authorize.current?.() !== false },
  );
}

/**
 * What the host knows about writes performed by one reviewed restore.
 * `written` counts files whose gateway write returned `written`; `unknown` is set when a write threw or
 * returned an error that cannot prove nothing changed, so the outcome of that file is not known.
 */
export interface RewindApplyProgress {
  written: number;
  unknown: boolean;
}

const PRE_WRITE_ERRORS = new Set([
  "FILE_WRITE_DENIED",
  "File is too large to edit",
  "Requested path is not a file",
  "Binary files cannot be edited",
]);

/** A gateway result that proves the file was left untouched. Anything else is an unknown outcome. */
export function isCleanRewindRefusal(result: { status: string; error?: string }): boolean {
  return (
    result.status === "conflict" ||
    (result.status === "error" && PRE_WRITE_ERRORS.has(result.error ?? ""))
  );
}

/**
 * File restoration never publishes raw gateway/provider failures. Without `progress` (or when a write
 * outcome is unknown) the original pessimistic wording is kept: files may already be restored. Only a
 * proven zero-write failure says nothing was restored, and a failure after a completed write says so.
 */
export function reviewedRewindFailure(
  error: unknown,
  progress?: RewindApplyProgress,
  options: { tokenSupplied?: boolean } = {},
): string {
  const code = error instanceof Error ? error.message.split(":", 1)[0] : "";
  if (!progress || progress.unknown) return legacyRewindFailure(code);
  if (progress.written > 0) {
    const done = `${progress.written} reviewed file${progress.written === 1 ? " was" : "s were"} already restored; the remaining restore steps did not complete.`;
    if (code === "REWIND_ACCESS_DENIED")
      return `REWIND_ACCESS_DENIED: Access changed. ${done} Inspect Files and recovery checkpoints.`;
    if (
      code === "REWIND_STALE_REVIEW" ||
      code === "REWIND_DIVERGENT_EDITS" ||
      code === "REWIND_SCOPE_DENIED"
    )
      return `REWIND_STALE_REVIEW: Files or their paths changed. ${done} Keep the newer work and inspect Files and recovery checkpoints.`;
    return `REWIND_APPLY_FAILED: ${done} Inspect Files and recovery checkpoints before retrying.`;
  }
  switch (code) {
    case "REWIND_OUTSIDE_PROJECT":
      return "REWIND_OUTSIDE_PROJECT: Nothing was restored. That rewind would write outside this project or through a link.";
    case "REWIND_REVIEW_REQUIRED":
      return options.tokenSupplied
        ? "REWIND_STALE_REVIEW: Nothing was restored. The review expired or was already used. Prepare a fresh review."
        : "REWIND_REVIEW_REQUIRED: Nothing was restored. Restoring files needs a review first: use Undo on that message, or restore the conversation only.";
    case "REWIND_ACCESS_DENIED":
      return "REWIND_ACCESS_DENIED: Nothing was restored. Access changed. Keep your files and review current project permissions.";
    case "REWIND_STALE_REVIEW":
    case "REWIND_DIVERGENT_EDITS":
    case "REWIND_SCOPE_DENIED":
      return "REWIND_STALE_REVIEW: Nothing was restored. Files or their paths changed. Keep the newer work and prepare a fresh review.";
    case "REWIND_WRITE_REFUSED":
      return "REWIND_WRITE_REFUSED: Nothing was restored. A reviewed file changed or could not be written safely. Prepare a fresh review.";
    default:
      return "REWIND_FAILED: Nothing was restored. Prepare a fresh review or restore the conversation only.";
  }
}

function legacyRewindFailure(code: string): string {
  if (code === "REWIND_ACCESS_DENIED")
    return "REWIND_ACCESS_DENIED: Access changed. Keep your files and review current project permissions.";
  if (
    code === "REWIND_STALE_REVIEW" ||
    code === "REWIND_DIVERGENT_EDITS" ||
    code === "REWIND_SCOPE_DENIED"
  )
    return "REWIND_STALE_REVIEW: Files or their paths changed. Keep the newer work and prepare a fresh review.";
  return "REWIND_APPLY_FAILED: Some files may already be restored. Inspect Files and recovery checkpoints before retrying.";
}
