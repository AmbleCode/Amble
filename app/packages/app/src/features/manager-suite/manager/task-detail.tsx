import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  AgentArtifactPreview,
  type AgentArtifactItem,
} from "@/features/agent-session/agent-artifacts";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { ManagerView } from "./state";
import { ManagerProposalEditor } from "./proposal-editor";
import { openManagerConversation, resolveManagerArtifact } from "./navigation";
import { managerStyles as styles } from "./styles";
import { canEditManagerProposal } from "./presentation";
import { ManagerProposalScope } from "./proposal-scope";
import { ManagerTaskJourney, ManagerTaskStatusIcon } from "./task-journey";
import { ManagerTaskOutput } from "./task-output";
import { managerTaskReviewStatus } from "./task-journey-model";

export function ManagerTaskBadge({ task }: { task: ManagerTask }) {
  const { t } = useTranslation();
  const leading = useMemo(() => <ManagerTaskStatusIcon task={task} />, [task]);
  let variant: "success" | "error" | "warning" | "muted" = "muted";
  if (task.state === "complete") variant = "success";
  if (task.state === "failed") variant = "error";
  if (["awaiting_approval", "needs_input", "uncertain"].includes(task.state)) variant = "warning";
  return (
    <StatusBadge
      size="xs"
      label={t(`manager.state.${task.state}`)}
      variant={variant}
      leading={leading}
    />
  );
}

