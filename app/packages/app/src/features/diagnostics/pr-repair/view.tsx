import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openExternalUrl } from "@/utils/open-external-url";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import {
  eligibleRepairAgent,
  proposeFix,
  redactFeedback,
  reopenFeedback,
  selectFeedback,
  type Feedback,
  type RepairItem,
} from "./model";
import { useGitHubRepair, type GitHubFeedbackProps } from "./use-repair";

type RepairViewState = ReturnType<typeof useGitHubRepair>;
const deliveryLabels = {
  unknown: "deliveryUnknown",
  rejected: "deliveryRejected",
  pending: "assigning",
  confirmed: "assigning",
  sent: "draftReady",
} as const;

function AgentChoice({ state }: { state: RepairViewState }) {
  const { t } = useTranslation();
  const options = useMemo(
    () =>
      state.agents.map((agent) => ({
        id: agent.id,
        value: agent.id,
        label: redactFeedback(agent.title ?? agent.id, 160),
        description: redactFeedback([agent.provider, agent.model].filter(Boolean).join(" · "), 160),
      })),
    [state.agents],
  );
  const selected = options.find((item) => item.id === state.draft.agentId);
  const selectedDisplay = useMemo(
    () => (selected ? { label: selected.label, description: selected.description } : null),
    [selected],
  );
  const onChange = useCallback(
    (agentId: string | null) => {
      if (state.canAct()) state.edit((draft) => ({ ...draft, agentId }));
    },
    [state],
  );
  return (
    <SelectField
      label={t("prRepair.agent")}
      value={selected?.value ?? null}
      selectedDisplay={selectedDisplay}
      options={options}
      placeholder={t("prRepair.chooseAgent")}
      emptyText={t("prRepair.noAgents")}
      disabled={!!state.blocker || state.busy}
      onChange={onChange}
    />
  );
}

function FeedbackChoice({
  item,
  selected,
  disabled,
  toggle,
  issues = false,
}: {
  item: Feedback;
  selected: boolean;
  disabled: boolean;
  toggle(id: string, issues?: boolean): void;
  issues?: boolean;
}) {
  const accessibilityState = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  const onPress = useCallback(() => toggle(item.id, issues), [toggle, item.id, issues]);
  return (
    <PressHighlight
      accessibilityRole="checkbox"
      accessibilityLabel={item.label}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      style={styles.choice}
    >
      <Text style={styles.text}>
        {selected ? "☑" : "☐"} {item.label}
      </Text>
      <Text style={styles.muted} numberOfLines={3}>
        {item.body}
      </Text>
    </PressHighlight>
  );
}

