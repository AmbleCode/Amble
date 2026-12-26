import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { LayoutChangeEvent } from "react-native";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import ContainerIcon from "lucide-react-native/icons/container";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import type {
  ContainerAction,
  TemporaryContainerStatus,
} from "@getpaseo/protocol/temporary-containers";
import { SETTINGS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";
import { ContainerRow } from "./container-row";
import { ContainerToolsSheet, type ContainerToolView } from "./container-tools-sheet";
import { matchesContainerQuery } from "./container-status";
import { CreateContainerPanel } from "./create-panel";
import { createContainerInventoryModel, type ContainerInventoryState } from "./inventory-model";
import { createTemporaryContainersModel, type TemporaryContainersState } from "./model";
import {
  resolveContainersPageState,
  type ContainersTab,
  type ContainersListError,
} from "./page-state";

const DOCKER_SETUP_URL = "https://docs.docker.com/get-started/get-docker/";

function openDockerSetup() {
  void openExternalUrl(DOCKER_SETUP_URL).catch(console.error);
}

const ThemedContainerIcon = withUnistyles(ContainerIcon);
const ThemedRefresh = withUnistyles(RotateCw);

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const TAB_LABEL_KEYS: Record<ContainersTab, string> = {
  running: "settings.containers.tabs.running",
  temporary: "settings.containers.tabs.temporary",
};

const TAB_INFO_KEYS: Record<ContainersTab, string> = {
  running: "settings.containers.tabs.runningInfo",
  temporary: "settings.containers.tabs.temporaryInfo",
};

const LIST_ERROR_KEYS: Record<Exclude<ContainersListError, null>, string> = {
  running: "settings.containers.running.errorLoad",
  temporary: "settings.containers.temporary.errorRemove",
};

function ListNotice({ message, testID }: { message: string; testID: string }) {
  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowHint} testID={testID}>
          {message}
        </Text>
      </View>
    </View>
  );
}

