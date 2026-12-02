import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import type {
  ManagerProjectContext,
  ManagerSnapshot,
  ManagerTeam,
  ManagerPlacement,
} from "@getpaseo/protocol/manager";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ManagerTaskBadge, ManagerTaskDetail } from "./task-detail";
import { ManagerContextEditor } from "./context-editor";
import { ManagerProjectContexts } from "./project-contexts";
import { ManagerTeamEditor } from "./team-editor";
import { openManagerConversation } from "./navigation";
import { managerStatusKey } from "./presentation";
import type { ManagerView } from "./state";
import { managerStyles as styles } from "./styles";
import {
  requestManagerContext,
  managerContextRequestCurrent,
  type ManagerContextRequest,
} from "./context-navigation";

function ManagerTasks({
  snapshot,
  selectedTaskId,
  model,
  serverId,
  canAct,
}: {
  snapshot: ManagerSnapshot;
  selectedTaskId: string | null;
  model: ManagerView;
  serverId: string;
  canAct: boolean;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const rows = useMemo(
    () =>
      snapshot.tasks.map((task) => ({
        task,
        select: () => model.selectTask(task.id),
        accessibilityState: { selected: task.id === selectedTaskId },
        textStyle:
          task.id === selectedTaskId
            ? [styles.taskTitleText, styles.selectedTaskText]
            : styles.taskTitleText,
        style: task.id === selectedTaskId ? [styles.listRow, styles.selectedRow] : styles.listRow,
      })),
    [model, selectedTaskId, snapshot.tasks],
  );
  const task = snapshot.tasks.find((entry) => entry.id === selectedTaskId);
  return (
    <>
      <Text style={styles.title}>{t("manager.tasks")}</Text>
      {snapshot.tasks.length === 0 ? (
        <Text style={styles.muted}>{t("manager.noTasks")}</Text>
      ) : null}
      {rows.map((row) => (
        <View key={row.task.id} style={row.style}>
          <View style={styles.taskHeading}>
            <Button
              size={compact ? "md" : "sm"}
              variant="ghost"
              style={styles.taskTitleButton}
              textStyle={row.textStyle}
              accessibilityState={row.accessibilityState}
              onPress={row.select}
            >
              {row.task.proposal.title}
            </Button>
            <View style={[styles.trailingSlot, compact ? styles.taskBadgeMd : styles.taskBadgeSm]}>
              <ManagerTaskBadge task={row.task} />
            </View>
          </View>
          <View style={compact ? styles.rowMetaMd : styles.rowMetaSm}>
            {row.task.delegated ? (
              <Text style={styles.muted}>{t("manager.delegatedTask")}</Text>
            ) : null}
            <Text style={styles.muted}>
              {row.task.proposal.projects
                .map((project) => project.name + " · " + project.hostName)
                .join(", ")}
            </Text>
          </View>
        </View>
      ))}
      {task ? (
        <ManagerTaskDetail
          key={task.id}
          task={task}
          serverId={serverId}
          model={model}
          canAct={canAct}
        />
      ) : null}
    </>
  );
}
function placementAction(
  placement: ManagerPlacement,
  fail: (error: boolean) => void,
  isCurrent: () => boolean,
) {
  return async () => {
    try {
      if (!(await openManagerConversation(placement, isCurrent)) && isCurrent()) fail(true);
    } catch {
      if (isCurrent()) fail(true);
    }
  };
}
function teamRows(
  teams: ManagerTeam[],
  onEdit: (team: ManagerTeam) => void,
  fail: (error: boolean) => void,
  isCurrent: () => boolean,
) {
  return teams.map((team) => ({
    team,
    edit: () => onEdit(team),
    members: team.members.map((member) => ({
      member,
      placements: member.placements.map((placement) => ({
        placement,
        open: placementAction(placement, fail, isCurrent),
      })),
    })),
  }));
}
function ManagerTeams({
  teams,
  canAct,
  onEdit,
}: {
  teams: ManagerTeam[];
  canAct: boolean;
  onEdit(team: ManagerTeam): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [error, setError] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const isCurrent = useCallback(() => active.current, []);
  const rows = useMemo(
    () => teamRows(teams, onEdit, setError, isCurrent),
    [isCurrent, onEdit, teams],
  );
  return (
    <>
      <Text style={styles.title}>{t("manager.teams")}</Text>
      {teams.length === 0 ? <Text style={styles.muted}>{t("manager.noTeams")}</Text> : null}
      {rows.map((row) => (
        <View style={styles.listRow} key={row.team.id}>
          <Button
            size={compact ? "md" : "sm"}
            variant="ghost"
            style={styles.startButton}
            onPress={row.edit}
          >
            {row.team.name}
          </Button>
          <View style={compact ? styles.rowMetaMd : styles.rowMetaSm}>
            <Text style={styles.muted}>{row.team.purpose}</Text>
          </View>
          {row.members.map(({ member, placements }) => (
            <View key={member.id}>
              <Text style={styles.body}>{member.role}</Text>
              {placements.map(({ placement, open }) => (
                <Button
                  key={placement.hostId + ":" + placement.agentId}
                  size="sm"
                  variant="ghost"
                  style={styles.startButton}
                  disabled={
                    !canAct ||
                    (placement.availability !== undefined && placement.availability !== "available")
                  }
                  onPress={open}
                >
                  {member.role}
                </Button>
              ))}
            </View>
          ))}
        </View>
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("manager.unavailable")}
        </Text>
      ) : null}
    </>
  );
}
function ManagerConfiguration({
  snapshot,
  model,
  serverId,
  canAct,
  requestedContext,
  onRequestedContextClose,
}: {
  snapshot: ManagerSnapshot;
  model: ManagerView;
  serverId: string;
  canAct: boolean;
  requestedContext?: ManagerContextRequest | null;
  onRequestedContextClose?(): void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [context, setContext] = useState<ManagerProjectContext | null>(null);
  const [contextError, setContextError] = useState(false);
  const openedRequest = useRef<string | null>(null);
  const [team, setTeam] = useState<ManagerTeam | null>(null);
  const closeContext = useCallback(() => {
    setContext(null);
    if (requestedContext) onRequestedContextClose?.();
  }, [onRequestedContextClose, requestedContext]);
  const contextCurrent = useCallback(
    () => !requestedContext || managerContextRequestCurrent(requestedContext, serverId),
    [requestedContext, serverId],
  );
  const closeTeam = useCallback(() => setTeam(null), []);
  const editTeam = useCallback((next: ManagerTeam) => setTeam(next), []);
  const editContext = useCallback(
    (entry: ManagerProjectContext) => {
      setContextError(false);
      if (entry.hostId === snapshot.manager.hostId) setContext(entry);
      else if (
        !requestManagerContext(
          entry,
          {
            serverId,
            manager: snapshot.manager,
            taskId: model.getState().selectedTaskId ?? "",
          },
          (url) => router.push(url as never),
        )
      )
        setContextError(true);
    },
    [model, router, serverId, snapshot.manager],
  );
  const currentContext = snapshot.projects?.find(
    (entry) =>
      context &&
      entry.hostId === context.hostId &&
      entry.projectId === context.projectId &&
      entry.workspaceId === context.workspaceId,
  );
  useEffect(() => {
    if (!requestedContext || openedRequest.current === requestedContext.id || !contextCurrent())
      return;
    const current = snapshot.projects?.find(
      (entry) =>
        entry.hostId === requestedContext.hostId &&
        entry.projectId === requestedContext.projectId &&
        entry.workspaceId === requestedContext.workspaceId,
    );
    if (current && snapshot.manager.hostId === requestedContext.hostId) {
      openedRequest.current = requestedContext.id;
      setContext(current);
    }
  }, [contextCurrent, requestedContext, snapshot.manager.hostId, snapshot.projects]);
  return (
    <>
      <ManagerTeams teams={snapshot.teams} canAct={canAct} onEdit={editTeam} />
      <ManagerProjectContexts
        projects={snapshot.projects ?? []}
        hostId={snapshot.manager.hostId}
        canAct={canAct}
        onEdit={editContext}
      />
      {contextError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("manager.noProjectContext")}
        </Text>
      ) : null}
      {context && currentContext ? (
        <ManagerContextEditor
          key={context.projectId + ":" + context.workspaceId}
          context={currentContext}
          managerId={snapshot.manager.id}
          model={model}
          visible
          onClose={closeContext}
          canAct={canAct}
          isCurrent={contextCurrent}
        />
      ) : null}
      {team ? (
        <ManagerTeamEditor
          key={team.id}
          team={team}
          serverId={serverId}
          view={model}
          visible
          onClose={closeTeam}
          canAct={canAct}
        />
      ) : null}
    </>
  );
}
export function ManagerTasksTeams({
  model,
  serverId,
  requestedContext,
  onRequestedContextClose,
  showTitle = true,
}: {
  model: ManagerView;
  serverId: string;
  requestedContext?: ManagerContextRequest | null;
  onRequestedContextClose?(): void;
  showTitle?: boolean;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const snapshot = state.snapshot;
  const canAct = state.status === "ready" && !state.pending && !state.uncertain;
  const retry = useCallback(() => {
    void model.refresh();
  }, [model]);
  const more = useCallback(() => {
    void model.loadMore();
  }, [model]);
  let errorKey: "manager.uncertain" | "manager.revisionConflict" | "manager.unavailable" =
    "manager.unavailable";
  if (state.error === "MANAGER_REVISION_CONFLICT") errorKey = "manager.revisionConflict";
  if (state.uncertain) errorKey = "manager.uncertain";
  return (
    <ScrollView
      style={styles.panel}
      contentContainerStyle={styles.stack}
      testID="manager-tasks-teams"
    >
      {showTitle ? <Text style={styles.title}>{t("manager.tasksTeams")}</Text> : null}
      {state.status !== "ready" || state.pending ? (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(managerStatusKey(state.status))}
        </Text>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(errorKey)} ({state.error})
        </Text>
      ) : null}
      {state.status !== "ready" ? (
        <Button size="sm" variant="outline" disabled={Boolean(state.pending)} onPress={retry}>
          {t("manager.retry")}
        </Button>
      ) : null}
      {snapshot ? (
        <>
          <ManagerTasks
            snapshot={snapshot}
            selectedTaskId={state.selectedTaskId}
            model={model}
            serverId={serverId}
            canAct={canAct}
          />
          <ManagerConfiguration
            snapshot={snapshot}
            model={model}
            serverId={serverId}
            canAct={canAct}
            requestedContext={requestedContext}
            onRequestedContextClose={onRequestedContextClose}
          />
          {snapshot.nextCursor ? (
            <Button size="sm" variant="outline" disabled={!canAct} onPress={more}>
              {t("manager.loadMore")}
            </Button>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}
