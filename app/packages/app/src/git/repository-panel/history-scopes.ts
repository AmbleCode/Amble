import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useHostFeature } from "@/runtime/host-features";
import type { RepositoryState } from "./state";

/** Whether this computer can draw the branch graph. */
export function useBranchGraphSupported(serverId: string): boolean {
  return useHostFeature(serverId, "sidebarStatsAndGitHistory");
}

export function useHistoryScopeOptions(graph: boolean) {
  const { t } = useTranslation();
  return useMemo(() => {
    const options: { value: RepositoryState["historyScope"]; label: string }[] = [
      { value: "recent", label: t("workspaceChrome.panels.repository.recent") },
      { value: "ahead", label: t("workspaceChrome.panels.repository.ahead") },
    ];
    if (graph) options.push({ value: "graph", label: t("builtInTools.branchGraph.title") });
    return options;
  }, [t, graph]);
}
