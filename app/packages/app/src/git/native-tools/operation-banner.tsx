import { useCallback } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import type { GitToolsModel } from "./model";
import type { GitConfirmation } from "./operation-sheet";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
import { GitReplayBanner } from "./replay-banner";
import type { GitReplayBinding } from "./replay-runtime";
import { showReplayBanner } from "./replay-banner-state";

export function GitOperationBanner({
  snapshot,
  model,
  compact,
  enabled,
  confirm,
  replay,
}: {
  snapshot: GitToolsSnapshot | null;
  model: GitToolsModel;
  compact: boolean;
  enabled: boolean;
  confirm: (value: GitConfirmation) => void;
  replay?: GitReplayBinding | null;
}) {
  const copy = useGitToolsCopy();
  const conflicts = snapshot?.files.filter((file) => file.conflict).length ?? 0;
  const operation = snapshot?.inProgress;
  const operationLabel = operation
    ? copy(
        { merge: "Merge", rebase: "Rebase", "cherry-pick": "Cherry-pick", revert: "Revert" }[
          operation
        ],
      )
    : "";
  const continueOperation = useCallback(() => {
    if (operation) void model.execute({ kind: "continue", operation });
  }, [model, operation]);
  const abortOperation = useCallback(() => {
    if (!operation || !snapshot) return;
    confirm({
      operation: { kind: "abort", operation, confirm: true },
      snapshot,
      title: copy("Abort {{operation}}", { operation: operationLabel }),
      message: copy(
        "Cancel the current Git operation and restore its starting state. Uncommitted edits made during the operation may be lost.",
      ),
      ...(operation === "rebase"
        ? {
            acknowledgement: copy(
              "I understand the rebase and edits made during it will be abandoned",
            ),
          }
        : {}),
    });
  }, [operation, operationLabel, snapshot, confirm, copy]);
  if (replay && showReplayBanner(replay.state, snapshot))
    return <GitReplayBanner binding={replay} enabled={enabled} />;
  if (!operation && !conflicts) return null;
  const name = operation
    ? copy("{{operation}} in progress", { operation: operationLabel })
    : copy("Unresolved conflicts");
  return (
    <View style={styles.warning} testID="git-tools-operation-banner">
      <Text style={styles.name}>
        {copy("{{operation}} · {{count}} conflicts", { operation: name, count: conflicts })}
      </Text>
      {operation ? (
        <View style={styles.actions}>
          <Button
            size={compact ? "md" : "sm"}
            onPress={continueOperation}
            disabled={!enabled || conflicts > 0}
            testID="git-tools-conflict-continue"
          >
            {copy("Continue {{operation}}", { operation: operationLabel })}
          </Button>
          <Button
            variant="outline"
            size={compact ? "md" : "sm"}
            onPress={abortOperation}
            disabled={!enabled}
            testID="git-tools-conflict-abort"
          >
            {copy("Abort {{operation}}", { operation: operationLabel })}…
          </Button>
        </View>
      ) : null}
      {conflicts ? (
        <Text style={styles.muted}>
          {copy("Resolve files and stage every resolution before continuing.")}
        </Text>
      ) : null}
    </View>
  );
}
