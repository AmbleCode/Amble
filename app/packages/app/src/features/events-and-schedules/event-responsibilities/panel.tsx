import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";

export interface EventResponsibilityPanelProps {
  scopeKey: string;
  projectLabel: string;
  scriptLabel: string;
  enabled: boolean;
  availability: "listening" | "disabled" | "unavailable" | "offline" | "capacity";
  proposals: readonly {
    id: string;
    exitCode: number;
    state: "review" | "handed_off";
    uncertain?: boolean;
    workflowClaimed?: boolean;
  }[];
  onEnabled(enabled: boolean): Promise<void>;
  /** Parent supplies startResponsibilityRepair using current draft config and retained intake. */
  onStart(id: string): Promise<void>;
  reviewDraft?: boolean;
  workflowEnabled?: boolean;
  onCopy?(id: string): Promise<void>;
}

export function EventResponsibilityPanel(props: EventResponsibilityPanelProps) {
  return <ResponsibilityPanelState key={props.scopeKey} {...props} />;
}

function ResponsibilityPanelState(props: EventResponsibilityPanelProps) {
  const { onEnabled, enabled, onStart, onCopy } = props;
  // Parent keys this control by host/project/workspace/script; pending work is never shared.
  const current = useRef(props.scopeKey);
  current.current = props.scopeKey;
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unavailable = props.availability === "unavailable" || props.availability === "offline";
  const perform = useCallback(
    async (action: () => Promise<void>) => {
      if (busy.current) return;
      const scope = props.scopeKey;
      busy.current = true;
      setPending(true);
      setError(null);
      try {
        await action();
      } catch {
        if (current.current === scope)
          setError(
            "The result is unknown. Check the conversation list before trying a repair manually.",
          );
      } finally {
        busy.current = false;
        if (current.current === scope) setPending(false);
      }
    },
    [props.scopeKey],
  );
  const enable = useCallback(
    () => void perform(() => onEnabled(!enabled)),
    [perform, onEnabled, enabled],
  );
  const start = useCallback((id: string) => void perform(() => onStart(id)), [perform, onStart]);
  const copy = useCallback(
    (id: string) => {
      if (onCopy) void perform(() => onCopy(id));
    },
    [perform, onCopy],
  );
  let sourceStatus = "Source unavailable. Missed runs are unknown.";
  if (!unavailable)
    sourceStatus = props.enabled
      ? "Listening while this device is connected."
      : "Disabled. Existing proposals are retained.";
  if (props.availability === "capacity")
    sourceStatus =
      "Capture limit reached. Existing proposals remain available; no more failures are captured.";
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Script failure responsibility</Text>
      <Text style={styles.context}>
        {props.projectLabel} · {props.scriptLabel}
      </Text>
      <Text style={styles.context}>
        {props.workflowEnabled
          ? "The reviewed workflow can run for new observed failures. Manual repair drafts remain available for unclaimed proposals."
          : "Opt in to review a repair proposal when this script fails. Nothing runs until you start the task in its conversation."}
      </Text>
      <Text style={styles.context}>{sourceStatus}</Text>
      <Button
        variant="outline"
        disabled={pending || (!props.enabled && unavailable)}
        onPress={enable}
      >
        {props.enabled ? "Disable responsibility" : "Enable responsibility"}
      </Button>
      {props.proposals.length === 0 && (
        <Text style={styles.context}>No observed failures to review.</Text>
      )}
      {props.proposals.map((proposal, index) => (
        <ProposalRow
          key={proposal.id}
          proposal={proposal}
          primary={index === 0}
          disabled={pending || !props.enabled || unavailable}
          onStart={start}
          reviewDraft={props.reviewDraft}
          onCopy={onCopy ? copy : undefined}
          copyDisabled={pending || unavailable}
        />
      ))}
      {error && (
        <Text accessibilityRole="alert" style={styles.context}>
          {error}
        </Text>
      )}
      <Text style={styles.context}>
        Monitoring stops when this device disconnects. Restart retains proposals; runs missed while
        offline are not replayed. Open this control after reconnecting to resume monitoring.
      </Text>
    </View>
  );
}

function ProposalRow({
  proposal,
  primary,
  disabled,
  onStart,
  reviewDraft,
  onCopy,
  copyDisabled,
}: {
  proposal: EventResponsibilityPanelProps["proposals"][number];
  primary: boolean;
  disabled: boolean;
  onStart(id: string): void;
  reviewDraft?: boolean;
  onCopy?(id: string): void;
  copyDisabled: boolean;
}) {
  const start = useCallback(() => onStart(proposal.id), [onStart, proposal.id]);
  const copy = useCallback(() => onCopy?.(proposal.id), [onCopy, proposal.id]);
  let description = "Review required. Uses your current agent and model choices.";
  if (proposal.state === "handed_off" || proposal.uncertain)
    description =
      "The handoff outcome is unknown. Check conversations and drafts before starting a manual repair. This is not a running task.";
  if (proposal.workflowClaimed)
    description =
      "A reviewed workflow claimed this failure. Check its linked result before starting a manual repair. Recovery context remains available.";
  return (
    <View style={styles.row}>
      <Text style={styles.title}>Repair proposal · exit code {proposal.exitCode}</Text>
      <Text style={styles.context}>{description}</Text>
      {proposal.state === "review" && !proposal.uncertain && (
        <Button variant={primary ? "default" : "outline"} disabled={disabled} onPress={start}>
          {reviewDraft ? "Prepare repair draft" : "Start repair"}
        </Button>
      )}
      {(proposal.state === "handed_off" || proposal.uncertain) && onCopy && (
        <Button variant="outline" disabled={copyDisabled} onPress={copy}>
          Copy repair context
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
  },
  row: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  context: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
