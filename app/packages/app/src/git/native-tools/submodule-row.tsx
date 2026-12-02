import { useCallback } from "react";
import { Text, View } from "react-native";
import type { GitToolsSubmoduleDetails } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
import {
  gitSubmoduleTargetOid,
  gitSubmoduleTargetProblem,
  type GitSubmoduleTarget,
} from "./submodule-selection";
import { submoduleProblemMessage } from "./submodule-labels";

function SubmoduleTarget({
  row,
  target,
  enabled,
  review,
}: {
  row: GitToolsSubmoduleDetails;
  target: GitSubmoduleTarget;
  enabled: boolean;
  review: (id: string, target: GitSubmoduleTarget) => void;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const open = useCallback(() => review(row.moduleId, target), [review, row.moduleId, target]);
  const problem = submoduleProblemMessage(gitSubmoduleTargetProblem(row, target));
  return (
    <View style={styles.stack}>
      <Button
        size={size}
        variant="outline"
        disabled={!enabled || !!problem}
        onPress={open}
        accessibilityLabel={copy(
          target === "recorded"
            ? "Review recorded commit for {{path}}"
            : "Review index commit for {{path}}",
          { path: row.path },
        )}
        testID={`git-submodule-${target}-${row.moduleId}`}
      >
        {copy(target === "recorded" ? "Review recorded commit" : "Review index commit")}
      </Button>
      {problem ? <Text style={styles.muted}>{copy(problem)}</Text> : null}
    </View>
  );
}
function checkoutLabel(row: GitToolsSubmoduleDetails) {
  if (row.checkout === "absent") return "Not initialized";
  if (row.checkout === "unavailable") return "Checkout unavailable";
  return row.dirty ? "Uncommitted changes" : "Working tree clean";
}
export function SubmoduleRow({
  row,
  supported,
  enabled,
  review,
}: {
  row: GitToolsSubmoduleDetails;
  supported: boolean;
  enabled: boolean;
  review: (id: string, target: GitSubmoduleTarget) => void;
}) {
  const copy = useGitToolsCopy();
  const indexOid = gitSubmoduleTargetOid(row, "index");
  return (
    <View style={styles.stack} testID={`git-submodule-${row.moduleId}`}>
      <Text style={styles.name} selectable>
        {row.path}
      </Text>
      <Text style={styles.muted}>{row.name ?? copy("Submodule definition unavailable")}</Text>
      <Text style={styles.muted}>{copy(checkoutLabel(row))}</Text>
      <Text style={styles.mono} selectable>
        {copy("Current commit: {{oid}}", { oid: row.currentOid ?? copy("Commit unavailable") })}
      </Text>
      <Text style={styles.mono} selectable>
        {copy("Parent-recorded commit: {{oid}}", {
          oid: row.recordedOid ?? copy("Commit unavailable"),
        })}
      </Text>
      <Text style={styles.mono} selectable>
        {copy("Index gitlink commit: {{oid}}", { oid: indexOid ?? copy("Commit unavailable") })}
      </Text>
      {row.indexConflicted ? (
        <Text style={styles.muted}>
          {copy("The parent index has unresolved stages for this submodule.")}
        </Text>
      ) : null}
      {row.configuredBranch ? (
        <Text style={styles.muted}>
          {copy("Configured branch: {{ref}}", { ref: row.configuredBranch })}
        </Text>
      ) : null}
      {supported ? (
        <>
          <SubmoduleTarget row={row} target="recorded" enabled={enabled} review={review} />
          <SubmoduleTarget row={row} target="index" enabled={enabled} review={review} />
        </>
      ) : null}
    </View>
  );
}
