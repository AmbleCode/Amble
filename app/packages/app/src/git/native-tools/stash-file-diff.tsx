import { useCallback } from "react";
import { Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsStashFileDiff } from "@getpaseo/protocol/git-tools";
import { GitImmutableDiff } from "./immutable-diff";
import { GitReadStatus } from "./read-status";
import { useGitReadRuntime } from "./use-read-runtime";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export function GitStashFileDiff({
  serverId,
  workspaceId,
  oid,
  side,
  path,
}: {
  serverId: string;
  workspaceId: string;
  oid: string;
  side: "index" | "working" | "untracked";
  path: string;
}) {
  const copy = useGitToolsCopy();
  const read = useCallback(
    (client: DaemonClient) =>
      client.workspaceGitToolsStashFileDiff(workspaceId, { oid, side, path }),
    [workspaceId, oid, side, path],
  );
  const runtime = useGitReadRuntime<GitToolsStashFileDiff>({
    serverId,
    workspaceId,
    feature: "gitToolsStashDetails",
    queryKey: JSON.stringify([oid, side, path]),
    enabled: true,
    read,
  });
  const retry = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const page = runtime.state.page;
  return (
    <View style={styles.root} testID="git-stash-diff">
      <GitReadStatus state={runtime.state} retry={retry} />
      {page ? (
        <>
          <Text style={[styles.muted, styles.stack]}>
            {page.basis.fromOid
              ? `${page.basis.fromOid.slice(0, 7)} → ${page.basis.toOid?.slice(0, 7)}`
              : copy("Compared with an empty tree")}
          </Text>
          {page.binary === true ? (
            <Text style={[styles.muted, styles.stack]}>{copy("Binary")}</Text>
          ) : null}
          <GitImmutableDiff file={page.file} />
        </>
      ) : null}
    </View>
  );
}
