import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsCompareDiff } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useGitRepositoryReads, GIT_READ_WINDOW } from "./use-repository-reads";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { GitImmutableDiff } from "./immutable-diff";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
function ComparedFile({
  serverId,
  workspaceId,
  base,
  head,
  path,
}: {
  serverId: string;
  workspaceId: string;
  base: string;
  head: string;
  path: string;
}) {
  const read = useCallback(
    (client: DaemonClient) =>
      client.workspaceGitToolsCompareDiff(workspaceId, { base, head, path }),
    [workspaceId, base, head, path],
  );
  const runtime = useGitReadRuntime<GitToolsCompareDiff>({
    serverId,
    workspaceId,
    feature: "gitToolsCompare",
    queryKey: JSON.stringify([base, head, path]),
    enabled: true,
    read,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  return (
    <View style={styles.root}>
      <GitReadStatus state={runtime.state} retry={refresh} />
      {runtime.state.page ? <GitImmutableDiff file={runtime.state.page.file} /> : null}
    </View>
  );
}
function CompareFileRow({
  path,
  originalPath,
  status,
  select,
}: {
  path: string;
  originalPath?: string;
  status: string;
  select: (path: string) => void;
}) {
  const copy = useGitToolsCopy();
  const press = useCallback(() => select(path), [select, path]);
  return (
    <View style={styles.row}>
      <Button
        variant="ghost"
        size="sm"
        onPress={press}
        style={styles.readPath}
        testID={`git-compare-file-${path}`}
      >
        {originalPath ? `${originalPath} → ${path}` : path}
      </Button>
      <Text style={styles.muted}>
        {copy(
          { A: "Added", M: "Modified", D: "Deleted", T: "Type changed", R: "Renamed" }[status] ??
            "Changed",
        )}
      </Text>
    </View>
  );
}
/** The query keeps the full ref; people read the branch name. */
const branchName = (ref: string) => ref.replace(/^refs\/(heads|remotes|tags)\//u, "");

export function GitComparison({
  serverId,
  workspaceId,
  base,
  head,
  onBack,
}: {
  serverId: string;
  workspaceId: string;
  base: string;
  head: string;
  onBack: () => void;
}) {
  const copy = useGitToolsCopy();
  const sourceKey = JSON.stringify([serverId, workspaceId, base, head]);
  const [selection, setSelection] = useState<{ sourceKey: string; path: string | null }>(() => ({
    sourceKey,
    path: null,
  }));
  const path = selection.sourceKey === sourceKey ? selection.path : null;
  const select = useCallback(
    (nextPath: string) => setSelection({ sourceKey, path: nextPath }),
    [sourceKey],
  );
  const query = useMemo(() => ({ kind: "compare" as const, base, head, limit: 50 }), [base, head]);
  const runtime = useGitRepositoryReads({
    serverId,
    workspaceId,
    kind: "compare",
    query,
    revision: 0,
  });
  const page = runtime.state.page?.kind === "compare" ? runtime.state.page.data : null;
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const more = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const continueWindow = useCallback(() => {
    void runtime.model.continueFromNext();
  }, [runtime.model]);
  const ready =
    runtime.connected &&
    runtime.authorized &&
    runtime.state.load === "loaded" &&
    !runtime.state.pending;
  return (
    <View style={styles.root} testID="git-comparison">
      <View style={styles.stack}>
        <Button variant="ghost" size="sm" style={styles.readBack} onPress={onBack}>
          {copy("‹ Branches")}
        </Button>
        <Text style={styles.name}>{`${branchName(base)}…${branchName(head)}`}</Text>
        {page ? (
          <Text style={styles.muted}>
            {copy("Changes on {{head}} since the merge base {{base}}", {
              head: branchName(head),
              base: page.mergeBaseOid.slice(0, 7),
            })}
          </Text>
        ) : null}
      </View>
      <GitReadStatus state={runtime.state} retry={refresh} />
      {page ? (
        <ScrollView
          style={path ? styles.readList : styles.root}
          keyboardShouldPersistTaps="handled"
        >
          {page.files.map((file) => (
            <CompareFileRow key={file.path} {...file} select={select} />
          ))}
          <View style={styles.stack}>
            <Text style={styles.muted}>
              {copy("Showing {{count}} changed files", { count: page.files.length })}
            </Text>
            {!page.files.length ? (
              <Text style={styles.muted}>
                {copy("No changes were returned for this comparison.")}
              </Text>
            ) : null}
            {runtime.state.canNext ? (
              <Button
                variant="outline"
                size="sm"
                onPress={page.files.length >= GIT_READ_WINDOW ? continueWindow : more}
                disabled={!ready}
              >
                {copy(
                  page.files.length >= GIT_READ_WINDOW ? "Continue to older results" : "Load more",
                )}
              </Button>
            ) : (
              <Text style={styles.muted}>{copy("No more results returned.")}</Text>
            )}
            {page.files.length >= GIT_READ_WINDOW && runtime.state.canNext ? (
              <Text style={styles.muted}>
                {copy(
                  "This retained window is full. Continue explicitly to the next results; your selected work stays selected.",
                )}
              </Text>
            ) : null}
          </View>
        </ScrollView>
      ) : null}
      {page && path ? (
        <View style={styles.root}>
          {path ? (
            <>
              <Text style={[styles.muted, styles.stack]}>
                {copy("Per-path comparison; a combined rename patch is not shown.")}
              </Text>
              <ComparedFile
                key={path}
                serverId={serverId}
                workspaceId={workspaceId}
                base={page.baseOid}
                head={page.headOid}
                path={path}
              />
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
