import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import type { GitToolsMaintenance } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import {
  openMaintenanceModel,
  type MaintenanceModel,
  type MaintenanceView,
} from "./maintenance-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export const METADATA_LIMIT_COMMAND = "git maintenance run";
const IDLE: MaintenanceView = { phase: "idle", job: null };
const NO_SUBSCRIPTION = () => () => {};

/** True when a Git tools notice reports the metadata scan limit. */
export function isMetadataLimitNotice(notice: string | null | undefined): boolean {
  return !!notice && notice.startsWith("GIT_TOOLS_METADATA_LIMIT:");
}

function entryTotal(measure: GitToolsMaintenance["before"]): number {
  return (measure?.mutableEntries ?? 0) + (measure?.objectEntries ?? 0);
}

function idleMessage(phase: MaintenanceView["phase"]): string | null {
  if (phase === "failed")
    return "Maintenance did not finish. Nothing was deleted. Try again or run the command in a terminal.";
  if (phase === "cancelled") return "Maintenance stopped. Nothing was deleted.";
  if (phase === "unavailable") return "Optimize is not available for this repository or computer.";
  return null;
}

function Review({ job, model }: { job: GitToolsMaintenance; model: MaintenanceModel }) {
  const copy = useGitToolsCopy();
  const confirm = useCallback(() => void model.confirm(), [model]);
  const dismiss = useCallback(() => void model.cancel(), [model]);
  return (
    <View style={styles.stack} testID="git-maintenance-review">
      <Text style={styles.muted}>{copy("Optimize this repository?")}</Text>
      <Text style={styles.muted} selectable>
        {job.repositoryPath}
      </Text>
      {job.commands.map((line) => (
        <Text key={line} style={styles.muted} selectable>
          {line}
        </Text>
      ))}
      <Text style={styles.muted} testID="git-maintenance-prune-note">
        {job.prunableWorktrees === undefined
          ? copy(
              "git worktree prune removes the registration of linked worktrees whose folder is missing. No worktree files are deleted and the branches stay.",
            )
          : copy(
              "Linked worktrees with a missing folder: {{count}}. git worktree prune removes only their registration; no worktree files are deleted and the branches stay.",
              { count: job.prunableWorktrees },
            )}
      </Text>
      <Text style={styles.muted}>
        {copy(
          "Branches, tags, stashes, history and worktree files are not deleted. You can stop it at any time.",
        )}
      </Text>
      <Button size="sm" variant="default" onPress={confirm}>
        {copy("Run maintenance")}
      </Button>
      <Button size="sm" variant="outline" onPress={dismiss}>
        {copy("Not now")}
      </Button>
    </View>
  );
}

function Running({ job, model }: { job: GitToolsMaintenance; model: MaintenanceModel }) {
  const copy = useGitToolsCopy();
  const stop = useCallback(() => void model.cancel(), [model]);
  const total = job.steps.length || job.commands.length;
  const finished = job.steps.filter((step) => step.status === "ok").length;
  return (
    <View style={styles.stack} testID="git-maintenance-running">
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {copy("Optimizing… step {{current}} of {{total}}", {
          current: Math.min(finished + 1, total || 1),
          total,
        })}
      </Text>
      <Button size="sm" variant="outline" onPress={stop}>
        {copy("Stop")}
      </Button>
    </View>
  );
}

function CopyableCommand() {
  const copy = useGitToolsCopy();
  const copyCommand = useCallback(() => void copyToClipboard(METADATA_LIMIT_COMMAND), []);
  return (
    <View style={styles.stack}>
      <Text style={styles.muted}>
        {copy("Or run this in a terminal on the selected computer:")}
      </Text>
      <Text style={styles.muted} selectable testID="git-maintenance-command">
        {METADATA_LIMIT_COMMAND}
      </Text>
      <Button size="sm" variant="outline" onPress={copyCommand}>
        {copy("Copy command")}
      </Button>
    </View>
  );
}

function Start({ model, message }: { model: MaintenanceModel | null; message: string | null }) {
  const copy = useGitToolsCopy();
  const start = useCallback(() => void model?.start(), [model]);
  return (
    <View style={styles.stack} testID="git-maintenance-recovery">
      {message ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite">
          {copy(message)}
        </Text>
      ) : null}
      {model ? (
        <Button size="sm" variant="default" onPress={start}>
          {copy("Optimize repository")}
        </Button>
      ) : null}
      <CopyableCommand />
    </View>
  );
}

/**
 * Recovery for `GIT_TOOLS_METADATA_LIMIT`: an explicit, host-run "Optimize repository"
 * action when the host supports it, plus the copyable terminal command. Showing this
 * runs nothing; the host runs only the commands the person confirms.
 */
export function GitMetadataRecovery({
  scope,
  retry,
}: {
  scope?: { serverId: string; workspaceId: string };
  retry: () => void;
}) {
  const copy = useGitToolsCopy();
  const retryRef = useRef(retry);
  retryRef.current = retry;
  const serverId = scope?.serverId ?? "";
  const workspaceId = scope?.workspaceId ?? "";
  const client = useHostRuntimeClient(serverId);
  const supported = useSessionStore(
    (store) =>
      !!scope && store.sessions[serverId]?.serverInfo?.features?.gitToolsMaintenance === true,
  );
  const model = useMemo<MaintenanceModel | null>(() => {
    if (!client || !supported) return null;
    return openMaintenanceModel({
      call: (request) => client.workspaceGitToolsMaintenance(workspaceId, request),
      onComplete: () => retryRef.current(),
    });
  }, [client, supported, workspaceId]);
  useEffect(() => () => model?.dispose(), [model]);
  const view = useSyncExternalStore(
    model ? model.subscribe : NO_SUBSCRIPTION,
    () => model?.getState() ?? IDLE,
    () => IDLE,
  );
  const { job, phase } = view;
  if (model && job && phase === "review") return <Review job={job} model={model} />;
  if (model && job && phase === "running") return <Running job={job} model={model} />;
  if (phase === "planning")
    return (
      <Text style={[styles.muted, styles.stack]} accessibilityLiveRegion="polite">
        {copy("Checking the repository…")}
      </Text>
    );
  if (job && phase === "done")
    return (
      <View style={styles.stack}>
        <Text style={styles.muted} accessibilityLiveRegion="polite">
          {copy("Optimized. Entries {{before}} → {{after}}. Reloading…", {
            before: entryTotal(job.before),
            after: entryTotal(job.after),
          })}
        </Text>
        {job.steps.some((step) => step.status === "skipped") ? (
          <Text style={styles.muted}>
            {copy("A step that did not apply to this repository was skipped.")}
          </Text>
        ) : null}
      </View>
    );
  return <Start model={model} message={idleMessage(phase)} />;
}
