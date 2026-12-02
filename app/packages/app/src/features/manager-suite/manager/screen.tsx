import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { HostPicker } from "@/components/hosts/host-picker";
import { SidebarMenuToggle } from "@/components/headers/sidebar-menu-toggle";
import { ScreenHeader } from "@/components/headers/screen-header";
import { ScreenTitle } from "@/components/headers/screen-title";
import { useHosts } from "@/runtime/host-runtime";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  useWorkspaceLayoutStore,
  useWorkspaceLayoutStoreHydrated,
} from "@/stores/workspace-layout-store";
import { prepareWorkspaceTab } from "@/utils/prepare-workspace-tab";
import { hostDisplayName } from "@/types/host-connection";
import { ManagerWorkspaceProvider } from "./composer";
import { ManagerTasksTeams } from "./tasks-teams";
import { useManagerContextRoute } from "./use-context-route";
import { managerStyles as styles } from "./styles";
import { managerStatusKey } from "./presentation";

export function ManagerScreen({
  serverId,
  renderWorkspace,
  requestedContextId,
}: {
  serverId: string;
  renderWorkspace(serverId: string, workspaceId: string): ReactNode;
  requestedContextId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const hosts = useHosts();
  const compact = useIsCompactFormFactor();
  const focused = useIsFocused();
  const [disclosure, setDisclosure] = useState(false);
  const [picker, setPicker] = useState(false);
  const pickerAnchor = useRef<View | null>(null);
  const selectHost = useCallback(
    (selected: string) => router.push(`/h/${encodeURIComponent(selected)}/manager`),
    [router],
  );
  const openPicker = useCallback(() => setPicker(true), []);
  const openDisclosure = useCallback(() => setDisclosure(true), []);
  const closeDisclosure = useCallback(() => setDisclosure(false), []);
  const contextClosed = useCallback(() => {
    setDisclosure(false);
    router.replace(`/h/${encodeURIComponent(serverId)}/manager`);
  }, [router, serverId]);
  const contextReady = useCallback(() => {
    if (compact) setDisclosure(true);
  }, [compact]);
  const { model, state, contextAllowed, contextError, acceptedContext, closeRequestedContext } =
    useManagerContextRoute({
      serverId,
      requestedContextId,
      focused,
      onContextReady: contextReady,
      onContextClose: contextClosed,
    });
  const retry = useCallback(() => {
    void model.refresh();
  }, [model]);
  const header = useMemo(() => ({ title: t("manager.tasksTeams") }), [t]);
  const contentStyle = useMemo(() => ({ padding: 0 }), []);
  const hydrated = useWorkspaceLayoutStoreHydrated();
  const [preparedManagerId, setPreparedManagerId] = useState<string | null>(null);
  const manager = state.snapshot?.manager;
  const managerId = manager?.id;
  const managerAgentId = manager?.agentId;
  const managerWorkspaceId = manager?.workspaceId;
  useEffect(() => {
    if (
      !focused ||
      !contextAllowed ||
      !managerId ||
      !managerAgentId ||
      !managerWorkspaceId ||
      !hydrated ||
      state.status !== "ready"
    )
      return;
    prepareWorkspaceTab(
      {
        serverId,
        workspaceId: managerWorkspaceId,
        target: { kind: "agent", agentId: managerAgentId },
        pin: true,
      },
      { openTab: (input) => useWorkspaceLayoutStore.getState().openTab(input) },
    );
    setPreparedManagerId(managerId);
  }, [
    contextAllowed,
    focused,
    hydrated,
    managerId,
    managerAgentId,
    managerWorkspaceId,
    serverId,
    state.status,
  ]);
  const host = hosts.find((entry) => entry.serverId === serverId);
  const headerLeft = useMemo(
    () => (
      <>
        <SidebarMenuToggle />
        <ScreenTitle>{t("manager.title")}</ScreenTitle>
        {!compact ? <Text style={styles.muted}>{t("manager.hostScope")}</Text> : null}
      </>
    ),
    [compact, t],
  );
  const computerPicker = useMemo(
    () => (
      <HostPicker
        hosts={hosts}
        value={serverId}
        onSelect={selectHost}
        open={picker}
        onOpenChange={setPicker}
        anchorRef={pickerAnchor}
      >
        <View ref={pickerAnchor} collapsable={false}>
          <Button size={compact ? "md" : "sm"} variant="outline" onPress={openPicker}>
            {host ? hostDisplayName(host) : t("manager.chooseComputer")}
          </Button>
        </View>
      </HostPicker>
    ),
    [compact, host, hosts, openPicker, picker, selectHost, serverId, t],
  );
  const headerRight = useMemo(
    () => (
      <>
        {!compact ? computerPicker : null}
        {compact ? (
          <Button variant="outline" onPress={openDisclosure}>
            {t("manager.tasksTeams")}
          </Button>
        ) : null}
      </>
    ),
    [compact, computerPicker, openDisclosure, t],
  );
  return (
    <ManagerWorkspaceProvider serverId={serverId} model={model}>
      <View style={styles.root} testID="manager-screen">
        <ScreenHeader left={headerLeft} right={headerRight} />
        {contextError || !contextAllowed ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t("manager.noProjectContext")}
          </Text>
        ) : null}
        {compact ? (
          <View style={styles.chrome}>
            {computerPicker}
            <Text style={styles.muted}>{t("manager.hostScope")}</Text>
          </View>
        ) : null}
        <View style={styles.split}>
          <View style={styles.root}>
            {contextAllowed &&
            manager &&
            preparedManagerId === manager.id &&
            state.status !== "denied" &&
            hydrated ? (
              renderWorkspace(serverId, manager.workspaceId)
            ) : (
              <View style={styles.panel}>
                <Text style={styles.body}>{t(managerStatusKey(state.status))}</Text>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={Boolean(state.pending)}
                  onPress={retry}
                >
                  {t("manager.retry")}
                </Button>
              </View>
            )}
          </View>
          {!compact && contextAllowed ? (
            <View style={styles.widePanel}>
              <ManagerTasksTeams
                serverId={serverId}
                model={model}
                requestedContext={acceptedContext}
                onRequestedContextClose={closeRequestedContext}
              />
            </View>
          ) : null}
        </View>
        <AdaptiveModalSheet
          visible={compact && disclosure && contextAllowed}
          onClose={closeDisclosure}
          header={header}
          contentStyle={contentStyle}
        >
          {contextAllowed ? (
            <ManagerTasksTeams
              showTitle={false}
              serverId={serverId}
              model={model}
              requestedContext={acceptedContext}
              onRequestedContextClose={closeRequestedContext}
            />
          ) : null}
        </AdaptiveModalSheet>
      </View>
    </ManagerWorkspaceProvider>
  );
}
