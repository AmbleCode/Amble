import { Text, View } from "react-native";
import type { GitToolsRefDetails } from "@getpaseo/protocol/git-tools";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export function GitRefFacts({ row }: { row: GitToolsRefDetails }) {
  const copy = useGitToolsCopy();
  return (
    <View>
      <Text style={styles.mono} selectable>
        {row.ref}
      </Text>
      <Text style={styles.muted}>
        {copy("Ref object: {{oid}} ({{type}})", { oid: row.oid.slice(0, 7), type: row.objectType })}
      </Text>
      {row.commitOid && row.commitOid !== row.oid ? (
        <Text style={styles.muted}>
          {copy("Commit: {{oid}}", { oid: row.commitOid.slice(0, 7) })}
        </Text>
      ) : null}
      {!row.commitOid ? (
        <Text style={styles.muted}>{copy("This reference does not identify a commit.")}</Text>
      ) : null}
      {row.symbolicTarget ? (
        <Text style={styles.muted}>
          {copy("Symbolic reference to {{ref}}", { ref: row.symbolicTarget })}
        </Text>
      ) : null}
      {row.kind === "local" ? (
        <Text style={styles.muted}>
          {row.upstream
            ? copy(
                row.upstream.status === "resolved"
                  ? "Upstream: {{ref}}"
                  : "Upstream missing: {{ref}}",
                { ref: row.upstream.ref },
              )
            : copy("No upstream configured.")}
        </Text>
      ) : null}
      {row.upstream?.status === "resolved" ? (
        <Text style={styles.muted}>
          {copy("{{ahead}} ahead, {{behind}} behind upstream", {
            ahead: row.upstream.ahead!,
            behind: row.upstream.behind!,
          })}
        </Text>
      ) : null}
      {row.comparison ? (
        <Text style={styles.muted}>
          {copy("{{ahead}} ahead, {{behind}} behind the selected base", {
            ahead: row.comparison.ahead,
            behind: row.comparison.behind,
          })}
          {row.comparison.mergeBaseOid === null ? ` · ${copy("No common ancestor")}` : ""}
        </Text>
      ) : null}
      {row.occupancy.elsewhere ? (
        <Text style={styles.muted}>{copy("This branch is checked out in another worktree.")}</Text>
      ) : null}
      <Text style={styles.muted}>{copy(protectionLabel(row.protection.status))}</Text>
    </View>
  );
}

function protectionLabel(status: GitToolsRefDetails["protection"]["status"]) {
  if (status === "protected") return "Protected by repository policy";
  if (status === "unprotected") return "Unprotected by repository policy";
  return "Branch protection is unknown.";
}
