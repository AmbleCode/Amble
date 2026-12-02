import { useCallback, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsWorktreesDetails } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import type { GitToolsModel, GitToolsState } from "./model";
import { useGitToolsCopy } from "./use-copy";
import { useWorktreeActions } from "./worktree-actions";
import { WorktreeFacts } from "./worktree-row";
import { gitWorktreeLockProblem } from "./worktree-selection";
import { gitToolsStyles as styles } from "./styles";

interface RegisteredWorktreesProps {
  serverId: string;
  workspaceId: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  renderWorkspace: (
    workspaceId: string,
    details: ReactNode,
    present: boolean,
    archiveAllowed: boolean,
  ) => ReactNode;
}
const nextCursor = (page: GitToolsWorktreesDetails) => page.nextCursor;
export function GitRegisteredWorktrees({
  serverId,
  workspaceId,
  model,
  state,
  enabled,
  renderWorkspace,
}: RegisteredWorktreesProps) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const read = useCallback(
    (client: DaemonClient, cursor?: string) =>
      client.workspaceGitToolsWorktreesDetails(workspaceId, {
        limit: 100,
        ...(cursor ? { cursor } : {}),
      }),
    [workspaceId],
  );
  const runtime = useGitReadRuntime({
    serverId,
    workspaceId,
    feature: "gitToolsWorktreesDetails",
    queryKey: "registered-worktrees",
    enabled: true,
    read,
    nextCursor,
  });
  const actions = useWorktreeActions({ serverId, workspaceId, runtime, model, state, enabled });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const next = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const previous = useCallback(() => {
    void runtime.model.previous();
  }, [runtime.model]);
  const page = runtime.state.page;
  return (
    <View style={styles.root} testID="git-registered-worktrees">
      <GitReadStatus state={runtime.state} retry={refresh} />
      <Text style={[styles.muted, styles.stack]}>
        {copy("Only registered workspaces admitted by this computer are shown.")}
      </Text>
      {page?.omittedExternal ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy(
            "Other Git worktrees were omitted. Register them through the existing project workflow before using them here.",
          )}
        </Text>
      ) : null}
      {!enabled && !state.pending ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("Connect and refresh the repository before continuing.")}
        </Text>
      ) : null}
      <ScrollView style={styles.root}>
        {page?.rows.map((row) => (
          <View key={row.workspaceId}>
            {renderWorkspace(
              row.workspaceId,
              <WorktreeFacts
                row={row}
                supported={actions.supported}
                enabled={enabled && runtime.state.load === "loaded" && !runtime.state.pending}
                review={actions.open}
                problem={gitWorktreeLockProblem(row, page.rows)}
              />,
              !row.missing,
              enabled &&
                runtime.state.load === "loaded" &&
                !runtime.state.pending &&
                row.managed &&
                !row.locked &&
                row.kind === "linked" &&
                !row.missing,
            )}
          </View>
        ))}
        {page && !page.rows.length ? (
          <Text style={styles.stack}>{copy("No registered worktrees on this page.")}</Text>
        ) : null}
      </ScrollView>
      {page ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("{{count}} workspaces on this page; {{total}} admitted in this observation", {
            count: page.rows.length,
            total: page.totalCount,
          })}
        </Text>
      ) : null}
      <View style={styles.header}>
        <Button
          size={size}
          variant="ghost"
          onPress={previous}
          disabled={!runtime.state.canPrevious || runtime.state.pending}
        >
          {copy("Previous page")}
        </Button>
        <Button
          size={size}
          variant="outline"
          onPress={next}
          disabled={!runtime.state.canNext || runtime.state.pending}
        >
          {copy("Next page")}
        </Button>
        <Button
          size={size}
          variant="ghost"
          onPress={refresh}
          disabled={!runtime.connected || runtime.state.pending}
        >
          {copy("Refresh")}
        </Button>
      </View>
      {actions.overlays}
    </View>
  );
}
