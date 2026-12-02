import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import * as rpc from "../shared/contracts";
import type { PanelDraft } from "./state";
import type { HistorySelection } from "./data-views";

const defaults = {
  retry: false as const,
  refetchOnWindowFocus: false as const,
  refetchOnReconnect: false as const,
  staleTime: Infinity,
};
const noRuns: string[] = [];
export function useTracking({
  layout,
  workspaceId,
  projectId,
  revision,
  queryKey,
  draft,
  update,
}: {
  layout: { visible?: boolean };
  workspaceId: string;
  projectId: string;
  revision: string;
  queryKey: string[];
  draft: PanelDraft;
  update(patch: Partial<PanelDraft>): void;
}) {
  const experimentsRpc = useRpc(rpc.listExperiments),
    runsRpc = useRpc(rpc.listRuns),
    compareRpc = useRpc(rpc.compareRuns),
    historyRpc = useRpc(rpc.metricHistory);
  const [experimentPage, setExperimentPage] = useState<string | undefined>();
  const [runPage, setRunPage] = useState<string | undefined>();
  const [history, setHistory] = useState<HistorySelection | null>(null);
  const scope = { workspaceId, projectId, revision };
  const enabled = layout.visible !== false;
  const experiments = useQuery({
    ...defaults,
    queryKey: [...queryKey, "experiments", experimentPage],
    queryFn: () => experimentsRpc({ ...scope, pageToken: experimentPage }),
    enabled,
  });
  const runs = useQuery({
    ...defaults,
    queryKey: [...queryKey, "runs", draft.experimentId, runPage],
    queryFn: () => runsRpc({ ...scope, experimentId: draft.experimentId, pageToken: runPage }),
    enabled: enabled && Boolean(draft.experimentId),
  });
  const selected = draft.selected[draft.experimentId] ?? noRuns;
  const comparison = useQuery({
    ...defaults,
    queryKey: [...queryKey, "comparison", draft.experimentId, selected],
    queryFn: () => compareRpc({ ...scope, experimentId: draft.experimentId, runIds: selected }),
    enabled: enabled && selected.length > 0,
  });
  const points = useQuery({
    ...defaults,
    queryKey: [...queryKey, "history", draft.experimentId, history],
    queryFn: () =>
      historyRpc({
        ...scope,
        experimentId: draft.experimentId,
        runId: history!.runId,
        metricKey: history!.key,
        pageToken: history!.page,
      }),
    enabled: enabled && Boolean(history),
  });
  const chooseExperiment = useCallback(
    (id: string, name: string) => {
      update({ experimentId: id, experimentName: name });
      setRunPage(undefined);
      setHistory(null);
    },
    [update],
  );
  const chooseRun = useCallback(
    (id: string) => {
      update({
        selected: {
          ...draft.selected,
          [draft.experimentId]: selected.includes(id)
            ? selected.filter((r) => r !== id)
            : [...selected, id],
        },
      });
      setHistory(null);
    },
    [draft, selected, update],
  );
  const clear = useCallback(() => {
    update({ selected: { ...draft.selected, [draft.experimentId]: [] } });
    setHistory(null);
  }, [draft, update]);
  const resetExperiment = useCallback(() => {
    update({ experimentId: "", experimentName: "" });
    setRunPage(undefined);
    setHistory(null);
  }, [update]);
  const chooseHistory = useCallback((runId: string, key: string) => setHistory({ runId, key }), []);
  const historyPage = useCallback(
    (page?: string) => setHistory((current) => (current ? { ...current, page } : null)),
    [],
  );
  const refreshExperiments = experiments.refetch,
    refreshRuns = runs.refetch,
    refreshComparison = comparison.refetch,
    refreshPoints = points.refetch;
  const refresh = useCallback(() => {
    void refreshExperiments();
    if (draft.experimentId) void refreshRuns();
    if (selected.length) void refreshComparison();
    if (history) void refreshPoints();
  }, [
    refreshExperiments,
    refreshRuns,
    refreshComparison,
    refreshPoints,
    draft.experimentId,
    selected.length,
    history,
  ]);
  return {
    experiments,
    runs,
    comparison,
    points,
    experimentPage,
    runPage,
    history,
    selected,
    busy: experiments.isFetching || runs.isFetching || comparison.isFetching || points.isFetching,
    error: experiments.error || runs.error || comparison.error || points.error,
    refresh,
    chooseExperiment,
    chooseRun,
    clear,
    resetExperiment,
    setExperimentPage,
    setRunPage,
    chooseHistory,
    historyPage,
  };
}