export function ManagerTaskDetail({
  task,
  serverId,
  model,
  canAct,
}: {
  task: ManagerTask;
  serverId: string;
  model: ManagerView;
  canAct: boolean;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [editorOpened, setEditorOpened] = useState(false);
  const [preview, setPreview] = useState<{ serverId: string; artifact: AgentArtifactItem } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const target = useRef<string | null>(task.id);
  target.current = task.id;
  useEffect(
    () => () => {
      target.current = null;
    },
    [],
  );
  const proposal = task.proposal;
  const reviewStatus = managerTaskReviewStatus(task);
  const approvable = canEditManagerProposal(task);
  const canApprove = canAct && model.getState().snapshot?.support.coordinatorSupported === true;
  const stoppable = !["complete", "cancelled", "failed"].includes(task.state);
  const stop = useCallback(async () => {
    if (
      await confirmDialog({
        title: t("manager.cancelConfirmTitle"),
        message: t("manager.cancelConfirmMessage"),
        confirmLabel: t("manager.cancelConfirmAction"),
        destructive: true,
      })
    )
      await model.cancel(task);
  }, [model, t, task]);
  const openResult = useCallback(
    async (id: string) => {
      const output = task.deliverables.find((entry) => entry.id === id);
      if (!output || opening) return;
      setOpening(true);
      try {
        const selected = await resolveManagerArtifact(output);
        if (target.current === task.id) {
          setPreview(selected);
          if (!selected) setError("MANAGER_RESULT_STALE");
        }
      } catch {
        if (target.current === task.id) setError("MANAGER_UNAVAILABLE");
      } finally {
        if (target.current === task.id) setOpening(false);
      }
    },
    [opening, task],
  );
  const reviewer = useCallback(async () => {
    if (!task.review?.reviewer) return;
    const manager = model.getState().snapshot?.manager;
    try {
      if (
        !(await openManagerConversation(
          task.review.reviewer,
          () => target.current === task.id,
          manager ? { serverId, manager, taskId: task.id } : undefined,
        )) &&
        target.current === task.id
      )
        setError("MANAGER_REVIEW_REQUIRED");
    } catch {
      if (target.current === task.id) setError("MANAGER_UNAVAILABLE");
    }
  }, [model, serverId, task.id, task.review]);
  const edit = useCallback(() => {
    setEditorOpened(true);
    setEditing(true);
  }, []);
  const closeEdit = useCallback(() => {
    setEditing(false);
    setEditorOpened(false);
  }, []);
  const approve = useCallback(() => {
    void model.approve(task);
  }, [model, task]);
  const closePreview = useCallback(() => setPreview(null), []);
  const outputs = useMemo(
    () =>
      task.deliverables.map((output) => ({
        output,
        open: () => {
          void openResult(output.id);
        },
      })),
    [openResult, task.deliverables],
  );
  return (
    <View style={styles.card} testID="manager-task-detail">
      <View style={styles.between}>
        <Text style={styles.title}>{proposal.title}</Text>
        <ManagerTaskBadge task={task} />
      </View>
      <Text style={styles.body}>{proposal.outcome}</Text>
      {task.delegated ? <Text style={styles.muted}>{t("manager.delegatedTask")}</Text> : null}
      <ManagerProposalScope proposal={proposal} />
      {!proposal.newProject ? <ManagerTaskOutput path={proposal.output.path} /> : null}
      <ManagerTaskJourney task={task} />
      <View style={styles.summaryGroup}>
        {proposal.projects
          .filter(
            (project) =>
              !proposal.newProject ||
              project.hostId !== proposal.output.hostId ||
              project.projectId !== proposal.output.projectId ||
              project.workspaceId !== proposal.output.workspaceId,
          )
          .map((project) => (
            <Text
              style={styles.muted}
              key={`${project.hostId}:${project.projectId}:${project.workspaceId}`}
            >
              {project.name} · {project.hostName}
            </Text>
          ))}
        <Text style={styles.metadataLine}>
          <Text style={styles.metadataLabel}>{t("manager.team")}: </Text>
          {proposal.teamName}
        </Text>
        <Text style={styles.metadataLine}>
          <Text style={styles.metadataLabel}>{t("manager.review")}: </Text>
          {proposal.reviewer.role}
        </Text>
      </View>
      <ManagerDetailsDisclosure title={t("manager.details")}>
        <View style={styles.stack}>
          <Text style={styles.body}>{proposal.teamPurpose}</Text>
          {proposal.steps.map((step) => (
            <View key={step.id}>
              <Text style={styles.body}>{step.title}</Text>
              <Text style={styles.muted}>
                {step.resource.provider} · {step.resource.model}
              </Text>
              <Text style={styles.muted}>{step.completionCriteria.join(" · ")}</Text>
            </View>
          ))}
          <Text style={styles.title}>{t("manager.sources")}</Text>
          {proposal.sources.map((source) => (
            <View key={source.id}>
              <Text style={styles.body}>{source.title}</Text>
              <Text style={styles.muted}>{source.kind === "local" ? source.path : source.url}</Text>
              {proposal.sourceEvidence
                .filter((entry) => entry.sourceId === source.id)
                .map((entry) => (
                  <Text key={`${entry.sourceId}:${entry.manifestRevision}`} style={styles.muted}>
                    {entry.availability} · {entry.revision ?? "—"}
                    {entry.limited ? " · limited" : ""}
                  </Text>
                ))}
            </View>
          ))}
          <Text style={styles.muted}>
            {t("manager.maxWorkers")}: {proposal.limits.maxConcurrentWorkers ?? "—"}
          </Text>
          <Text style={styles.muted}>
            {t("manager.runningSeconds")}: {proposal.limits.runningSeconds ?? "—"}
          </Text>
          <Text style={styles.muted}>
            {t("manager.costLimit")}: {proposal.limits.reportedCostUsd ?? t("manager.unknownCost")}
          </Text>
          <Text style={styles.muted}>{t("manager.limitsHint")}</Text>
        </View>
      </ManagerDetailsDisclosure>
      {approvable ? (
        <View style={styles.row}>
          <Button size="sm" variant="outline" disabled={!canAct} onPress={edit}>
            {t("manager.editProposal")}
          </Button>
          <Button size="sm" variant="default" disabled={!canApprove} onPress={approve}>
            {t("manager.startTask")}
          </Button>
        </View>
      ) : null}
      {task.review ? (
        <View style={styles.row}>
          <StatusBadge
            label={t(`manager.reviewState.${reviewStatus ?? "unavailable"}`)}
            variant={reviewStatus === "passed" ? "success" : "muted"}
          />
          <Text style={styles.muted}>{task.review.summary}</Text>
          {task.review.reviewer ? (
            <Button size="sm" variant="ghost" disabled={!canAct} onPress={reviewer}>
              {t("manager.openReviewer")}
            </Button>
          ) : null}
        </View>
      ) : null}
      {outputs.map(({ output, open }) => (
        <View key={output.id} style={styles.between}>
          <Text style={styles.body}>{output.name}</Text>
          <Button
            size="sm"
            variant="outline"
            disabled={output.availability !== "available" || opening || !canAct}
            onPress={open}
          >
            {t("manager.openOutput")}
          </Button>
        </View>
      ))}
      {task.failure ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {task.failure.message} ({task.failure.code})
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("manager.unavailable")} ({error})
        </Text>
      ) : null}
      {stoppable ? (
        <Button
          size="sm"
          variant="ghost"
          style={styles.startButton}
          disabled={!canAct}
          onPress={stop}
        >
          {t("manager.stopTask")}
        </Button>
      ) : null}
      {editorOpened ? (
        <ManagerProposalEditor
          task={task}
          serverId={serverId}
          view={model}
          visible={editing && approvable}
          onClose={closeEdit}
          canAct={canAct && approvable}
        />
      ) : null}
      {preview ? (
        <AgentArtifactPreview
          key={`${preview.serverId}:${preview.artifact.id}`}
          serverId={preview.serverId}
          artifact={preview.artifact}
          onClose={closePreview}
        />
      ) : null}
    </View>
  );
}

/** Collapsed-by-default details; experience modes were removed, so this is always a disclosure. */
function ManagerDetailsDisclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.stack}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
      >
        <Text style={styles.muted}>
          {open ? "v" : ">"} {title}
        </Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}
