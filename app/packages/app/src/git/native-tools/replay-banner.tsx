import { useCallback } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { replayActionReason, replayPhaseLabel, type GitReplayAction } from "./replay-actions";
import type { GitReplayBinding } from "./replay-runtime";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
function ReplayButton({
  action,
  binding,
  enabled,
  primary,
}: {
  action: GitReplayAction;
  binding: GitReplayBinding;
  enabled: boolean;
  primary: boolean;
}) {
  const copy = useGitToolsCopy();
  const press = useCallback(() => binding.act(action), [binding, action]);
  const reason = binding.state
    ? replayActionReason(binding.state, action, { plans: true, runtime: binding.runtimeSupported })
    : "Inspect the replay state before choosing this action.";
  const label = {
    start: "Review Start",
    continue: "Continue",
    skip: "Skip commit…",
    "keep-empty": "Keep empty commit…",
    "edit-commit": "Commit changes…",
    abort: "Abort replay…",
    discard: "Discard saved plan…",
  }[action];
  return (
    <View>
      <Button
        variant={primary ? "default" : "outline"}
        onPress={press}
        disabled={!enabled || binding.pending || !!reason}
        testID={`git-replay-action-${action}`}
      >
        {copy(label)}
      </Button>
      {reason ? <Text style={styles.muted}>{copy(reason)}</Text> : null}
    </View>
  );
}
export function GitReplayBanner({
  binding,
  enabled,
}: {
  binding: GitReplayBinding;
  enabled: boolean;
}) {
  const copy = useGitToolsCopy();
  const current = binding.state;
  if (!current || current.phase === "none") return null;
  const primary: GitReplayAction | null = primaryForPhase(current.phase);
  const actions = [
    ...new Set([...current.allowedActions, ...current.blockedActions.map((item) => item.action)]),
  ];
  return (
    <View style={styles.warning} testID="git-tools-operation-banner">
      <Text style={styles.name}>{copy(replayPhaseLabel(current))}</Text>
      {current.currentCommit ? (
        <Text style={[styles.muted, styles.replaySheetText]} testID="git-replay-current-commit">
          {copy("Current commit: {{oid}} · {{subject}}", {
            oid: current.currentCommit.oid.slice(0, 7),
            subject: current.currentCommit.summary,
          })}
        </Text>
      ) : null}
      {current.remainingSteps !== undefined ? (
        <Text style={styles.muted}>
          {copy("{{count}} steps remain", { count: current.remainingSteps })}
        </Text>
      ) : null}
      {current.recovery ? <Text style={styles.muted}>{copy("Recovery branch")}</Text> : null}
      {current.recovery ? (
        <Text
          style={styles.mono}
          selectable
        >{`${current.recovery.name} · ${current.recovery.oid.slice(0, 7)}`}</Text>
      ) : null}
      {current.recovery ? (
        <Text style={styles.muted}>
          {copy("The recovery branch is kept when the rewrite finishes.")}
        </Text>
      ) : null}
      {!current.runtime.available ? (
        <Text style={styles.muted}>
          {copy(
            current.runtime.reasonCode ??
              "The qualified replay runtime is unavailable on this computer.",
          )}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {actions
          .filter(
            (action) => binding.runtimeSupported || action === "discard" || action === "abort",
          )
          .map((action) => (
            <ReplayButton
              key={action}
              action={action}
              binding={binding}
              enabled={enabled}
              primary={action === primary}
            />
          ))}
        <Button variant="ghost" onPress={binding.inspect} disabled={binding.pending || !enabled}>
          {copy("Inspect state")}
        </Button>
      </View>
      {current.phase === "interrupted" ||
      current.phase === "external-change" ||
      current.phase === "unknown-result" ? (
        <Text style={styles.muted}>
          {copy("Nothing resumes until you choose. Inspect the current state before continuing.")}
        </Text>
      ) : null}
    </View>
  );
}
function primaryForPhase(
  phase: NonNullable<GitReplayBinding["state"]>["phase"],
): GitReplayAction | null {
  if (phase === "planned") return "start";
  if (phase === "edit") return "edit-commit";
  if (phase === "empty") return "skip";
  if (phase === "conflicts" || phase === "awaiting-continue") return "continue";
  return null;
}
