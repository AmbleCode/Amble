import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Text, View } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useAgentProfiles } from "@/agent-profiles";
import { ScreenHeader } from "@/components/headers/screen-header";
import { ScreenTitle } from "@/components/headers/screen-title";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAppSettings } from "@/hooks/use-settings";
import { useStableEvent } from "@/hooks/use-stable-event";
import { getHostRuntimeStore, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildHostAgentDetailRoute, buildHostWorkspaceRoute } from "@/utils/host-routes";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openWorkspaceChanges } from "@/workspace-tabs/open-supporting-view";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { useTestEvidenceStore, testEvidenceKey } from "@/features/verification/project-tests";
import {
  comparisonAccess,
  openComparisonModel,
  runSettled,
  type Comparison,
  type ComparisonRun,
  type ComparisonScope,
} from "./model";
import { createComparisonPorts } from "./runtime";
import { ComparisonDiff } from "./diff";

function hasProject(
  projectId: string | null | undefined,
  projects: Map<string, unknown> | undefined,
) {
  return Boolean(projectId && projects?.has(projectId));
}

export function ComparisonScreen({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const focused = useIsFocused();
  const runtime = useHostRuntimeSnapshot(serverId);
  const session = useSessionStore((state) => state.sessions[serverId]);
  const workspace = session?.workspaces.get(workspaceId);
  const comparisonTarget = useMemo(
    () =>
      workspace?.projectId
        ? {
            workspace,
            scope: {
              serverId,
              workspaceId: workspace.id,
              projectId: workspace.projectId,
              cwd: workspace.workspaceDirectory,
            },
          }
        : null,
    [serverId, workspace],
  );
  const allowed = comparisonAccess({
    connected: runtime?.connectionStatus === "online" && !runtime.authFailureReason,
    workspacePresent: Boolean(workspace && !workspace.archivingAt),
    projectPresent: hasProject(workspace?.projectId, session?.projects),
    permissions: session?.serverInfo?.permissions,
    features: session?.serverInfo?.features,
  });
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(buildHostWorkspaceRoute(serverId, workspaceId));
  }, [router, serverId, workspaceId]);
  useEffect(() => {
    if (!focused || !allowed) return;
    return getHostRuntimeStore().acquireDirectoryDemand(serverId);
  }, [focused, allowed, serverId]);
  const title = useMemo(() => <ScreenTitle>{t("compareImplementations.title")}</ScreenTitle>, [t]);
  const action = useMemo(
    () => (
      <Button variant="ghost" size="sm" onPress={back}>
        {t("compareImplementations.back")}
      </Button>
    ),
    [back, t],
  );
  return (
    <View style={styles.root} testID="comparison-screen">
      <ScreenHeader left={title} right={action} />
      {allowed && comparisonTarget && runtime?.client ? (
        <ComparisonWorkspace
          key={JSON.stringify([
            serverId,
            comparisonTarget.scope.workspaceId,
            comparisonTarget.scope.projectId,
            comparisonTarget.scope.cwd,
            runtime.clientGeneration,
            runtime.connectionEpoch,
          ])}
          scope={comparisonTarget.scope}
          client={runtime.client}
          active={focused}
          label={`${session?.serverInfo?.hostname ?? serverId} · ${comparisonTarget.workspace.projectCustomName ?? comparisonTarget.workspace.projectDisplayName} · ${comparisonTarget.workspace.title ?? comparisonTarget.workspace.name}`}
        />
      ) : (
        <View style={styles.content}>
          <Text style={styles.note}>{t("compareImplementations.unavailable")}</Text>
        </View>
      )}
    </View>
  );
}