function Receipt({ item, state }: { item: RepairItem; state: RepairViewState }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor(),
    size = compact ? "md" : "sm";
  const assignment = item.attempts.at(-1);
  const enabled = !state.blocker && !state.busy;
  const update = useCallback(
    (change: (row: RepairItem) => RepairItem) => {
      if (state.canAct())
        state.edit((draft) => {
          const row = draft.records[item.feedback.id];
          return row
            ? { ...draft, records: { ...draft.records, [item.feedback.id]: change(row) } }
            : draft;
        });
    },
    [state, item.feedback.id],
  );
  const openAgent = useCallback(() => {
    if (state.canAct() && assignment)
      navigateToAgent({ ...state.context.scope, agentId: assignment.agentId });
  }, [state, assignment]);
  const confirm = useCallback(() => {
    if (assignment) state.confirmAssignment(assignment.messageId, assignment.agentId);
  }, [state, assignment]);
  const openSource = useCallback(() => {
    if (state.canAct() && item.feedback.url) void openExternalUrl(item.feedback.url);
  }, [state, item.feedback.url]);
  const markProposed = useCallback(
    () => update((row) => proposeFix(row, new Date().toISOString())),
    [update],
  );
  const linkRun = useCallback(() => {
    void state.linkRun(item.feedback.id);
  }, [state, item.feedback.id]);
  const reopen = useCallback(() => update(reopenFeedback), [update]);
  const openRun = useCallback(() => {
    const verification = assignment?.verification;
    if (state.canAct() && verification)
      navigateToWorkspace({
        ...state.context.scope,
        target: { kind: "terminal", terminalId: verification.terminalId },
      });
  }, [state, assignment]);
  if (!assignment) return null;
  return (
    <View style={styles.receipt}>
      <View style={styles.row}>
        <Text style={styles.text}>{item.feedback.label}</Text>
        <StatusBadge label={t(`prRepair.${item.status}`)} />
      </View>
      {assignment.delivery !== "confirmed" ? (
        <Text style={styles.muted}>{t(`prRepair.${deliveryLabels[assignment.delivery]}`)}</Text>
      ) : null}
      <Text style={styles.mono} selectable>
        {t("prRepair.turn", { id: assignment.messageId })}
      </Text>
      <View style={styles.row}>
        <Button variant="ghost" size={size} disabled={!enabled} onPress={openAgent}>
          {t("prRepair.openAgent")}
        </Button>
        {assignment.delivery === "unknown" ? (
          <Button size={size} variant="outline" disabled={!enabled} onPress={confirm}>
            {t("prRepair.checkAssignment")}
          </Button>
        ) : null}
        {item.feedback.url ? (
          <Button variant="ghost" size={size} disabled={!enabled} onPress={openSource}>
            {t("prRepair.source")}
          </Button>
        ) : null}
        {item.status === "assigned" && assignment.delivery === "confirmed" ? (
          <Button variant="outline" size={size} disabled={!enabled} onPress={markProposed}>
            {t("prRepair.markProposed")}
          </Button>
        ) : null}
        {item.status === "fixProposed" ? (
          <Button
            variant="outline"
            size={size}
            disabled={!enabled || !state.evidence?.result?.finishedAt}
            onPress={linkRun}
          >
            {t("prRepair.linkRun")}
          </Button>
        ) : null}
        {item.status === "failed" ? (
          <Button variant="outline" size={size} disabled={!enabled} onPress={reopen}>
            {t("prRepair.reopen")}
          </Button>
        ) : null}
      </View>
      {item.status === "fixProposed" ? (
        <Text style={styles.muted}>{t("prRepair.runHelp")}</Text>
      ) : null}
      {assignment.verification ? (
        <View style={styles.receipt}>
          <Text style={styles.muted}>{t("prRepair.recordedOutcome")}</Text>
          <Text style={styles.mono} selectable>
            {assignment.verification.runId} · {assignment.verification.finishedAt}
          </Text>
          <Button size={size} variant="ghost" disabled={!enabled} onPress={openRun}>
            {t("prRepair.openRun")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function hasSelectedAgent(state: RepairViewState): boolean {
  return state.agents.some(
    (agent) => agent.id === state.draft.agentId && eligibleRepairAgent(agent, state.context.scope),
  );
}

function useSelectionToggle(state: RepairViewState) {
  return useCallback(
    (id: string, issues = false) => {
      if (!state.canAct() || (issues && !state.canTriage)) return;
      state.edit((draft) => {
        const key = issues ? "selectedIssues" : "selected";
        const list = draft[key];
        if (!list.includes(id) && list.length >= 20) return draft;
        return {
          ...draft,
          [key]: list.includes(id) ? list.filter((value) => value !== id) : [...list, id],
        };
      });
    },
    [state],
  );
}

function DraftReceipt({ state }: { state: RepairViewState }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const receipt = state.draft.draftTask;
  const openAgent = useCallback(() => {
    if (state.canAct() && receipt)
      navigateToAgent({ ...state.context.scope, agentId: receipt.agentId });
  }, [state, receipt]);
  const confirm = useCallback(() => {
    if (receipt) state.confirmAssignment(receipt.messageId, receipt.agentId);
  }, [state, receipt]);
  if (!receipt) return null;
  const disabled = !!state.blocker || state.busy;
  return (
    <>
      <Text style={styles.muted}>{t(`prRepair.${deliveryLabels[receipt.outcome]}`)}</Text>
      <Text style={styles.mono} selectable>
        {t("prRepair.turn", { id: receipt.messageId })}
      </Text>
      <Button variant="outline" size={size} disabled={disabled} onPress={openAgent}>
        {t("prRepair.openAgent")}
      </Button>
      {receipt.outcome === "unknown" ? (
        <Button variant="outline" size={size} disabled={disabled} onPress={confirm}>
          {t("prRepair.checkAssignment")}
        </Button>
      ) : null}
      {receipt.outcome === "sent" || receipt.outcome === "rejected" ? (
        <Button variant="ghost" size={size} disabled={disabled} onPress={state.prepareAnotherDraft}>
          {t("prRepair.anotherDraft")}
        </Button>
      ) : null}
    </>
  );
}

function DraftStarts({ state, hasAgent }: { state: RepairViewState; hasAgent: boolean }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const review = useCallback(() => {
    void state.draftTask("review");
  }, [state]);
  const loadIssues = useCallback(() => {
    void state.loadIssues();
  }, [state]);
  return (
    <View style={styles.row}>
      <Button
        variant="outline"
        size={size}
        disabled={!hasAgent || !!state.blocker || state.busy}
        onPress={review}
      >
        {t("prRepair.review")}
      </Button>
      <Button
        variant="ghost"
        size={size}
        disabled={!!state.blocker || state.busy}
        onPress={loadIssues}
      >
        {t("prRepair.loadIssues")}
      </Button>
    </View>
  );
}

function IssueTriage({ state, hasAgent }: { state: RepairViewState; hasAgent: boolean }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const toggle = useSelectionToggle(state);
  const triage = useCallback(() => {
    void state.draftTask("triage");
  }, [state]);
  const showStatus = ["loading", "denied", "failedLoad"].includes(state.issuesState);
  const disabled = !!state.blocker || state.busy || !state.canTriage;
  const canSubmit =
    hasAgent &&
    !state.blocker &&
    !state.busy &&
    !state.draft.draftTask &&
    state.canTriage &&
    state.issues.some((item) => state.draft.selectedIssues.includes(item.id));
  return (
    <>
      {showStatus ? <Text style={styles.muted}>{t(`prRepair.${state.issuesState}`)}</Text> : null}
      {state.issuesState === "ready" && !state.issues.length ? (
        <Text style={styles.muted}>{t("prRepair.emptyIssues")}</Text>
      ) : null}
      {state.issues.length > 0 && !state.canTriage ? (
        <Text style={styles.muted}>{t("prRepair.issuesNeedRefresh")}</Text>
      ) : null}
      {state.issues.map((item) => (
        <FeedbackChoice
          key={item.id}
          item={item}
          selected={state.draft.selectedIssues.includes(item.id)}
          disabled={disabled}
          toggle={toggle}
          issues
        />
      ))}
      {state.issues.length ? (
        <Button size={size} variant="outline" disabled={!canSubmit} onPress={triage}>
          {t("prRepair.triage")}
        </Button>
      ) : null}
    </>
  );
}

function DraftTools({ state }: { state: RepairViewState }) {
  const { t } = useTranslation();
  const hasAgent = hasSelectedAgent(state);
  return (
    <>
      <AgentChoice state={state} />
      <Text style={styles.muted}>{t("prRepair.draftsOnly")}</Text>
      {state.draft.draftTask ? (
        <DraftReceipt state={state} />
      ) : (
        <DraftStarts state={state} hasAgent={hasAgent} />
      )}
      <IssueTriage state={state} hasAgent={hasAgent} />
      {state.notice ? <Text style={styles.muted}>{t(`prRepair.${state.notice}`)}</Text> : null}
    </>
  );
}

function FeedbackTools({ state }: { state: RepairViewState }) {
  const { t } = useTranslation();
  const onValueChange = useCallback(
    (toolsEnabled: boolean) => {
      if (state.canAct() || (!toolsEnabled && state.context.active && state.context.authorized))
        state.edit((draft) => ({ ...draft, toolsEnabled }));
    },
    [state],
  );
  return (
    <View style={styles.section} testID="github-feedback-tools">
      <View style={styles.row}>
        <Text style={styles.text}>{t("prRepair.optional")}</Text>
        <Switch
          value={state.draft.toolsEnabled}
          disabled={state.busy || (!state.draft.toolsEnabled && !!state.blocker)}
          accessibilityLabel={t("prRepair.optional")}
          onValueChange={onValueChange}
        />
      </View>
      {state.blocker ? <Text style={styles.muted}>{t(`prRepair.${state.blocker}`)}</Text> : null}
      {state.draft.toolsEnabled ? <DraftTools state={state} /> : null}
    </View>
  );
}

function RepairFeedback({ state }: { state: RepairViewState }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const selected = selectFeedback(state.feedback, state.draft.records, state.draft.selected);
  const hasAgent = hasSelectedAgent(state);
  const records = Object.values(state.draft.records);
  const toggle = useSelectionToggle(state);
  const assign = useCallback(() => {
    void state.assign();
  }, [state]);
  return (
    <View style={styles.section} testID="github-feedback-repair">
      <Text style={styles.text}>{t("prRepair.title")}</Text>
      {state.blocker ? <Text style={styles.muted}>{t(`prRepair.${state.blocker}`)}</Text> : null}
      <Text style={styles.muted}>
        {t("prRepair.revision", { revision: state.context.revision ?? "—" })}
      </Text>
      {state.feedback.map((item) => {
        const record = state.draft.records[item.id];
        return record && record.status !== "open" ? null : (
          <FeedbackChoice
            key={item.id}
            item={item}
            selected={selected.some((value) => value.id === item.id)}
            disabled={!!state.blocker || state.busy}
            toggle={toggle}
          />
        );
      })}
      {!state.feedback.length && !state.blocker ? (
        <Text style={styles.muted}>{t("prRepair.empty")}</Text>
      ) : null}
      {state.feedback.length ? (
        <>
          <AgentChoice state={state} />
          {!hasAgent ? <Text style={styles.muted}>{t("prRepair.chooseAgent")}</Text> : null}
          <Button
            size={size}
            disabled={!!state.blocker || !hasAgent || !selected.length || state.busy}
            loading={state.busy}
            onPress={assign}
          >
            {t("prRepair.fix")}
          </Button>
        </>
      ) : null}
      {state.notice ? <Text style={styles.muted}>{t(`prRepair.${state.notice}`)}</Text> : null}
      {records.map((item) => (
        <Receipt key={item.feedback.id} item={item} state={state} />
      ))}
    </View>
  );
}

export function GitHubRepairView({
  state,
  tools = false,
}: {
  state: RepairViewState;
  tools?: boolean;
}) {
  const { t } = useTranslation();
  if (!state.context.authorized) return null;
  if (state.blocker === "denied")
    return (
      <View style={styles.section}>
        <Text style={styles.muted}>{t("prRepair.denied")}</Text>
      </View>
    );
  if (tools) return <FeedbackTools state={state} />;
  return <RepairFeedback state={state} />;
}

export function GitHubFeedback(props: GitHubFeedbackProps & { tools?: boolean }) {
  const state = useGitHubRepair(props);
  if (props.tools)
    return (
      <ScrollView style={styles.toolsScroll}>
        <GitHubRepairView state={state} tools />
      </ScrollView>
    );
  return <GitHubRepairView state={state} />;
}

const styles = StyleSheet.create((theme) => ({
  section: { padding: theme.spacing[3], gap: theme.spacing[3], minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[2] },
  choice: {
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[1],
    minHeight: theme.spacing[12],
  },
  toolsScroll: { flexGrow: 0, flexShrink: 1, maxHeight: "50%" },
  receipt: { gap: theme.spacing[2], paddingVertical: theme.spacing[2], minWidth: 0 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  mono: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
    flexShrink: 1,
  },
}));
