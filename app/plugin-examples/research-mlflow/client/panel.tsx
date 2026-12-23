import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc, useWorkspace, type PluginWorkspacePanelProps } from "@amble/plugin/client";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import * as rpc from "../shared/contracts";
import { type PanelState, type PanelDraft } from "./state";
import { Action, useStyles } from "./controls";
import { ConnectionDetails, ConnectionForm } from "./connection";
import { Comparison, Experiments, History, Runs } from "./data-views";
import { useTracking } from "./use-tracking";

export function ExperimentsPanel(props: PluginWorkspacePanelProps & { state: PanelState }) {
  const workspace = useWorkspace(props.workspaceId, (w) => ({
    projectId: w.projectId,
    name: w.name,
    archivingAt: w.archivingAt,
  }));
  const styles = useStyles(props.theme);
  if (!workspace?.projectId || workspace.archivingAt)
    return <Text style={styles.text}>MLFLOW_SCOPE_DENIED: Select an active workspace.</Text>;
  const scopeKey = JSON.stringify([props.host.id, workspace.projectId, props.workspaceId]);
  return (
    <SelectedPanel
      key={scopeKey}
      {...props}
      projectId={workspace.projectId}
      name={workspace.name}
      scopeKey={scopeKey}
    />
  );
}

function SelectedPanel(
  props: PluginWorkspacePanelProps & {
    state: PanelState;
    projectId: string;
    name: string;
    scopeKey: string;
  },
) {
  const { theme, host, layout, workspaceId, projectId, name, scopeKey, state } = props;
  const styles = useStyles(theme, layout.compact);
  const getSnapshot = useCallback(() => state.get(scopeKey), [state, scopeKey]);
  const draft = useSyncExternalStore(state.subscribe, getSnapshot, getSnapshot);
  const update = useCallback(
    (patch: Partial<PanelDraft>) => state.update(scopeKey, patch),
    [state, scopeKey],
  );
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const cache = useQueryClient();
  const getStatus = useRpc(rpc.getStatus),
    configure = useRpc(rpc.configure),
    disconnect = useRpc(rpc.disconnect);
  const scope = { workspaceId, projectId };
  const queryKey = useMemo(
    () => ["research-mlflow", host.id, projectId, workspaceId],
    [host.id, projectId, workspaceId],
  );
  const statusKey = useMemo(() => [...queryKey, "status"], [queryKey]);
  const visible = layout.visible !== false;
  const status = useQuery({
    queryKey: statusKey,
    queryFn: () => getStatus(scope),
    enabled: visible,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const connection = !status.isError ? status.data?.connection : undefined;
  const mutation = useMutation({
    mutationFn: (kind: "configure" | "disconnect") =>
      kind === "configure"
        ? configure({ ...scope, origin: draft.origin, token })
        : disconnect({ ...scope, revision: connection!.revision }),
    onSuccess: (result) => {
      cache.removeQueries({ queryKey: [...queryKey, "data"] });
      cache.setQueryData(statusKey, result);
      setToken("");
      setEditing(false);
      update({ experimentId: "", experimentName: "", selected: {} });
    },
  });
  const changeOrigin = useCallback((origin: string) => update({ origin }), [update]);
  const edit = useCallback(() => {
    if (!draft.origin && connection) update({ origin: connection.origin });
    setEditing(true);
  }, [draft.origin, connection, update]);
  const mutate = mutation.mutate;
  const save = useCallback(() => mutate("configure"), [mutate]);
  const remove = useCallback(() => mutate("disconnect"), [mutate]);
  const refetch = status.refetch,
    reset = mutation.reset;
  const refresh = useCallback(() => {
    reset();
    void refetch();
  }, [reset, refetch]);
  const dataKey = useMemo(
    () => [...queryKey, "data", connection?.revision ?? "disconnected"],
    [queryKey, connection?.revision],
  );
  const busy = status.isFetching || mutation.isPending;
  const showForm = !connection || editing;
  const showEmpty = status.isSuccess && !connection;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={styles.screen}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.title}>Experiments</Text>
      <Text style={styles.detail}>
        {host.label} · {name}
      </Text>
      <Text style={styles.detail}>
        Read an existing MLflow tracking server. Agents, apps and training keep their own
        lifecycles.
      </Text>
      {status.isFetching ? <Text style={styles.detail}>Checking connection…</Text> : null}
      {status.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          MLFLOW_ACCESS: Cannot read this workspace connection. Check Owner access and host
          availability, then refresh or reconfigure a moved workspace.
        </Text>
      ) : null}
      {mutation.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          MLFLOW_CONNECTION: Connection change failed. Use an HTTPS origin or loopback HTTP without
          a path, check Owner access, then refresh before retrying.
        </Text>
      ) : null}
      {showEmpty ? <Text style={styles.text}>No tracking server connected.</Text> : null}
      {connection ? (
        <ConnectionDetails
          connection={connection}
          busy={busy}
          onEdit={edit}
          onDisconnect={remove}
          styles={styles}
        />
      ) : null}
      {showForm ? (
        <ConnectionForm
          origin={draft.origin}
          token={token}
          onOrigin={changeOrigin}
          onToken={setToken}
          onSave={save}
          busy={busy || !visible}
          saving={mutation.isPending}
          hostLabel={host.label}
          styles={styles}
          theme={theme}
        />
      ) : null}
      <Action
        styles={styles}
        label="Refresh connection"
        disabled={busy || !visible}
        onPress={refresh}
      />
      {connection && !mutation.isError ? (
        <TrackingData
          key={connection.revision}
          {...props}
          revision={connection.revision}
          queryKey={dataKey}
          draft={draft}
          update={update}
        />
      ) : null}
    </ScrollView>
  );
}

