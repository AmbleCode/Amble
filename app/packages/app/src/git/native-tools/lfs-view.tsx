import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsLfsDetails } from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useSessionStore } from "@/stores/session-store";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { GitLfsFacts } from "./lfs-facts";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

interface Scope {
  serverId: string;
  workspaceId: string;
}
function GitLfsReadSheet({
  scope,
  path,
  visible,
  onClose,
}: {
  scope: Scope;
  path: string;
  visible: boolean;
  onClose: () => void;
}) {
  const copy = useGitToolsCopy();
  const { serverId, workspaceId } = scope;
  const read = useCallback(
    (client: DaemonClient) => client.workspaceGitToolsLfsDetails(workspaceId, { paths: [path] }),
    [workspaceId, path],
  );
  const runtime = useGitReadRuntime<GitToolsLfsDetails>({
    serverId,
    workspaceId,
    feature: "gitToolsLfsDetails",
    queryKey: path,
    enabled: visible,
    read,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const header = useMemo(
    () => ({
      title: copy("LFS file details"),
      subtitle: <Text style={styles.muted}>{path}</Text>,
    }),
    [copy, path],
  );
  return (
    <AdaptiveModalSheet visible={visible} onClose={onClose} header={header} testID="git-lfs-sheet">
      <View style={styles.stack}>
        <Text style={styles.muted}>
          {copy("Network not contacted. LFS tool availability has not been checked.")}
        </Text>
        <GitReadStatus state={runtime.state} retry={refresh} />
        {runtime.state.page?.rows.map((row) => (
          <GitLfsFacts key={row.path} row={row} />
        ))}
        <Button
          variant="outline"
          size="md"
          onPress={refresh}
          disabled={
            !runtime.connected ||
            !runtime.authorized ||
            !runtime.supported ||
            runtime.state.load === "loading"
          }
          testID="git-lfs-refresh"
        >
          {copy("Refresh")}
        </Button>
        <Button variant="ghost" size="md" onPress={onClose}>
          {copy("Close")}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}

export function useGitLfsInspection({
  scope,
  enabled,
  active,
}: {
  scope?: Scope;
  enabled: boolean;
  active: boolean;
}) {
  const parentActive = useRetainedPanelActive();
  const supported = useSessionStore(
    (store) =>
      !!scope &&
      store.sessions[scope.serverId]?.serverInfo?.features?.gitTools === true &&
      store.sessions[scope.serverId]?.serverInfo?.features?.gitToolsLfsDetails === true,
  );
  const scopeKey = scope ? JSON.stringify([scope.serverId, scope.workspaceId]) : null;
  const [selection, setSelection] = useState<{ scopeKey: string; path: string } | null>(null);
  const open = useCallback(
    (path: string) => {
      if (scopeKey && supported && enabled && active && parentActive)
        setSelection({ scopeKey, path });
    },
    [scopeKey, supported, enabled, active, parentActive],
  );
  const close = useCallback(() => setSelection(null), []);
  return {
    action: scope && supported && enabled ? open : undefined,
    overlay:
      scope && selection?.scopeKey === scopeKey && supported ? (
        <GitLfsReadSheet
          scope={scope}
          path={selection.path}
          visible={active && parentActive}
          onClose={close}
        />
      ) : null,
  };
}