function RuntimeBar({
  isConnected,
  runtime,
  isChecking,
  onRefresh,
}: {
  isConnected: boolean;
  runtime: { available: boolean; runtime: string | null; version: string | null } | null;
  isChecking: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  if (!isConnected) {
    return (
      <View style={[settingsStyles.card, styles.runtimeCard]} testID="containers-runtime-bar">
        <StatusBadge label={t("common.connectionStatus.offline")} />
      </View>
    );
  }
  if (runtime === null || isChecking) {
    return (
      <View style={[settingsStyles.card, styles.runtimeCard]} testID="containers-runtime-bar">
        <StatusBadge label={t("settings.containers.runtime.checking")} />
      </View>
    );
  }
  if (!runtime.available || !runtime.runtime) {
    return (
      <View
        style={[settingsStyles.card, styles.runtimeCard, styles.runtimeUnavailableCard]}
        testID="containers-runtime-bar"
      >
        <StatusBadge label={t("settings.containers.runtime.unavailable")} variant="warning" />
        <Text style={styles.runtimeHint}>
          {t("settings.containers.runtime.unavailableMessage")}
        </Text>
        <Text style={styles.runtimeHint}>
          {t("settings.containers.runtime.code", {
            code: SETTINGS_DIAGNOSTIC_CODES.CONTAINER_RUNTIME_UNAVAILABLE,
          })}
        </Text>
        <View style={styles.runtimeActions} testID="containers-runtime-actions">
          <Button
            variant="outline"
            size="md"
            onPress={onRefresh}
            style={styles.runtimeAction}
            textStyle={styles.runtimeActionText}
            testID="containers-check-again"
          >
            {t("settings.containers.runtime.checkAgain")}
          </Button>
          <Button
            variant="outline"
            size="md"
            onPress={openDockerSetup}
            style={styles.runtimeAction}
            textStyle={styles.runtimeActionText}
            testID="containers-setup-docker"
          >
            {t("settings.containers.runtime.setupDocker")}
          </Button>
        </View>
      </View>
    );
  }
  const engine = runtime.runtime.charAt(0).toUpperCase() + runtime.runtime.slice(1);
  return (
    <View style={[settingsStyles.card, styles.runtimeCard]} testID="containers-runtime-bar">
      <View style={styles.runtimeIdentity}>
        <ThemedContainerIcon size={ICON_SIZE.md} uniProps={mutedMapping} />
        <StatusBadge
          label={t("settings.containers.runtime.available", { runtime: engine })}
          variant="success"
        />
        {runtime.version ? (
          <Text style={styles.runtimeVersion}>v{runtime.version.replace(/^v/, "")}</Text>
        ) : null}
      </View>
    </View>
  );
}

function ContainersToolbar({
  tabOptions,
  activeTab,
  onTabChange,
  tabTitle,
  tabInfo,
  showSearch,
  query,
  onQueryChange,
  isRefreshing,
  onRefresh,
  inline,
}: {
  tabOptions: SegmentedControlOption<ContainersTab>[];
  activeTab: ContainersTab;
  onTabChange: (tab: ContainersTab) => void;
  tabTitle: string;
  tabInfo: string;
  showSearch: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  inline: boolean;
}) {
  const { t } = useTranslation();
  const refreshIcon = useMemo(
    () => <ThemedRefresh size={ICON_SIZE.sm} uniProps={mutedMapping} />,
    [],
  );
  return (
    <View style={inline ? styles.toolbar : styles.toolbarStacked} testID="containers-toolbar">
      <View style={styles.toolbarTabs}>
        {tabOptions.length > 0 ? (
          <SegmentedControl
            options={tabOptions}
            value={activeTab}
            onValueChange={onTabChange}
            size="sm"
            testID="containers-tabs"
          />
        ) : (
          <Text style={settingsStyles.sectionHeaderTitle}>{tabTitle}</Text>
        )}
        {isRefreshing ? <LoadingSpinner size="small" color={styles.runtimeHint.color} /> : null}
        <SettingsInfoTip title={tabTitle} info={tabInfo} testID="containers-tab-info" />
      </View>
      <View style={styles.toolbarActions}>
        {showSearch ? (
          <View style={styles.searchWrap}>
            <SearchField
              value={query}
              onChangeText={onQueryChange}
              placeholder={t("settings.containers.search.placeholder")}
              clearAccessibilityLabel={t("settings.containers.search.clear")}
              testID="containers-search"
              style={styles.searchField}
            />
          </View>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          leftIcon={refreshIcon}
          loading={isRefreshing}
          disabled={isRefreshing}
          onPress={onRefresh}
          testID="containers-refresh"
        >
          {t("settings.containers.refresh")}
        </Button>
      </View>
    </View>
  );
}

/** The read-only running list: every running container the computer reports. */
function RunningListBody({
  isConnected,
  runtimeUnavailable,
  inventory,
  visibleContainers,
  canManage,
  onAction,
  onOpenTool,
}: {
  isConnected: boolean;
  runtimeUnavailable: boolean;
  inventory: ContainerInventoryState;
  visibleContainers: TemporaryContainerStatus[];
  canManage: boolean;
  onAction: (container: TemporaryContainerStatus, action: ContainerAction) => void;
  onOpenTool: (container: TemporaryContainerStatus, tool: ContainerToolView) => void;
}) {
  const { t } = useTranslation();
  if (!isConnected) {
    return (
      <ListNotice
        message={t("settings.containers.running.offline")}
        testID="container-inventory-offline"
      />
    );
  }
  if (inventory.error === "denied") {
    return (
      <ListNotice
        message={t("settings.containers.running.errorDenied")}
        testID="container-inventory-denied"
      />
    );
  }
  if (inventory.error === "load") {
    return (
      <ListNotice
        message={t("settings.containers.running.errorLoad")}
        testID="container-inventory-error"
      />
    );
  }
  if (runtimeUnavailable) {
    return (
      <ListNotice
        message={t("settings.containers.running.errorUnavailable")}
        testID="container-inventory-unavailable"
      />
    );
  }
  if (inventory.phase === "loading" && inventory.containers.length === 0) {
    return (
      <ListNotice
        message={t("settings.containers.running.loading")}
        testID="container-inventory-loading"
      />
    );
  }
  if (inventory.containers.length === 0) {
    return (
      <ListNotice
        message={t("settings.containers.running.empty")}
        testID="container-inventory-empty"
      />
    );
  }
  if (visibleContainers.length === 0) {
    return (
      <ListNotice
        message={t("settings.containers.search.empty")}
        testID="containers-list-no-results"
      />
    );
  }
  return (
    <>
      {visibleContainers.map((container, index) => (
        <ContainerRow
          key={container.id}
          container={container}
          showBorder={index > 0}
          markTemporary
          isRemoving={inventory.actingContainerId === container.id}
          canManage={canManage}
          onAction={onAction}
          onOpenTool={onOpenTool}
        />
      ))}
    </>
  );
}

/** The Amble-owned temporary set, where removal is offered. */
function TemporaryListBody({
  isConnected,
  runtimeUnavailable,
  management,
  visibleContainers,
  onRequestRemove,
}: {
  isConnected: boolean;
  runtimeUnavailable: boolean;
  management: TemporaryContainersState;
  visibleContainers: TemporaryContainerStatus[];
  onRequestRemove: (container: TemporaryContainerStatus) => void;
}) {
  const { t } = useTranslation();
  if (!isConnected) {
    return (
      <ListNotice
        message={t("settings.containers.temporary.offline")}
        testID="temporary-containers-offline"
      />
    );
  }
  if (management.error === "load") {
    return (
      <ListNotice
        message={t("settings.containers.temporary.errorLoad")}
        testID="temporary-containers-error"
      />
    );
  }
  if (runtimeUnavailable) {
    return (
      <ListNotice
        message={t("settings.containers.temporary.errorUnavailable")}
        testID="temporary-containers-unavailable"
      />
    );
  }
  if (management.phase === "loading" && management.containers.length === 0) {
    return (
      <ListNotice
        message={t("settings.containers.list.loading")}
        testID="temporary-containers-loading"
      />
    );
  }
  if (management.containers.length === 0) {
    return (
      <ListNotice
        message={t("settings.containers.temporary.empty")}
        testID="temporary-containers-empty"
      />
    );
  }
  if (visibleContainers.length === 0) {
    return (
      <ListNotice
        message={t("settings.containers.search.empty")}
        testID="containers-list-no-results"
      />
    );
  }
  return (
    <>
      {visibleContainers.map((container, index) => (
        <ContainerRow
          key={container.id}
          container={container}
          showBorder={index > 0}
          markTemporary={false}
          isRemoving={management.removingContainerId === container.id}
          onRequestRemove={onRequestRemove}
        />
      ))}
    </>
  );
}

function tabOptionsFor(
  t: TFunction,
  input: { runningCount: number | null; temporaryCount: number | null },
): SegmentedControlOption<ContainersTab>[] {
  return [
    {
      value: "running",
      label:
        input.runningCount === null
          ? t(TAB_LABEL_KEYS.running)
          : `${t(TAB_LABEL_KEYS.running)} (${input.runningCount})`,
      testID: "containers-tab-running",
    },
    {
      value: "temporary",
      label:
        input.temporaryCount === null
          ? t(TAB_LABEL_KEYS.temporary)
          : `${t(TAB_LABEL_KEYS.temporary)} (${input.temporaryCount})`,
      testID: "containers-tab-temporary",
    },
  ];
}

/**
 * Containers on the selected computer. The host inventory and the Amble-owned
 * temporary set keep their existing state owners; this page composes them into one
 * screen: a single runtime bar, a scope choice, one list, and one creation panel.
 * Lifecycle actions appear only when the selected host advertises the management
 * capability; older hosts retain their running-only, read-only inventory.
 */
export function TemporaryContainersPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const temporarySupported = useHostFeature(serverId, "temporaryContainers");
  const inventorySupported = useHostFeature(serverId, "containerInventory");
  const containerManagementSupported = useHostFeature(serverId, "containerManagement");
  const isConnected = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId);

  const [managementModel] = useState(() => createTemporaryContainersModel());
  const management = useSyncExternalStore(
    managementModel.subscribe,
    managementModel.getState,
    managementModel.getState,
  );
  const [inventoryModel] = useState(() => createContainerInventoryModel());
  const inventory = useSyncExternalStore(
    inventoryModel.subscribe,
    inventoryModel.getState,
    inventoryModel.getState,
  );

  useEffect(() => {
    managementModel.connect(client);
    if (client) {
      void managementModel.refresh();
    }
  }, [client, managementModel]);

  useEffect(() => {
    inventoryModel.connect(client, containerManagementSupported ? "all" : "running");
    if (client && inventorySupported) {
      void inventoryModel.refresh();
    }
  }, [client, containerManagementSupported, inventoryModel, inventorySupported]);

  const [requestedTab, setRequestedTab] = useState<ContainersTab>("running");
  const [showUnavailableForm, setShowUnavailableForm] = useState(false);
  const toggleUnavailableForm = useCallback(() => setShowUnavailableForm((value) => !value), []);
  const unavailableFormState = useMemo(
    () => ({ expanded: showUnavailableForm }),
    [showUnavailableForm],
  );
  const activeTab: ContainersTab =
    requestedTab === "running" && !inventorySupported ? "temporary" : requestedTab;
  const [query, setQuery] = useState("");
  const [contentWidth, setContentWidth] = useState<number | null>(null);
  const [toolSelection, setToolSelection] = useState<{
    container: TemporaryContainerStatus;
    view: ContainerToolView;
  } | null>(null);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    setContentWidth((previous) => (previous === width ? previous : width));
  }, []);

  const activeContainers = activeTab === "running" ? inventory.containers : management.containers;
  const visibleContainers = useMemo(
    () => activeContainers.filter((container) => matchesContainerQuery(container, query)),
    [activeContainers, query],
  );

  const handleRefresh = useCallback(() => {
    void managementModel.refresh();
    if (inventorySupported) {
      void inventoryModel.refresh();
    }
  }, [inventoryModel, inventorySupported, managementModel]);

  const handleCreate = useCallback(() => {
    void managementModel.create();
  }, [managementModel]);

  const handleRequestRemove = useCallback(
    (container: TemporaryContainerStatus) => {
      void confirmDialog({
        title: t("settings.containers.remove.confirmTitle"),
        message: t("settings.containers.remove.confirmMessage", { name: container.name }),
        confirmLabel: t("settings.containers.remove.action"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      })
        .then((confirmed) => {
          if (confirmed) {
            void managementModel.remove(container.id);
          }
          return undefined;
        })
        .catch((error) => {
          console.error("[Containers] Failed to open the remove confirmation", error);
          return undefined;
        });
    },
    [managementModel, t],
  );

  const handleContainerAction = useCallback(
    (container: TemporaryContainerStatus, action: ContainerAction) => {
      const perform = () => void inventoryModel.act(container.id, action);
      if (action !== "remove") {
        perform();
        return;
      }
      void confirmDialog({
        title: t("settings.containers.remove.confirmTitle"),
        message: t("settings.containers.remove.confirmMessage", { name: container.name }),
        confirmLabel: t("settings.containers.remove.action"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      })
        .then((confirmed) => {
          if (confirmed) perform();
          return undefined;
        })
        .catch((error) => {
          console.error("[Containers] Failed to open the remove confirmation", error);
          return undefined;
        });
    },
    [inventoryModel, t],
  );

  const handleOpenTool = useCallback(
    (container: TemporaryContainerStatus, view: ContainerToolView) => {
      setToolSelection({ container, view });
    },
    [],
  );
  const handleCloseTool = useCallback(() => setToolSelection(null), []);
  const handleRunTool = useCallback(
    (input: Parameters<NonNullable<typeof client>["useContainerTool"]>[0]) => {
      if (!client) return Promise.reject(new Error("Host is disconnected"));
      return client.useContainerTool(input);
    },
    [client],
  );

  if (!temporarySupported) return null;

  const pageState = resolveContainersPageState({
    management,
    inventory,
    inventorySupported,
    isConnected,
    activeTab,
    activeCount: activeContainers.length,
    hasQuery: query.trim().length > 0,
    contentWidth,
    isCompact,
  });
  const tabTitle = t(TAB_LABEL_KEYS[activeTab]);
  const tabInfo = t(TAB_INFO_KEYS[activeTab]);
  const listError = pageState.listError === null ? null : t(LIST_ERROR_KEYS[pageState.listError]);
  const refreshingPhase = activeTab === "running" ? inventory.phase : management.phase;
  const isRefreshing = refreshingPhase === "loading";
  const tabOptions = inventorySupported
    ? tabOptionsFor(t, pageState)
    : ([] as SegmentedControlOption<ContainersTab>[]);

  const listCard = (
    <View style={settingsStyles.card} testID={`containers-list-${activeTab}`}>
      {activeTab === "running" ? (
        <RunningListBody
          isConnected={isConnected}
          runtimeUnavailable={pageState.runtimeUnavailable}
          inventory={inventory}
          visibleContainers={visibleContainers}
          canManage={containerManagementSupported}
          onAction={handleContainerAction}
          onOpenTool={handleOpenTool}
        />
      ) : (
        <TemporaryListBody
          isConnected={isConnected}
          runtimeUnavailable={pageState.runtimeUnavailable}
          management={management}
          visibleContainers={visibleContainers}
          onRequestRemove={handleRequestRemove}
        />
      )}
    </View>
  );

  const listColumn = (
    <View style={styles.listColumn}>
      {listError ? (
        <Text
          accessibilityRole="alert"
          style={styles.listError}
          testID="temporary-containers-list-error"
        >
          {listError}
        </Text>
      ) : null}
      {activeTab === "running" && inventory.actionError ? (
        <Text accessibilityRole="alert" style={styles.listError} testID="container-action-error">
          {t("settings.containers.manage.error")}
        </Text>
      ) : null}
      <ContainersToolbar
        tabOptions={tabOptions}
        activeTab={activeTab}
        onTabChange={setRequestedTab}
        tabTitle={tabTitle}
        tabInfo={tabInfo}
        showSearch={pageState.showSearch}
        query={query}
        onQueryChange={setQuery}
        isRefreshing={isRefreshing}
        onRefresh={handleRefresh}
        inline={pageState.useInlineToolbar}
      />
      {listCard}
    </View>
  );

  const panelColumn = (
    <View style={pageState.useSplitLayout ? styles.panelColumn : undefined}>
      <CreateContainerPanel
        state={management}
        isConnected={isConnected}
        canCreate={pageState.canCreate}
        onImageChange={managementModel.setImage}
        onNameChange={managementModel.setName}
        onTtlSelect={managementModel.setTtlMinutes}
        onCreate={handleCreate}
      />
    </View>
  );

  return (
    <View testID="containers-page" onLayout={handleLayout}>
      <RuntimeBar
        isConnected={isConnected}
        runtime={pageState.runtime}
        isChecking={pageState.runtimeChecking}
        onRefresh={handleRefresh}
      />
      {pageState.runtimeUnavailable ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={toggleUnavailableForm}
          accessibilityState={unavailableFormState}
          testID="containers-form-disclosure"
        >
          {showUnavailableForm ? "Hide create form" : "Show create form"}
        </Button>
      ) : null}
      <ContainerToolsSheet
        key={toolSelection?.container.id ?? "closed"}
        container={toolSelection?.container ?? null}
        initialView={toolSelection?.view ?? "logs"}
        visible={toolSelection !== null}
        onClose={handleCloseTool}
        runTool={handleRunTool}
      />
      {pageState.useSplitLayout ? (
        <View style={styles.splitRow} testID="containers-split-row">
          {listColumn}
          {!pageState.runtimeUnavailable || showUnavailableForm ? panelColumn : null}
        </View>
      ) : (
        <>
          {listColumn}
          {!pageState.runtimeUnavailable || showUnavailableForm ? panelColumn : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  runtimeCard: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    marginBottom: theme.spacing[6],
  },
  // A column that also wraps lets native layout start a second column to the right, which the
  // card's overflow clip hides; stack the content and wrap only the action row.
  runtimeUnavailableCard: {
    flexDirection: "column",
    flexWrap: "nowrap",
    alignItems: "flex-start",
  },
  runtimeActions: {
    alignSelf: "stretch",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  // Let a long or enlarged label wrap inside the button rather than push it past the card edge.
  runtimeAction: { flexShrink: 1, maxWidth: "100%" },
  runtimeActionText: { flexShrink: 1, textAlign: "center" },
  runtimeIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  runtimeVersion: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  runtimeHint: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  splitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[6],
  },
  listColumn: {
    flex: 1,
    minWidth: 0,
  },
  panelColumn: {
    width: 300,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[3],
    marginBottom: theme.spacing[3],
    marginLeft: theme.spacing[1],
  },
  toolbarStacked: {
    gap: theme.spacing[3],
    marginBottom: theme.spacing[3],
    marginLeft: theme.spacing[1],
  },
  toolbarTabs: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
    minWidth: 0,
  },
  toolbarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
    minWidth: 0,
  },
  searchWrap: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 150,
    minWidth: 120,
    maxWidth: 240,
  },
  searchField: {
    maxWidth: "100%",
  },
  listError: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
    marginLeft: theme.spacing[1],
    marginBottom: theme.spacing[2],
  },
}));
