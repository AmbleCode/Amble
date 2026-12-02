import { useCallback } from "react";
import { Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsSubmodulesDetails } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import type { GitToolsModel, GitToolsState } from "./model";
import { useGitToolsCopy } from "./use-copy";
import { useSubmoduleActions } from "./submodule-actions";
import { SubmoduleRow } from "./submodule-row";
import { gitToolsStyles as styles } from "./styles";

const nextCursor = (page: GitToolsSubmodulesDetails) => page.nextCursor;
export function GitSubmodules({
  serverId,
  workspaceId,
  model,
  state,
  enabled,
}: {
  serverId: string;
  workspaceId: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const read = useCallback(
    (client: DaemonClient, cursor?: string) =>
      client.workspaceGitToolsSubmodulesDetails(workspaceId, {
        limit: 25,
        ...(cursor ? { cursor } : {}),
      }),
    [workspaceId],
  );
  const runtime = useGitReadRuntime({
    serverId,
    workspaceId,
    feature: "gitToolsSubmodulesDetails",
    queryKey: "parent-recorded-submodules",
    enabled: true,
    read,
    nextCursor,
  });
  const actions = useSubmoduleActions({ serverId, workspaceId, runtime, model, state, enabled });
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
    <View testID="git-submodules-view">
      <GitReadStatus state={runtime.state} retry={refresh} />
      <Text style={[styles.muted, styles.stack]}>
        {copy(
          "Submodules recorded by this parent repository. Local checkout uses objects already available on this computer.",
        )}
      </Text>
      {!enabled && !state.pending ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("Connect and refresh the repository before continuing.")}
        </Text>
      ) : null}
      {page?.rows.map((row) => (
        <SubmoduleRow
          key={row.moduleId}
          row={row}
          supported={actions.supported}
          enabled={enabled && runtime.state.load === "loaded" && !runtime.state.pending}
          review={actions.open}
        />
      ))}
      {page && !page.rows.length ? (
        <Text style={styles.stack}>{copy("No parent-recorded submodules on this page.")}</Text>
      ) : null}
      {page ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("{{count}} submodules on this page; {{total}} recorded in this observation", {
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