function ComparisonWorkspace({
  scope,
  client,
  active,
  label,
}: {
  scope: ComparisonScope;
  client: DaemonClient;
  active: boolean;
  label: string;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { settings } = useAppSettings();
  const enabled = settings.compareImplementationsEnabled === true;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A retained callback must lose authority even when unmounted while still focused.
  // Ports reject late RPC replies; the model retains their preassigned IDs as unknown.
  const isActive = useStableEvent(() => mounted.current && active);
  const isEnabled = useStableEvent(() => enabled);
  const [model] = useState(() =>
    openComparisonModel(scope, createComparisonPorts(scope, client, isActive, isEnabled)),
  );
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const { profiles } = useAgentProfiles(scope.serverId);
  const [selectedId, setSelectedId] = useState("");
  const selected = state.records.find((record) => record.id === selectedId) ?? state.records[0];
  const selectedDisplay = useMemo(
    () => (selected ? { label: selected.task.slice(0, 120) } : null),
    [selected],
  );
  const selectRecord = useCallback((id: string) => setSelectedId(id), []);
  useEffect(() => {
    if (active && !model.getState().loaded) void model.load();
  }, [active, model]);
  const changeTask = useCallback(
    (task: string) => model.setDraft({ ...model.getState().draft, task }),
    [model],
  );
  const changeProfile = useCallback(
    (side: 0 | 1, value: string) => {
      const draft = model.getState().draft;
      const profileIds: [string, string] = [...draft.profiles];
      profileIds[side] = value;
      model.setDraft({ ...draft, profiles: profileIds });
    },
    [model],
  );
  const start = useCallback(() => {
    const current = model.getState().draft.profiles;
    const first = profiles?.find((profile) => profile.id === current[0]);
    const second = profiles?.find((profile) => profile.id === current[1]);
    if (first && second) {
      setSelectedId("");
      void model.start([first, second]);
    }
  }, [model, profiles]);
  const useRun = useCallback(
    async (record: Comparison, side: 0 | 1) => {
      const confirmed = await confirmDialog({
        title: t("compareImplementations.useTitle", { side: side === 0 ? "A" : "B" }),
        message: t("compareImplementations.useMessage", { branch: record.targetBranch }),
        confirmLabel: t("compareImplementations.use"),
        cancelLabel: t("compareImplementations.cancel"),
      });
      if (confirmed) await model.use(record.id, side, true);
    },
    [model, t],
  );
  const archiveOther = useCallback(
    async (id: string) => {
      const confirmed = await confirmDialog({
        title: t("compareImplementations.archiveTitle"),
        message: t("compareImplementations.archiveMessage"),
        confirmLabel: t("compareImplementations.archive"),
        cancelLabel: t("compareImplementations.cancel"),
        destructive: true,
      });
      if (confirmed) await model.archiveOther(id, true);
    },
    [model, t],
  );
  const size = compact ? "md" : "sm";
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.text}>{label}</Text>
      {!enabled ? (
        <Text style={styles.note} testID="comparison-read-only">
          {t("compareImplementations.readOnly")}
        </Text>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {t("compareImplementations.operationError", { code: state.error })}
        </Text>
      ) : null}
      {!state.loaded ? (
        <Text style={styles.note}>{t("compareImplementations.loading")}</Text>
      ) : null}
      {enabled && state.loaded ? (
        <View style={styles.stack} testID="comparison-draft">
          <Field label={t("compareImplementations.task")}>
            <FormTextInput
              key="comparison-task"
              initialValue={state.draft.task}
              onChangeText={changeTask}
              placeholder={t("compareImplementations.taskPlaceholder")}
              accessibilityLabel={t("compareImplementations.task")}
              maxLength={32_000}
              multiline
              editable={!state.busy}
              size={size}
            />
          </Field>
          {([0, 1] as const).map((side) => (
            <ProfileField
              key={side}
              side={side}
              value={state.draft.profiles[side]}
              profiles={profiles ?? []}
              disabled={state.busy}
              onChange={changeProfile}
              size={size}
            />
          ))}
          {!profiles?.length ? (
            <Text style={styles.note}>{t("compareImplementations.noProfiles")}</Text>
          ) : null}
          <Text style={styles.note}>{t("compareImplementations.cleanBase")}</Text>
          <Text style={styles.note}>{t("compareImplementations.cost")}</Text>
          <Button
            testID="comparison-start"
            variant="default"
            size={size}
            disabled={
              state.busy ||
              !state.draft.task.trim() ||
              state.draft.profiles.some((id) => !profiles?.some((profile) => profile.id === id))
            }
            onPress={start}
          >
            {t("compareImplementations.start")}
          </Button>
        </View>
      ) : null}
      {state.loaded && !state.records.length ? (
        <Text style={styles.note}>{t("compareImplementations.empty")}</Text>
      ) : null}
      {state.records.length > 1 ? (
        <SelectField
          label={t("compareImplementations.savedEntry")}
          value={selected?.id ?? null}
          selectedDisplay={selectedDisplay}
          options={state.records.map((record) => ({
            id: record.id,
            value: record.id,
            label: record.task.slice(0, 120),
            description: record.createdAt,
          }))}
          onChange={selectRecord}
          placeholder={t("compareImplementations.savedEntry")}
          emptyText={t("compareImplementations.empty")}
          size={size}
        />
      ) : null}
      {(selected ? [selected] : []).map((record) => (
        <View style={styles.comparison} key={record.id} testID={`comparison-${record.id}`}>
          <Text style={styles.text}>{record.task}</Text>
          <Text style={styles.note}>
            {t(`compareImplementations.phases.${record.phase}`)} · {record.createdAt}
          </Text>
          <Text style={styles.note}>
            {t("compareImplementations.base", {
              head: record.baseHead.slice(0, 12),
              branch: record.targetBranch,
            })}
          </Text>
          {enabled ? <RefreshButton disabled={state.busy} record={record} model={model} /> : null}
          <Text style={styles.note}>
            {t(
              ["preparing", "integrating", "unknown"].includes(record.phase)
                ? "compareImplementations.recovery"
                : "compareImplementations.refreshFirst",
            )}
          </Text>
          <View style={compact ? styles.stack : styles.columns}>
            {([0, 1] as const).map((side) => (
              <ComparisonRunView
                key={side}
                scope={scope}
                run={record.runs[side]}
                record={record}
                side={side}
                active={active}
                enabled={enabled}
                busy={state.busy}
                model={model}
                onUse={useRun}
              />
            ))}
          </View>
          {enabled &&
          record.phase === "integrated" &&
          record.selected !== null &&
          record.runs[record.selected === 0 ? 1 : 0].status !== "archived" ? (
            <ArchiveButton id={record.id} disabled={state.busy} onArchive={archiveOther} />
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

function ProfileField({
  side,
  value,
  profiles,
  disabled,
  onChange,
  size,
}: {
  side: 0 | 1;
  value: string;
  profiles: import("@/agent-profiles").AgentProfile[];
  disabled: boolean;
  onChange(side: 0 | 1, value: string): void;
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const profile = profiles.find((item) => item.id === value);
  const selectedDisplay = useMemo(() => (profile ? { label: profile.name } : null), [profile]);
  const change = useCallback((next: string) => onChange(side, next), [side, onChange]);
  return (
    <SelectField
      label={t("compareImplementations.profile", { side: side === 0 ? "A" : "B" })}
      value={value}
      selectedDisplay={selectedDisplay}
      options={profiles.map((item) => ({
        id: item.id,
        value: item.id,
        label: item.name,
        description: [item.provider, item.model].filter(Boolean).join(" · "),
      }))}
      disabled={disabled}
      onChange={change}
      placeholder={t("compareImplementations.profilePlaceholder")}
      emptyText={t("compareImplementations.noProfiles")}
      size={size}
    />
  );
}

type Model = ReturnType<typeof openComparisonModel>;
function RefreshButton({
  record,
  model,
  disabled,
}: {
  record: Comparison;
  model: Model;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const refresh = useCallback(() => {
    void model.refresh(record.id);
  }, [model, record.id]);
  return (
    <Button size="sm" variant="outline" disabled={disabled} onPress={refresh}>
      {t("compareImplementations.refresh")}
    </Button>
  );
}
function ArchiveButton({
  id,
  disabled,
  onArchive,
}: {
  id: string;
  disabled: boolean;
  onArchive(id: string): Promise<void>;
}) {
  const { t } = useTranslation();
  const archive = useCallback(() => {
    void onArchive(id);
  }, [id, onArchive]);
  return (
    <Button size="sm" variant="outline" disabled={disabled} onPress={archive}>
      {t("compareImplementations.archive")}
    </Button>
  );
}

function ComparisonRunTestResult({
  scope,
  run,
  readable,
}: {
  scope: ComparisonScope;
  run: ComparisonRun;
  readable: boolean;
}) {
  const { t } = useTranslation();
  const evidence = useTestEvidenceStore((state) =>
    run.cwd
      ? state.records[
          testEvidenceKey({ serverId: scope.serverId, workspaceId: run.workspaceId, cwd: run.cwd })
        ]?.result
      : null,
  );
  if (!readable || !evidence) {
    return <Text style={styles.note}>{t("compareImplementations.noTests")}</Text>;
  }
  return (
    <Text style={styles.note}>
      {t("compareImplementations.historicalTests", {
        status: t(`compareImplementations.testStatuses.${evidence.status}`),
        time: evidence.finishedAt ?? evidence.startedAt,
      })}
    </Text>
  );
}

function ComparisonRunView({
  scope,
  run,
  record,
  side,
  active,
  enabled,
  busy,
  model,
  onUse,
}: {
  scope: ComparisonScope;
  run: ComparisonRun;
  record: Comparison;
  side: 0 | 1;
  active: boolean;
  enabled: boolean;
  busy: boolean;
  model: Model;
  onUse(record: Comparison, side: 0 | 1): Promise<void>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const compact = useIsCompactFormFactor();
  const { settings } = useAppSettings();
  const agent = useSessionStore((state) => state.sessions[scope.serverId]?.agents.get(run.agentId));
  const runWorkspace = useSessionStore((state) =>
    state.sessions[scope.serverId]?.workspaces.get(run.workspaceId),
  );
  const runReadable = Boolean(
    runWorkspace &&
    runWorkspace.projectId === scope.projectId &&
    runWorkspace.workspaceDirectory === run.cwd &&
    !runWorkspace.archivingAt,
  );
  const status =
    agent?.workspaceId === run.workspaceId && run.status !== "archived" ? agent.status : run.status;
  const open = useCallback(
    () =>
      router.push(
        ["pending", "prepared"].includes(run.status)
          ? buildHostWorkspaceRoute(scope.serverId, run.workspaceId)
          : buildHostAgentDetailRoute(scope.serverId, run.agentId, run.workspaceId),
      ),
    [router, scope.serverId, run.agentId, run.workspaceId, run.status],
  );
  const changes = useCallback(() => {
    if (!run.cwd || !runReadable) return;
    const workspaceKey = buildWorkspaceTabPersistenceKey({
      serverId: scope.serverId,
      workspaceId: run.workspaceId,
    });
    if (!workspaceKey) return;
    openWorkspaceChanges({
      workspaceKey,
      isCompact: compact,
      preferences: settings.openInSidePane,
    });
    router.push(buildHostWorkspaceRoute(scope.serverId, run.workspaceId));
  }, [
    router,
    run.cwd,
    run.workspaceId,
    runReadable,
    scope.serverId,
    compact,
    settings.openInSidePane,
  ]);
  const stop = useCallback(() => {
    void model.stop(record.id, side);
  }, [model, record.id, side]);
  const use = useCallback(() => {
    void onUse(record, side);
  }, [onUse, record, side]);
  return (
    <View style={styles.column} testID={`comparison-run-${side}`}>
      <Text style={styles.text}>
        {t("compareImplementations.approach", { side: side === 0 ? "A" : "B" })} ·{" "}
        {run.profile.name}
      </Text>
      <Text style={styles.note}>
        {[run.profile.provider, run.profile.model].filter(Boolean).join(" · ")} ·{" "}
        {t(
          agent?.pendingPermissions.length
            ? "compareImplementations.needsInput"
            : `compareImplementations.statuses.${status}`,
        )}
      </Text>
      <ComparisonRunTestResult scope={scope} run={run} readable={runReadable} />
      <View style={styles.actions}>
        <Button variant="outline" size="sm" disabled={run.status === "archived"} onPress={open}>
          {t("compareImplementations.openRun")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!runReadable || run.status === "archived"}
          onPress={changes}
        >
          {t("compareImplementations.changes")}
        </Button>
        {enabled ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !run.cwd || run.status === "archived"}
            onPress={stop}
          >
            {t("compareImplementations.stop")}
          </Button>
        ) : null}
        {enabled &&
        record.phase === "review" &&
        record.runs.every((item) => runSettled(item.status)) ? (
          <Button
            testID={`comparison-use-${side}`}
            variant="outline"
            size="sm"
            disabled={busy}
            onPress={use}
          >
            {t("compareImplementations.use")}
          </Button>
        ) : null}
      </View>
      {run.cwd && runReadable && run.status !== "archived" ? (
        <ComparisonDiff
          serverId={scope.serverId}
          cwd={run.cwd}
          baseHead={record.baseHead}
          active={active}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  content: { padding: theme.spacing[3], gap: theme.spacing[4] },
  stack: { gap: theme.spacing[3] },
  comparison: {
    gap: theme.spacing[3],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  columns: { flexDirection: "row", gap: theme.spacing[3], alignItems: "stretch" },
  column: { flex: 1, minWidth: 0, gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
