import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { SettingsCard, SettingsRow, SettingsSwitch } from "@/components/settings";
import { describeChangeSetTarget, evaluateChangeSetApply } from "./change-set";
import { VISUAL_CONTROLS } from "./controls";
import { useVisualControls } from "./use-visual-controls";
import type {
  PreviewStyleTransport,
  VisualChangeSet,
  VisualControlDefinition,
  VisualControlId,
  VisualControlState,
  VisualTarget,
  VisualTokenSource,
} from "./types";

export interface VisualControlsPanelProps {
  target: VisualTarget;
  tokens: VisualTokenSource;
  transport: PreviewStyleTransport;
  /** Receives the reviewed change set; the host owns copying or saving it. */
  onExport?: (changeSet: VisualChangeSet) => void;
  /**
   * Called only after the user confirms and the change set is non-empty. The
   * feature does not write to project files itself.
   */
  onApply?: (changeSet: VisualChangeSet) => void;
  applyLabel?: string;
  initialState?: VisualControlState;
}

interface VisualControlRowProps {
  control: VisualControlDefinition;
  value: string | undefined;
  onChange: (id: VisualControlId, optionId: string | null) => void;
}

function VisualControlRow({ control, value, onChange }: VisualControlRowProps) {
  const options = useMemo<SegmentedControlOption<string>[]>(
    () => control.options.map((option) => ({ value: option.id, label: option.label })),
    [control.options],
  );
  const handleChange = useCallback(
    (next: string) => {
      onChange(control.id, next);
    },
    [control.id, onChange],
  );
  return (
    <SettingsRow label={control.label} hint={control.hint}>
      <SegmentedControl
        options={options}
        value={value ?? ""}
        onValueChange={handleChange}
        size="sm"
      />
    </SettingsRow>
  );
}

function ChangeSetReview({ changeSet }: { changeSet: VisualChangeSet }) {
  if (changeSet.isEmpty) {
    return <Text style={styles.notice}>No changes yet. Pick a value to build a change set.</Text>;
  }
  return (
    <View style={styles.review}>
      {changeSet.declarations.map((entry) => (
        <Text key={entry.controlId} style={styles.reviewLine}>
          {`${entry.property}: ${entry.value} · ${entry.label}`}
        </Text>
      ))}
      <Text style={styles.diff}>{changeSet.diff}</Text>
    </View>
  );
}

/**
 * A bounded panel over `VISUAL_CONTROLS`. It previews live where the transport
 * allows and always renders the resulting values and diff for review. Applying
 * is gated on an explicit confirmation.
 */
export function VisualControlsPanel({
  target,
  tokens,
  transport,
  onExport,
  onApply,
  applyLabel = "Apply change set",
  initialState,
}: VisualControlsPanelProps) {
  const { state, changeSet, setControl, reset } = useVisualControls({
    target,
    tokens,
    transport,
    initialState,
  });
  const [confirmed, setConfirmed] = useState(false);

  const decision = useMemo(
    () => evaluateChangeSetApply({ changeSet, confirmed }),
    [changeSet, confirmed],
  );

  const handleExport = useCallback(() => {
    onExport?.(changeSet);
  }, [changeSet, onExport]);

  const handleApply = useCallback(() => {
    if (!evaluateChangeSetApply({ changeSet, confirmed }).allowed) return;
    onApply?.(changeSet);
  }, [changeSet, confirmed, onApply]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Visual controls</Text>
        <Text style={styles.subtitle}>{describeChangeSetTarget(changeSet)}</Text>
      </View>
      <SettingsCard>
        {VISUAL_CONTROLS.map((control) => (
          <VisualControlRow
            key={control.id}
            control={control}
            value={state[control.id]}
            onChange={setControl}
          />
        ))}
        <SettingsSwitch
          label="Confirm before applying"
          hint="Required before a change set can be written anywhere."
          value={confirmed}
          onValueChange={setConfirmed}
        />
      </SettingsCard>
      <ChangeSetReview changeSet={changeSet} />
      {transport.available ? null : <Text style={styles.notice}>{transport.reason}</Text>}
      <View style={styles.actions}>
        <Button variant="ghost" size="sm" onPress={reset} disabled={changeSet.isEmpty}>
          Reset
        </Button>
        <Button variant="outline" size="sm" onPress={handleExport} disabled={changeSet.isEmpty}>
          Export change set
        </Button>
        <Button variant="default" size="sm" onPress={handleApply} disabled={!decision.allowed}>
          {applyLabel}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    gap: theme.spacing[4],
  },
  header: {
    gap: theme.spacing[1],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  review: {
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  reviewLine: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  diff: {
    marginTop: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  notice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));
