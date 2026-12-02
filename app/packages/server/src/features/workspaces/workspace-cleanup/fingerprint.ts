import { createHash } from "node:crypto";
import { WORKSPACE_CLEANUP_CLASSIFIER_VERSION } from "@getpaseo/protocol/workspace-cleanup";
import type { CleanupGitEvidence } from "./types.js";

export interface WorkspaceCleanupFingerprintInput {
  workspaceId: string;
  projectId: string;
  branch: string | null;
  kind: "directory" | "local_checkout" | "worktree";
  pinned: boolean;
  git: CleanupGitEvidence;
  diskRemovable: boolean;
}

/**
 * Immutable review basis: identity, checkout identity, HEAD, Git/review state
 * and pin. Live activity counts and agent timestamps are deliberately absent:
 * the canonical archive changes those itself after the record is committed.
 * They are still re-read as blockers immediately before each pre-commit effect.
 */
function mergeBasisLabel(value: boolean | null): string {
  if (value === null) return "?";
  return value ? "merged" : "unmerged";
}
/**
 * Immutable review basis: identity, checkout identity, HEAD, Git/review state
 * and pin. Live activity counts and agent timestamps are deliberately absent:
 * the canonical archive changes those itself after the record is committed.
 * They are still re-read as blockers immediately before each pre-commit effect.
 */ export function workspaceCleanupFingerprint(input: WorkspaceCleanupFingerprintInput): string {
  const payload = [
    String(WORKSPACE_CLEANUP_CLASSIFIER_VERSION),
    input.workspaceId,
    input.projectId,
    input.kind,
    input.branch ?? "",
    input.pinned ? "pinned" : "unpinned",
    input.git.state,
    input.git.review,
    input.git.ahead === null ? "?" : String(input.git.ahead),
    input.git.behind === null ? "?" : String(input.git.behind),
    input.git.headOid ?? "?",
    input.git.checkoutIdentity ?? "?",
    mergeBasisLabel(input.git.mergedIntoBase),
    input.diskRemovable ? "disk" : "record",
  ].join("\u0000");
  return `wc1_${createHash("sha256").update(payload).digest("hex").slice(0, 48)}`;
}