interface TrackingProps extends Omit<PluginWorkspacePanelProps, "revision"> {
  projectId: string;
  revision: string;
  queryKey: string[];
  draft: PanelDraft;
  update(patch: Partial<PanelDraft>): void;
}
function TrackingData(props: TrackingProps) {
  const { theme, layout, draft } = props;
  const styles = useStyles(theme, layout.compact);
  const data = useTracking(props);
  const {
    experiments,
    runs,
    comparison,
    points,
    experimentPage,
    runPage,
    history,
    selected,
    busy,
    error,
    refresh,
    chooseExperiment,
    chooseRun,
    clear,
    resetExperiment,
    setExperimentPage,
    setRunPage,
    chooseHistory,
    historyPage,
  } = data;
  if (error)
    return (
      <View style={styles.group}>
        <Action
          styles={styles}
          label="Refresh tracking data"
          disabled={busy || layout.visible === false}
          onPress={refresh}
        />
        <Text accessibilityRole="alert" style={styles.error}>
          MLFLOW_READ: Tracking data is unavailable. Check server credentials, workspace access and
          connection settings, then refresh. Responses over 2 MiB or the item limits are rejected.
        </Text>
        {selected.length ? (
          <Action styles={styles} label="Clear comparison" disabled={busy} onPress={clear} />
        ) : null}
        {draft.experimentId ? (
          <Action
            styles={styles}
            label="Choose another experiment"
            disabled={busy}
            onPress={resetExperiment}
          />
        ) : null}
      </View>
    );
  return (
    <View style={styles.group}>
      <Action
        styles={styles}
        label={busy ? "Refreshing tracking data…" : "Refresh tracking data"}
        disabled={busy || layout.visible === false}
        onPress={refresh}
      />
      <Experiments
        items={experiments.data?.experiments}
        page={experimentPage}
        next={experiments.data?.nextPageToken}
        selected={draft.experimentId}
        busy={busy}
        styles={styles}
        onChoose={chooseExperiment}
        onPage={setExperimentPage}
      />
      {draft.experimentId ? (
        <>
          <Runs
            items={runs.data?.runs}
            name={draft.experimentName}
            page={runPage}
            next={runs.data?.nextPageToken}
            selected={selected}
            busy={busy}
            styles={styles}
            onChoose={chooseRun}
            onPage={setRunPage}
            onClear={clear}
          />
          {comparison.data && selected.length ? (
            <Comparison
              runs={comparison.data.runs}
              compact={layout.compact}
              styles={styles}
              onHistory={chooseHistory}
            />
          ) : null}
          {history && points.data ? (
            <History
              selection={history}
              metrics={points.data.metrics}
              next={points.data.nextPageToken}
              busy={busy}
              styles={styles}
              onPage={historyPage}
            />
          ) : null}
        </>
      ) : (
        <Text style={styles.detail}>Choose an experiment to browse its runs.</Text>
      )}
    </View>
  );
}
