import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useBranchSwitcher } from "@/hooks/use-branch-switcher";
import { useToast } from "@/contexts/toast-context";
import { SearchField } from "@/components/ui/search-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { RepositoryState } from "./state";
import { RepositoryListHeader, RepositoryMessage, repositoryStyles as styles } from "./list-kit";

function branchMessageKey(connected: boolean, failed: boolean) {
  if (!connected) return "workspaceChrome.panels.repository.offline";
  if (failed) return "workspaceChrome.panels.repository.branchesError";
  return "workspaceChrome.panels.repository.loading";
}

export function RepositoryBranches({
  serverId,
  workspaceId,
  cwd,
  currentBranch,
  state,
  onStateChange,
}: {
  serverId: string;
  workspaceId: string;
  cwd: string;
  currentBranch: string | null;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const toast = useToast();
  const queryClient = useQueryClient();
  const { handleBranchSelect } = useBranchSwitcher({
    client,
    normalizedServerId: serverId,
    normalizedWorkspaceId: workspaceId,
    workspaceDirectory: cwd,
    currentBranchName: currentBranch,
    isGitCheckout: true,
    isConnected: connected && active,
    toast,
    queryClient,
  });
  const search = state.branchQuery.trim();
  const query = useFetchQuery({
    queryKey: ["repositoryBranches", serverId, cwd, search, currentBranch],
    queryFn: async () => {
      if (!client) throw new Error("Host disconnected");
      const result = await client.getBranchSuggestions({
        cwd,
        query: search || undefined,
        limit: 200,
      });
      if (result.error) throw new Error("REPOSITORY_BRANCHES_UNAVAILABLE");
      return { branches: result.branches ?? [], details: result.branchDetails ?? [] };
    },
    enabled: active && connected && Boolean(client),
    staleTimeMs: 15_000,
    dataShape: "list",
    retry: false,
  });
  const data = query.data;
  const branches = data
    ? [...data.branches].sort((left, right) => {
        if (left === currentBranch) return -1;
        if (right === currentBranch) return 1;
        const leftDate = data.details.find((item) => item.name === left)?.committerDate ?? 0;
        const rightDate = data.details.find((item) => item.name === right)?.committerDate ?? 0;
        return rightDate - leftDate;
      })
    : [];
  const { refetch } = query;
  const refresh = useCallback(() => {
    void refetch();
  }, [refetch]);
  const setSearch = useCallback(
    (branchQuery: string) => onStateChange({ ...state, branchQuery }),
    [onStateChange, state],
  );
  return (
    <View style={styles.container} testID="repository-branches">
      <RepositoryListHeader title={t("workspaceChrome.panels.repository.branches")}>
        <SearchField
          value={state.branchQuery}
          onChangeText={setSearch}
          placeholder={t("workspaceChrome.panels.repository.searchBranchesShort")}
          accessibilityLabel={t("workspaceChrome.panels.repository.searchBranches")}
          clearAccessibilityLabel={t("workspaceChrome.panels.repository.clearSearch")}
          style={styles.search}
          testID="repository-branch-search"
        />
      </RepositoryListHeader>
      {data ? (
        <ScrollView>
          {query.isError ? (
            <RepositoryMessage
              message={t("workspaceChrome.panels.repository.branchesError")}
              onRetry={connected ? refresh : undefined}
            />
          ) : null}
          {branches.map((branch) => {
            const detail = data.details.find((item) => item.name === branch);
            return (
              <RepositoryBranchRow
                key={branch}
                branch={branch}
                current={branch === currentBranch}
                disabled={!connected || branch === currentBranch}
                onSelect={handleBranchSelect}
              >
                <View style={styles.rowDetails}>
                  <Text style={styles.rowName} selectable>
                    {branch}
                  </Text>
                  {detail ? (
                    <View style={styles.controls}>
                      {detail.hasLocal ? (
                        <Text style={styles.muted}>
                          {t("workspaceChrome.panels.repository.local")}
                        </Text>
                      ) : null}
                      {detail.hasRemote ? (
                        <Text style={styles.muted}>
                          {t("workspaceChrome.panels.repository.remote")}
                        </Text>
                      ) : null}
                      {detail.localAhead !== undefined && detail.localBehind !== undefined ? (
                        <Text style={styles.muted}>
                          {t("workspaceChrome.panels.repository.branchSync", {
                            ahead: detail.localAhead,
                            behind: detail.localBehind,
                          })}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
                {branch === currentBranch ? (
                  <StatusBadge label={t("workspaceChrome.panels.repository.current")} />
                ) : null}
              </RepositoryBranchRow>
            );
          })}
          {data.branches.length === 0 ? (
            <RepositoryMessage message={t("workspaceChrome.panels.repository.noBranches")} />
          ) : null}
          <Text style={[styles.muted, styles.footer]}>
            {t("workspaceChrome.panels.repository.branchLimit")}
          </Text>
        </ScrollView>
      ) : (
        <RepositoryMessage
          message={t(branchMessageKey(connected, query.isError))}
          onRetry={query.isError && connected ? refresh : undefined}
        />
      )}
    </View>
  );
}

function RepositoryBranchRow({
  branch,
  current,
  disabled,
  onSelect,
  children,
}: {
  branch: string;
  current: boolean;
  disabled: boolean;
  onSelect: (branch: string) => void;
  children: React.ReactNode;
}) {
  const select = useCallback(() => onSelect(branch), [onSelect, branch]);
  const accessibilityState = useMemo(() => ({ selected: current, disabled }), [current, disabled]);
  return (
    <Pressable
      style={[styles.row, current && styles.currentRow]}
      testID={`repository-branch-${branch}`}
      accessibilityRole="button"
      accessibilityLabel={branch}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={select}
    >
      {children}
    </Pressable>
  );
}
