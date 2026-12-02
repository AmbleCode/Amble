import { useCallback } from "react";
import { Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  GitToolsRepositorySettingRow,
  GitToolsRepositorySettings,
} from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { GitToolsModel, GitToolsState } from "./model";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { useRepositorySettingsActions } from "./settings-actions";
import { repositorySettingLabels, repositorySettingProblemLabel } from "./settings-labels";
import {
  repositorySettingProblem,
  selectRepositorySetting,
  type RepositorySettingKey,
} from "./settings-selection";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

function settingFactLabel(fact: GitToolsRepositorySettingRow["local"]) {
  if (fact.status === "value") return fact.value;
  if (fact.status === "unset") return "Not set in this file";
  return fact.reason === "duplicate"
    ? "Unavailable: multiple values"
    : "Unavailable: invalid value";
}
function RepositorySettingRow({
  row,
  writeSupported,
  problem,
  edit,
}: {
  row: GitToolsRepositorySettingRow;
  writeSupported: boolean;
  problem: string | null;
  edit: (key: RepositorySettingKey) => void;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const open = useCallback(() => edit(row.key), [edit, row.key]);
  return (
    <View style={styles.stack} testID={`git-setting-${row.key}`}>
      <Text style={styles.name}>{copy(repositorySettingLabels[row.key])}</Text>
      <Text style={styles.mono}>{row.key}</Text>
      <Text style={styles.muted}>{copy("Repository-local value")}</Text>
      <Text selectable style={styles.text}>
        {row.local.status === "value" ? row.local.value : copy(settingFactLabel(row.local))}
      </Text>
      {row.worktree ? (
        <>
          <Text style={styles.muted}>{copy("Worktree value")}</Text>
          <Text selectable style={styles.text}>
            {row.worktree.status === "value"
              ? row.worktree.value
              : copy(settingFactLabel(row.worktree))}
          </Text>
        </>
      ) : null}
      {writeSupported ? (
        <>
          {problem ? <Text style={styles.muted}>{copy(problem)}</Text> : null}
          <Button
            variant="outline"
            size={size}
            onPress={open}
            disabled={!!problem}
            testID={`git-settings-edit-${row.key}`}
          >
            {copy("Edit repository-local value")}
          </Button>
        </>
      ) : null}
    </View>
  );
}
function worktreeSettingsLabel(status: GitToolsRepositorySettings["worktreeStatus"]) {
  if (status === "disabled") return "Worktree configuration is disabled.";
  if (status === "unavailable")
    return "Worktree settings could not be observed safely. Editing is unavailable.";
  return "Worktree values can override repository-local values. They are not edited here.";
}
function SettingsScopeFacts({ page }: { page: GitToolsRepositorySettings }) {
  const copy = useGitToolsCopy();
  return (
    <View style={styles.stack}>
      <Text style={styles.muted}>
        {copy(
          "These are values in the repository and applicable worktree configuration files, not effective global settings.",
        )}
      </Text>
      <Text style={styles.muted}>{copy(worktreeSettingsLabel(page.worktreeStatus))}</Text>
      {page.localIncludes || page.worktreeIncludes ? (
        <Text style={styles.muted}>
          {copy("Included configuration files were detected but their values were not read.")}
        </Text>
      ) : null}
    </View>
  );
}

export function GitRepositorySettings({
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
  const read = useCallback(
    (client: DaemonClient) => client.workspaceGitToolsRepositorySettings(workspaceId),
    [workspaceId],
  );
  const runtime = useGitReadRuntime({
    serverId,
    workspaceId,
    feature: "gitToolsRepositorySettings",
    queryKey: "repository-local-settings",
    enabled: true,
    read,
  });
  const actions = useRepositorySettingsActions({
    serverId,
    workspaceId,
    runtime,
    model,
    state,
    enabled,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const page = runtime.state.page;
  const sourceKey = JSON.stringify([serverId, workspaceId]);
  function problem(row: GitToolsRepositorySettingRow) {
    if (!page) return repositorySettingProblemLabel("stale");
    const selected = selectRepositorySetting(sourceKey, workspaceId, page, row.key);
    if (!selected) return repositorySettingProblemLabel("stale");
    const invalid = repositorySettingProblem(sourceKey, page, selected);
    if (invalid) return repositorySettingProblemLabel(invalid);
    if (state.pending) return "A repository operation is in progress.";
    if (actions.attemptedPage === page)
      return "Inspect fresh repository settings before another change.";
    if (!enabled || runtime.state.pending || runtime.state.load !== "loaded")
      return "Connect and refresh the repository before continuing.";
    return null;
  }
  return (
    <View testID="git-repository-settings">
      <GitReadStatus state={runtime.state} retry={refresh} />
      {page ? (
        <>
          <SettingsScopeFacts page={page} />
          {page.rows.map((row) => (
            <RepositorySettingRow
              key={row.key}
              row={row}
              writeSupported={actions.supported}
              problem={problem(row)}
              edit={actions.open}
            />
          ))}
        </>
      ) : null}
      <View style={styles.stack}>
        <Button
          variant="outline"
          size="sm"
          onPress={refresh}
          disabled={
            !runtime.connected || !runtime.authorized || runtime.state.pending || state.pending
          }
          testID="git-settings-refresh"
        >
          {copy("Refresh")}
        </Button>
      </View>
      {actions.overlays}
    </View>
  );
}
