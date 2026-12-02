import { useCallback } from "react";
import { Text, View } from "react-native";
import type { GitToolsWorktreeDetails } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
function dirtyLabel(dirty: boolean | null) {
  if (dirty === null) return "Working status unavailable";
  return dirty ? "Uncommitted changes" : "Working tree clean";
}
export function WorktreeFacts({
  row,
  supported,
  enabled,
  review,
  problem,
}: {
  row: GitToolsWorktreeDetails;
  supported: boolean;
  enabled: boolean;
  review: (id: string) => void;
  problem: string | null;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const open = useCallback(() => review(row.worktreeId), [review, row.worktreeId]);
  const headLabel = row.head ? "Detached HEAD" : "Commit unavailable";
  return (
    <View style={styles.stack} testID={`git-worktree-facts-${row.workspaceId}`}>
      <Text style={styles.mono} selectable>
        {row.branch ?? copy(headLabel)}
        {row.head ? ` · ${row.head.slice(0, 7)}` : ""}
      </Text>
      <Text style={styles.muted}>
        {copy(row.kind === "main" ? "Main checkout" : "Linked worktree")} ·{" "}
        {copy(row.locked ? "Locked" : "Unlocked")} · {copy(dirtyLabel(row.dirty))}
      </Text>
      {row.missing ? (
        <Text style={styles.muted}>{copy("This registered worktree is missing from disk.")}</Text>
      ) : null}
      {row.prunable ? (
        <Text style={styles.muted}>
          {copy("Git reports this worktree as prunable. Inspect it through workspace management.")}
        </Text>
      ) : null}
      {supported ? (
        <>
          {problem ? <Text style={styles.muted}>{copy(problem)}</Text> : null}
          <Button
            variant="outline"
            size={size}
            disabled={!enabled || !!problem}
            onPress={open}
            testID={`git-worktree-lock-${row.workspaceId}`}
          >
            {copy(row.locked ? "Unlock worktree…" : "Lock worktree…")}
          </Button>
        </>
      ) : null}
    </View>
  );
}
