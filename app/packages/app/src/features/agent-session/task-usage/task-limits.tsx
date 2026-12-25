import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { TaskBudgetSnapshot } from "@getpaseo/protocol/task-budgets";
import { useSessionStore } from "@/stores/session-store";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { Theme } from "@/styles/theme";
import { useHostTaskLimits } from "./host-limits";
import { costWarningReached, knownAmount, openWarningForm, reportedAmount } from "./model";
import { warningStorage } from "./storage";

const Collapsed = withUnistyles(ChevronRight);
const Expanded = withUnistyles(ChevronDown);
const chevronProps = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
});

const STOP_REASONS = {
  running_time: "Running time limit reached.",
  reported_cost: "Cost limit reached.",
} as const;

/** A requested stop is never worded as a confirmed one. */
function stopMessage(snapshot: TaskBudgetSnapshot | null): string | null {
  const reason = snapshot?.reason ? STOP_REASONS[snapshot.reason] : "Task limit reached.";
  if (snapshot?.stop === "requested") return `${reason} Stop requested, not yet confirmed.`;
  if (snapshot?.stop === "execution_stopped") return `${reason} Execution stopped.`;
  if (snapshot?.stop === "refused") return `${reason} The stop was refused.`;
  return null;
}

function dollars(amount: number): string {
  return `$${reportedAmount(amount)}`;
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryValue}>
      <Text style={styles.detail}>{label}</Text>
      <Text style={styles.text}>{value}</Text>
    </View>
  );
}

/**
 * Task limits for one conversation: the host's running-time and cost limits and this device's cost
 * warning. Closed it shows the saved values; open it edits them with one Save.
 */
export function TaskLimits({ serverId, agentId }: { serverId: string; agentId: string }) {
  return (
    <ScopedTaskLimits
      key={JSON.stringify([serverId, agentId])}
      serverId={serverId}
      agentId={agentId}
    />
  );
}

function ScopedTaskLimits({ serverId, agentId }: { serverId: string; agentId: string }) {
  const latestCost = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agentDetails?.get(agentId) ?? session?.agents?.get(agentId);
    return agent?.lastUsage?.totalCostUsd;
  });
  const [expanded, setExpanded] = useState(false);
  const toggleExpanded = useCallback(() => setExpanded((value) => !value), []);
  const expandedState = useMemo(() => ({ expanded }), [expanded]);
  const bodyStyle = useMemo(() => [styles.body, !expanded && styles.hidden], [expanded]);
  const [form] = useState(() => openWarningForm(warningStorage(serverId, agentId)));
  const warning = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  const host = useHostTaskLimits({ serverId, agentId, expanded });
  const { snapshot, save: saveHostLimits } = host;
  const save = useCallback(() => {
    form.save();
    void saveHostLimits();
  }, [form, saveHostLimits]);

  const unread = host.error ? "Unavailable" : "Loading...";
  let runningTime = unread;
  let costStop = unread;
  if (snapshot) {
    const { runningSeconds, reportedCostUsd } = snapshot.limits;
    runningTime = runningSeconds === null ? "Off" : `${runningSeconds} s`;
    costStop = reportedCostUsd === null ? "Off" : dollars(reportedCostUsd);
  }
  let costWarning = "Loading...";
  if (warning.ready) costWarning = warning.threshold === null ? "Off" : dollars(warning.threshold);
  const stopped = stopMessage(snapshot);
  const saving = host.pending || warning.saveStatus === "pending";
  let costStopHint: string | undefined;
  if (snapshot)
    costStopHint = snapshot.costStopSupported
      ? "Counts completed managed requests only. Not a billing cap"
      : "Not available for this conversation";

  return (
    <View style={styles.card} testID="task-limits">
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={`Task limits. Running time ${runningTime}, cost stop ${costStop}, cost warning ${costWarning}`}
        accessibilityState={expandedState}
        aria-expanded={expanded}
        onPress={toggleExpanded}
        style={styles.header}
        highlightStyle={styles.highlight}
      >
        <View style={styles.titleRow}>
          <Text style={styles.title}>Task limits</Text>
          {expanded ? <Expanded uniProps={chevronProps} /> : <Collapsed uniProps={chevronProps} />}
        </View>
        <View style={styles.summary}>
          <SummaryValue label="Running time" value={runningTime} />
          <SummaryValue label="Cost stop" value={costStop} />
          <SummaryValue label="Cost warning" value={costWarning} />
        </View>
      </PressHighlight>
      {costWarningReached(warning.threshold, knownAmount(latestCost)) ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          Cost warning: latest reported cost reached {warning.threshold} USD.
        </Text>
      ) : null}
      {stopped ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          {stopped}
        </Text>
      ) : null}
      {/* Stays mounted while closed so unsaved drafts survive. */}
      <View style={bodyStyle}>
        <Field label="Running time (seconds)" hint="Includes time waiting for permission">
          <FormTextInput
            ref={host.secondsInput}
            initialValue={host.seconds}
            onChangeText={host.editSeconds}
            editable={snapshot !== null}
            maxLength={10}
            placeholder="Off"
            accessibilityLabel="Task running time in seconds"
            keyboardType="number-pad"
          />
        </Field>
        <Field label="Reported cost stop (USD)" hint={costStopHint}>
          <FormTextInput
            ref={host.costInput}
            initialValue={host.cost}
            onChangeText={host.editCost}
            editable={snapshot?.costStopSupported === true}
            maxLength={128}
            placeholder="Off"
            accessibilityLabel="Task reported cost stop in USD"
            keyboardType="decimal-pad"
          />
        </Field>
        <Field
          label="Cost warning (USD)"
          hint="This device only. Compares the latest reported cost and never stops work"
          error={warning.error}
        >
          {warning.ready ? (
            <FormTextInput
              initialValue={warning.draft}
              onChangeText={form.edit}
              maxLength={128}
              placeholder="Off"
              accessibilityLabel="Cost warning in USD"
              keyboardType="decimal-pad"
            />
          ) : (
            <Text style={styles.detail}>Loading saved warning...</Text>
          )}
        </Field>
        <Text style={styles.detail}>
          Blank turns a limit off. Host limits apply to this and later turns.
        </Text>
        {host.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {host.error}
          </Text>
        ) : null}
        <Button variant="default" disabled={!warning.ready || saving} onPress={save}>
          {saving ? "Saving task limits..." : "Save task limits"}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
    minWidth: 0,
  },
  header: { padding: theme.spacing[3], gap: theme.spacing[2] },
  highlight: { backgroundColor: theme.colors.interactionHighlight },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  summary: { flexDirection: "row", gap: theme.spacing[2] },
  summaryValue: { flex: 1, minWidth: 0 },
  notice: {
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[3],
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  body: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    padding: theme.spacing[3],
    gap: theme.spacing[3],
  },
  hidden: { display: "none" },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.palette.red[300], fontSize: theme.fontSize.sm },
}));
