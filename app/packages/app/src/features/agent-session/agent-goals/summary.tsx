import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Pencil from "lucide-react-native/icons/pencil";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { StyleSheet } from "react-native-unistyles";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { GoalAction, GoalObservation } from "./observation";
import { goalRecoveryReason } from "./observation";
import type { GoalActionState } from "./actions";
import { buildGoalPresentation, type GoalConnection } from "./presentation";
import { GoalControls } from "./controls";

export interface AgentGoalSummaryProps {
  observation: GoalObservation;
  connection: GoalConnection;
  commandSupported: boolean;
  canAct: boolean;
  actionState: GoalActionState;
  onAction: (action: GoalAction) => void;
  /** Saves a new objective in place without starting a turn; absent when it cannot be edited. */
  onEdit?: (objective: string) => Promise<boolean>;
}

export function AgentGoalSummary({
  observation,
  connection,
  commandSupported,
  canAct,
  actionState,
  onAction,
  onEdit,
}: AgentGoalSummaryProps) {
  const [expanded, setExpanded] = useState(false);
  const compact = useIsCompactFormFactor();
  const { height } = useWindowDimensions();
  const goal = observation.goal;
  const recovery = goalRecoveryReason(observation);
  const presentation = useMemo(
    () => buildGoalPresentation(observation, connection),
    [observation, connection],
  );
  const toggleDetails = useCallback(() => setExpanded((value) => !value), []);
  if (!goal) return null;
  return (
    <View style={styles.root} testID="agent-goal-summary">
      <View style={styles.heading}>
        <View style={styles.identity}>
          <Text style={styles.title}>Goal</Text>
          <StatusBadge label={presentation.badgeLabel} variant={presentation.variant} size="xs" />
        </View>
        <GoalControls
          actions={presentation.actions}
          compact={compact}
          canAct={canAct}
          actionState={actionState}
          expanded={expanded}
          onToggleDetails={toggleDetails}
          onAction={onAction}
        />
      </View>
      {goal && expanded && onEdit && canAct ? (
        <GoalObjectiveEditor
          objective={goal.objective}
          saving={actionState.pending === "edit"}
          disabled={actionState.pending !== null}
          onSave={onEdit}
        />
      ) : null}
      {goal && !expanded ? (
        <Text style={styles.objective} numberOfLines={2}>
          {goal.objective}
        </Text>
      ) : null}
      {expanded ? (
        <GoalDetails
          observation={observation}
          presentation={presentation}
          viewportHeight={height}
        />
      ) : null}
      {expanded && presentation.current && goal && !commandSupported ? (
        <Text style={styles.meta}>Goal controls are unavailable on this host</Text>
      ) : null}
      {actionState.pending ? (
        <Text style={styles.meta} accessibilityLiveRegion="polite">
          Waiting for the computer to confirm the goal change...
        </Text>
      ) : null}
      {actionState.error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {actionState.error}
        </Text>
      ) : null}
      {recovery ? (
        <Text style={styles.error} accessibilityRole="alert">
          {recovery}
        </Text>
      ) : null}
    </View>
  );
}

function GoalObjectiveEditor({
  objective,
  saving,
  disabled,
  onSave,
}: {
  objective: string;
  saving: boolean;
  disabled: boolean;
  onSave: (objective: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const start = useCallback(() => setDraft(objective), [objective]);
  const cancel = useCallback(() => setDraft(null), []);
  const save = useCallback(() => {
    if (draft === null) return;
    void onSave(draft).then((saved) => (saved ? setDraft(null) : undefined));
  }, [draft, onSave]);
  if (draft === null) {
    return (
      <View style={styles.editRow}>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={Pencil}
          accessibilityLabel="Edit goal"
          disabled={disabled}
          onPress={start}
        >
          Edit goal
        </Button>
      </View>
    );
  }
  return (
    <View style={styles.editor} testID="agent-goal-editor">
      <FormTextInput
        initialValue={draft}
        onChangeText={setDraft}
        multiline
        editable={!saving}
        accessibilityLabel="Goal text"
      />
      <Text style={styles.meta}>
        Saving changes the next step, not the turn that is already running.
      </Text>
      <View style={styles.editRow}>
        <Button
          variant="default"
          size="sm"
          accessibilityLabel="Save goal"
          disabled={disabled || !draft.trim()}
          loading={saving}
          onPress={save}
        >
          Save
        </Button>
        <Button variant="ghost" size="sm" disabled={saving} onPress={cancel}>
          Cancel
        </Button>
      </View>
    </View>
  );
}

function GoalDetails({
  observation,
  presentation,
  viewportHeight,
}: {
  observation: GoalObservation;
  presentation: ReturnType<typeof buildGoalPresentation>;
  viewportHeight: number;
}) {
  const goal = observation.goal;
  const detailStyle = useMemo(() => ({ maxHeight: viewportHeight * 0.35 }), [viewportHeight]);
  return (
    <ScrollView
      style={detailStyle}
      contentContainerStyle={styles.details}
      testID="agent-goal-details"
    >
      {goal ? (
        <Text style={styles.objective} selectable>
          {goal.objective}
        </Text>
      ) : null}
      {observation.availability === "unsupported" ? (
        <Text style={styles.meta}>
          This host does not report goal state. Update Amble on the connected computer to view it.
        </Text>
      ) : null}
      {observation.availability === "unknown" ? (
        <Text style={styles.meta}>
          Goal status could not be read. Update Amble on the connected computer.
          (AGENT_GOAL_INVALID)
        </Text>
      ) : null}
      {observation.availability === "unavailable" ? (
        <Text style={styles.meta} accessibilityRole="alert">
          Goal status is unavailable. Reconnect and check the last known goal.
          (AGENT_GOAL_UNAVAILABLE)
        </Text>
      ) : null}
      {presentation.limited ? (
        <Text style={styles.meta}>
          Resume requests another native goal attempt. The computer still enforces the usage or
          budget limit.
        </Text>
      ) : null}
      {!presentation.online ? (
        <Text style={styles.meta}>Reconnect to the computer to refresh the goal and change it</Text>
      ) : null}
      {presentation.accounting ? <Text style={styles.meta}>{presentation.accounting}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flexShrink: 0,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[1],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    flexShrink: 1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    fontFamily: theme.fontFamily.ui,
  },
  objective: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontFamily: theme.fontFamily.ui,
    flexShrink: 1,
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
  editRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  editor: { gap: theme.spacing[2] },
  details: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
}));
