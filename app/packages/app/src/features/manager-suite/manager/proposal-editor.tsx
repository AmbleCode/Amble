import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { generateDraftId } from "@/stores/draft-keys";
import { openManagerProposalForm } from "./proposal-form";
import { ManagerResourceField, ManagerTextField } from "./fields";
import { managerTargetServerId } from "./navigation";
import type { ManagerView } from "./state";
import { managerStyles as styles } from "./styles";
import { ManagerProposalScope } from "./proposal-scope";

export function ManagerProposalEditor({
  task,
  serverId,
  view,
  visible,
  onClose,
  canAct,
}: {
  task: ManagerTask;
  serverId: string;
  view: ManagerView;
  visible: boolean;
  onClose(): void;
  canAct: boolean;
}) {
  const { t } = useTranslation();
  const [form] = useState(() => openManagerProposalForm(task));
  const state = useSyncExternalStore(form.subscribe, form.getState);
  const host = useSyncExternalStore(view.subscribe, view.getState);
  const header = useMemo(() => ({ title: t("manager.editProposal") }), [t]);
  const changes = useMemo(
    () => ({
      title: (value: string) => form.set("title", value),
      outcome: (value: string) => form.set("outcome", value),
      teamName: (value: string) => form.set("teamName", value),
      teamPurpose: (value: string) => form.set("teamPurpose", value),
      maxWorkers: (value: string) => form.setLimit("maxConcurrentWorkers", value),
      runningSeconds: (value: string) => form.setLimit("runningSeconds", value),
      reportedCost: (value: string) => form.setLimit("reportedCostUsd", value),
    }),
    [form],
  );
  const resources = useMemo(
    () =>
      [
        ...state.proposal.steps.map((step) => ({
          id: step.id,
          title: step.title,
          value: step.resource,
          hostId: step.hostId,
        })),
        {
          id: "reviewer",
          title: t("manager.reviewer"),
          value: state.proposal.reviewer.resource,
          hostId: state.proposal.reviewer.hostId,
        },
      ].map((entry) =>
        Object.assign({}, entry, {
          change: (provider: string, model: string) => form.setResource(entry.id, provider, model),
        }),
      ),
    [form, state.proposal.reviewer, state.proposal.steps, t],
  );
  const save = useCallback(async () => {
    const current = view.getState().snapshot?.tasks.find((entry) => entry.id === task.id);
    if (!current) return;
    const proposal = form.submit(current);
    if (
      proposal &&
      (await view.request(
        {
          action: "updateProposal",
          taskId: task.id,
          expectedRevision: form.expectedRevision,
          proposal,
        },
        generateDraftId(),
      ))
    )
      onClose();
  }, [form, onClose, task.id, view]);
  const footer = useMemo(
    () => (
      <Button variant="default" disabled={!canAct || Boolean(host.pending)} onPress={save}>
        {t("manager.saveProposal")}
      </Button>
    ),
    [canAct, host.pending, save, t],
  );
  const outputControl = useMemo(
    () => (
      <ManagerTextField
        label={t("manager.outputPath")}
        text={state.proposal.output.path}
        onChange={form.setOutput}
      />
    ),
    [form.setOutput, state.proposal.output.path, t],
  );
  return (
    <AdaptiveModalSheet visible={visible} onClose={onClose} header={header} footer={footer}>
      <ManagerProposalScope proposal={state.proposal} outputControl={outputControl} />
      <ManagerTextField
        label={t("manager.titleLabel")}
        text={state.proposal.title}
        onChange={changes.title}
      />
      <ManagerTextField
        label={t("manager.outcome")}
        text={state.proposal.outcome}
        onChange={changes.outcome}
        multiline
      />
      <ManagerTextField
        label={t("manager.teamName")}
        text={state.proposal.teamName}
        onChange={changes.teamName}
      />
      <ManagerTextField
        label={t("manager.teamPurpose")}
        text={state.proposal.teamPurpose}
        onChange={changes.teamPurpose}
        multiline
      />
      {!state.proposal.newProject ? (
        <ManagerTextField
          label={t("manager.outputPath")}
          text={state.proposal.output.path}
          onChange={form.setOutput}
        />
      ) : null}
      {resources.map((entry) => (
        <View style={styles.card} key={entry.id}>
          <Text style={styles.title}>{entry.title}</Text>
          <ManagerResourceField
            serverId={
              entry.hostId === host.snapshot?.manager.hostId
                ? serverId
                : (managerTargetServerId(entry.hostId) ?? "")
            }
            value={entry.value}
            onChange={entry.change}
            disabled={!canAct}
          />
        </View>
      ))}
      <ManagerTextField
        label={t("manager.maxWorkers")}
        text={state.limits.maxConcurrentWorkers}
        onChange={changes.maxWorkers}
      />
      <ManagerTextField
        label={t("manager.runningSeconds")}
        text={state.limits.runningSeconds}
        onChange={changes.runningSeconds}
      />
      <ManagerTextField
        label={t("manager.costLimit")}
        text={state.limits.reportedCostUsd}
        onChange={changes.reportedCost}
      />
      <Text style={styles.muted}>{t("manager.limitsHint")}</Text>
      {state.error || host.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(
            state.error === "MANAGER_REVISION_CONFLICT"
              ? "manager.revisionConflict"
              : "manager.invalid",
          )}{" "}
          ({state.error ?? host.error})
        </Text>
      ) : null}
    </AdaptiveModalSheet>
  );
}
