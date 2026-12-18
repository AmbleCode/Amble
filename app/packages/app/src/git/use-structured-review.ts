import { useMemo } from "react";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";
import {
  buildStructuredReviewSnapshot,
  type StructuredReviewSnapshot,
} from "@/features/review/structured-review";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { WorkingDiffComparison } from "@/git/working-diff-comparison/state";

export type StructuredReviewUnavailableReason = "unavailable" | "filtered" | "partial";

export interface StructuredReview {
  /** The exact diff being reviewed, or null when it cannot be identified. */
  snapshot: StructuredReviewSnapshot | null;
  unavailableReason: StructuredReviewUnavailableReason;
}

/** What review progress and replacement suggestions are checked against. */
export function useStructuredReview(input: {
  serverId: string;
  workspaceId?: string;
  cwd: string;
  mode: WorkingDiffComparison;
  baseRef?: string;
  files: ParsedDiffFile[];
  context?: { revision: string; branch: string | null };
  ignoreWhitespace: boolean;
  /** Anything truthy here means the whole diff is not on screen. */
  incompleteBecause: readonly unknown[];
}): StructuredReview {
  const { serverId, workspaceId, cwd, mode, baseRef, files, context } = input;
  const connected = useHostRuntimeIsConnected(serverId);
  const complete = !input.incompleteBecause.some(Boolean);
  const available = connected && complete && !input.ignoreWhitespace;
  const snapshot = useMemo(
    () =>
      mode === "all"
        ? null
        : buildStructuredReviewSnapshot({
            scope: { serverId, workspaceId, cwd, mode, baseRef },
            files,
            context,
            available,
          }),
    [serverId, workspaceId, cwd, mode, baseRef, files, context, available],
  );
  let unavailableReason: StructuredReviewUnavailableReason = "unavailable";
  if (input.ignoreWhitespace) unavailableReason = "filtered";
  else if (!complete) unavailableReason = "partial";
  return useMemo(() => ({ snapshot, unavailableReason }), [snapshot, unavailableReason]);
}
