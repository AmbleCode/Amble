import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { RetainedPanel } from "@/components/retained-panel";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { GitStashes } from "./management";
import { GitStashDetails } from "./stash-details";
import { GitStashRecovery } from "./stash-recovery";
import { emptyGitStashSelection, selectGitStash, type GitStashSelection } from "./stash-selection";
import type { GitConfirmation } from "./operation-sheet";
import { gitToolsStyles as styles } from "./styles";
export function GitStashWorkspace({
  scope,
  snapshot,
  enabled,
  open,
  execute,
  confirm,
  selection = emptyGitStashSelection,
  recoveryOpen = false,
  onChange,
  onRecovery,
}: {
  scope?: { serverId: string; workspaceId: string };
  snapshot: GitToolsSnapshot;
  enabled: boolean;
  open: Parameters<typeof GitStashes>[0]["open"];
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  confirm: (confirmation: GitConfirmation) => void;
  selection?: GitStashSelection;
  recoveryOpen?: boolean;
  onChange: (selection: GitStashSelection) => void;
  onRecovery: (open: boolean) => void;
}) {
  const detailsSupported = useSessionStore(
    (store) =>
      !!scope &&
      store.sessions[scope.serverId]?.serverInfo?.features?.gitToolsStashDetails === true,
  );
  const candidatesSupported = useSessionStore(
    (store) =>
      !!scope &&
      store.sessions[scope.serverId]?.serverInfo?.features?.gitToolsStashRecoveryCandidates ===
        true,
  );
  const review = useCallback(
    (oid: string) => onChange(selectGitStash(selection, oid)),
    [selection, onChange],
  );
  const closeReview = useCallback(
    () => onChange({ ...selection, reviewOpen: false }),
    [selection, onChange],
  );
  const recover = useCallback(() => onRecovery(true), [onRecovery]);
  const closeRecovery = useCallback(() => onRecovery(false), [onRecovery]);
  const reviewed = useMemo(
    () => (selection.oid ? { ...selection, oid: selection.oid } : null),
    [selection],
  );
  return (
    <View style={styles.root}>
      <RetainedPanel active={!selection.reviewOpen && !recoveryOpen}>
        <GitStashes
          snapshot={snapshot}
          enabled={enabled}
          open={open}
          execute={execute}
          confirm={confirm}
          details={detailsSupported ? review : undefined}
          recover={candidatesSupported ? recover : undefined}
        />
      </RetainedPanel>
      {scope && recoveryOpen ? (
        <RetainedPanel active={!selection.reviewOpen}>
          <GitStashRecovery
            serverId={scope.serverId}
            workspaceId={scope.workspaceId}
            snapshot={snapshot}
            enabled={enabled}
            confirm={confirm}
            review={detailsSupported ? review : undefined}
            onBack={closeRecovery}
          />
        </RetainedPanel>
      ) : null}
      {scope && selection.reviewOpen && reviewed ? (
        <RetainedPanel active>
          <GitStashDetails
            serverId={scope.serverId}
            workspaceId={scope.workspaceId}
            selection={reviewed}
            onChange={onChange}
            onBack={closeReview}
          />
        </RetainedPanel>
      ) : null}
    </View>
  );
}
