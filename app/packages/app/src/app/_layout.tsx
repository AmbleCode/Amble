// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AppLockGate } from "@/features/safety/app-lock";
import { ChatMediaViewerHost } from "@/features/file-previews/chat-media-viewer";
import { LiveReplyTracker } from "@/features/mobile-viewer/live-reply";
import { useHardwareKeyboardPresent } from "@/keyboard";
import { isHostLinkCancelled } from "@/runtime/host-confirmation";
import { startConnectionRecovery } from "@/features/host-presence/connection-recovery";
import { PetOverlayRoot, isPetOverlayWindow } from "@/features/agent-session/bots/shell/index";
import { WorkOnThisComputerIndicator } from "@/features/work-on-this-computer";
import {
  FloatingLiveCardHost,
  FloatingLiveCardOverlayRoot,
  isFloatingLiveCardWindow,
} from "@/features/agent-session/bots/floating-live-card";
import {
  isQuickAskWindow,
  QuickAskListener,
  QuickAskWindow,
} from "@/features/navigation/desktop-background";
import {
  isScreenAskPickerWindow,
  ScreenAskPickerWindow,
} from "@/features/navigation/screen-ask-model/picker-window";
import { StudioRootAdapter } from "@/features/app-development/vscode-studio/composition/root-adapter/index";
import { LaunchScreen, useNativeSplashLaunchCommit } from "@/native-splash";
import {
  WindowLayoutActionsHost,
  WindowLayoutSurface,
  WindowLayoutDivisionGap,
} from "@/window-layout";
import { ViewportProvider } from "@/shell-layout/viewport-provider";
import { resolveWorkspaceLayoutMode } from "@/shell-layout/layout-mode";
import {
  mobilePanelTargetToShellOverlay,
  ShellLayoutProvider,
  useShellLayout,
} from "@/shell-layout/provider";
import { RegionSlot } from "@/shell-layout/region-slot";
import type { ShellIntent } from "@/shell-layout/types";
import { AddHostProvider, AddHostFlowHost } from "@/hosts/add-host";
import { HostRefusalSheetHost } from "@/hosts/host-refusal-sheet";
import { useActiveWorkspaceExplorerIntent } from "@/shell-layout/use-active-workspace-explorer-intent";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useUsageInSidebar } from "@/usage";
import { ComposerEditingSessionsProvider } from "@/composer/editing-session";
import { SheetHostScope } from "@/components/ui/isolated-bottom-sheet-modal";
import "@/styles/unistyles";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalProvider } from "@gorhom/portal";
import { LucideProvider } from "lucide-react-native/context";
import * as Linking from "expo-linking";
import { Stack, useNavigationContainerRef, usePathname, useRouter, type Href } from "expo-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Alert, AppState, View } from "react-native";
import { i18n } from "@/i18n/i18next";
import { pairingErrorMessage } from "@/utils/pairing-error";
import { GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { AppearanceProvider, useContributedThemes } from "@/appearance/provider";
import { resolveWindowChromeAppearance } from "@/appearance/theme-catalog";
import { AppBackgroundLayer } from "@/features/navigation/app-background/layer";
import { CommandCenter } from "@/command-center/command-center";
import { WorkspaceSwitcherHud } from "@/workspace-switcher";
import { CommandCenterRootActions } from "@/command-center/root-registration";
import { CommandCenterProvider } from "@/command-center/provider";
import { CommandCenterWorkspaceActions } from "@/command-center/workspace-registration";
import { PluginCommandCenterActions } from "@/plugins/command-center/registration";
import { PluginShortcuts, pluginActionOwnerOrder } from "@/plugins/shortcuts";
import { pluginRegistry } from "@/plugins/registry";
import { AddProjectFlowHost } from "@/components/add-project-flow-host";
import { WorktreeSetupCalloutSource } from "@/components/worktree-setup-callout-source";
import { RecoveredDatabaseCalloutSource } from "@/components/recovered-database-callout-source";
import { RestartRecoveryCalloutSource } from "@/components/restart-recovery-callout-source";
import { OlderRelayDeviceCalloutSource } from "@/components/older-relay-device-callout-source";
import { DownloadToast } from "@/components/download-toast";
import { AccountListSyncWatch } from "@/features/account-billing/account-list-sync";
import { DotsRuntime } from "@/features/agent-session/bots/lifecycle/index";
import { BotsStyleScope } from "@/features/agent-session/bots/style-scope";
import { CloudFailoverWatch } from "@/features/cloud/cloud-failover";
import { WatchCompanionHost } from "@/features/mobile-viewer/watch-companion";
import { ShareInHost } from "@/features/mobile-viewer/share-in";
import { PreviewRtcHostReporter } from "@/features/app-development/app-preview/rtc-host";
import { PreviewScreenshotListener } from "@/features/app-development/app-preview/screenshot/index";
import {
  DesktopActivityReporter,
  NativeDesktopSessionHost,
} from "@/features/remote-desktop/whole-desktop/shell/index";
import { AccountHostWatch } from "@/features/account-billing/account/account-host-watch";
import {
  AccountPreviewRestoreWatch,
  getClientPreviewBridge,
} from "@/features/mobile-viewer/client-preview/shell/index";
import { AgeAssuranceGate } from "@/features/account-billing/age-assurance";
import { DesktopInvitationLinkListener } from "@/features/pairing/invitation-link";
import { RendererHealthReporter } from "@/diagnostics/renderer-health";
import { PublicLinkSheetHost } from "@/features/remote-routes/public-links/sheet-host";
import { WorkspacePreviewIdleHost } from "@/screens/workspace/workspace-preview-idle-host";
import { WorkspaceToolsModelsProvider } from "@/features/workspaces/workspace-management/shell/index";
import { HostLockStateReporter } from "@/features/host-presence/locked-host";
import { StreamRelayReporter } from "@/features/remote-desktop/stream-relay";
import { AgentRemoteDesktopHost } from "@/features/remote-desktop/agent-remote-desktop/shell/index";
import { CrossHostAgentBridgeHost } from "@/features/cross-host/cross-host-orchestration/shell/index";
import { RemoteViewingCalloutSource } from "@/features/remote-desktop/remote-app/viewing-callout-source";
import { HelpCenterHost } from "@/features/navigation/product-help/shell/index";
import { RemoteViewingNoticeHost } from "@/features/remote-desktop/remote-viewing-allowance/shell";
import { QuittingOverlay } from "@/components/quitting-overlay";
import { KeyboardShortcutsDialog } from "@/components/keyboard-shortcuts-dialog";
import { ChangelogHost } from "@/changelog";
import { OnboardingHost } from "@/onboarding/onboarding-host";
import { useIsSetupDecisionPending } from "@/onboarding/use-setup-decision-pending";
import { SharedChatsHost } from "@/features/conversations/workspace-share/shared-chats-host";
import { AppDiagnosticHost } from "@/components/app-diagnostic-host";
import { AppearanceStyleBoundary } from "@/components/appearance-style-boundary";
import { LeftSidebar } from "@/components/left-sidebar";
import { WindowSidebarMenuToggle } from "@/components/headers/sidebar-menu-toggle";
import { DesktopWindowControls } from "@/components/desktop/window-controls";
import { SidebarModelProvider } from "@/components/sidebar/workspaces/model";
import { WorkspacePinShortcutHandler } from "@/components/workspace-pin-shortcut-handler";
import { WorkspaceArchiveShortcutHandler } from "@/components/workspace-archive-shortcut-handler";
import { WorkspaceRenameHost } from "@/components/workspace-rename-host";
import { WorkspaceArchiveUndoShortcutHost } from "@/workspace/archive-undo";
import { WorkspaceExplorerOpenGesture } from "@/mobile-panels/explorer-open-gesture";
import {
  MobileProductNavigation,
  shouldShowMobileNavigation,
} from "@/features/navigation/product-navigation";
import { MobileNavigationInsetScope } from "@/features/navigation/product-navigation/insets";
import { WorkspaceSwitchDeck } from "@/mobile-panels/switch-cover";
import { GenerativeUiDrawerHost } from "@/features/agent-session/generative-ui-cards/drawer";
import { ProviderSettingsHost } from "@/components/provider-settings-host";
import { WorkspaceSetupDialog } from "@/components/workspace-setup-dialog";
import { WorkspaceShortcutTargetsSubscriber } from "@/components/workspace-shortcut-targets-subscriber";
import { FloatingPanelPortalHost } from "@/components/ui/floating-panel-portal";
import { HostChooserModal, useHostChooser } from "@/hosts/host-chooser";
import { HostConfirmationSheet } from "@/hosts/host-confirmation-sheet";
import { ExternalProtocolPromptSheet } from "@/external-protocol";
import { PluginExecutionApprovalSheet } from "@/plugins/execution-approval/sheet";
import { McpServerApprovalPrompts } from "@/mcp-server";
import {
  HEADER_INNER_HEIGHT,
  SETTINGS_DESKTOP_SPLIT_MIN_WIDTH,
  useIsCompactFormFactor,
} from "@/constants/layout";
import {
  isHostlessAppChromePathname,
  resolveSidebarActivity,
} from "@/components/desktop-sidebar-layout";
import { QuickAccessBar } from "@/components/quick-access/quick-access-bar";
import { isWeb } from "@/constants/platform";
import { HorizontalScrollProvider } from "@/contexts/horizontal-scroll-context";
import { SessionProvider } from "@/contexts/session-context";
import { SidebarCalloutProvider } from "@/contexts/sidebar-callout-context";
import { ToastProvider } from "@/contexts/toast-context";
import { ClientErrorCaptureHost } from "@/features/diagnostics/client-errors";
import { WorkspaceTabCloseErrorToasts } from "@/workspace-tabs/close";
import { VoiceProvider } from "@/contexts/voice-context";
import {
  resolveStartupBlocker,
  resolveStartupNavigationReady,
  startHostRuntimeBootstrap,
  bindHostRuntimeAppState,
  type StartupBlocker,
} from "@/navigation/host-runtime-bootstrap";
import { registerWorkspaceRouteNavigationRef } from "@/navigation/workspace-route-navigation";
import {
  isSettingsPathname,
  resolveSettingsSidebarGesturesEnabled,
  useSettingsRouteEntry,
} from "@/navigation/settings-presentation";
import { preloadSettingsRoute } from "@/features/navigation/settings-entry-route/preload";
import { ThemedStack } from "@/navigation/themed-stack";
import { ROOT_STACK_SCREEN_OPTIONS, resolveRootStackScreenOptions } from "@/navigation/root-stack";
import { shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { AgentNavigationListener } from "@/desktop/agent-navigation";
import { LegacyAgentSkillsMigration } from "@/agent-skills/legacy-migration";
import { legacyFavoriteProfileMigration } from "@/agent-profiles/migration";
import { listenToDesktopEvent } from "@/desktop/electron/events";
import { desktopWindowChromeHost } from "@/desktop/window-chrome-host";
import { getDesktopHost } from "@/desktop/host";
import { loadDesktopSettings } from "@/desktop/settings/desktop-settings";
import { RosettaCalloutSource } from "@/desktop/updates/rosetta-callout-source";
import { UpdateCalloutSource } from "@/desktop/updates/update-callout-source";
import { useGlobalNewWorkspaceAction } from "@/hooks/use-global-new-workspace-action";
import { useLatchedBoolean } from "@/hooks/use-latched-boolean";
import { useFaviconStatus } from "@/hooks/use-favicon-status";
import { useNeedsYouWidget } from "@/features/navigation/needs-you-widget/sync";
import { useAppIconBadge } from "@/features/navigation/app-badge";
import { useOngoingChatsNotification } from "@/features/navigation/notifications/ongoing";
import { reportNativeUserActivity } from "@/hooks/native-user-activity";
import { KeyboardShiftProvider } from "@/keyboard/shift";
import { useCompactWebViewportZoomLock } from "@/hooks/use-compact-web-viewport-zoom-lock";
import {
  createOpenProjectLaunchCoordinator,
  getOpenProjectTargetServerId,
  resolveOpenProjectHostChoiceMode,
} from "@/hooks/open-project-launch";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useOpenProject } from "@/hooks/use-open-project";
import { useAppSettings } from "@/hooks/use-settings";
import { useSidebarHaptics } from "@/mobile-panels/sidebar-haptics";
import { useOpenAgentListGesture } from "@/mobile-panels/gestures";
import { MobilePanelsProvider, useIsMobilePanelActive } from "@/mobile-panels/provider";
import { CoreActionsProvider, useAppShellActions, useCoreKeyboardShortcuts } from "@/core-actions";
import { polyfillCrypto } from "@/polyfills/crypto";
import {
  getHostRuntimeStore,
  hasConfiguredLocalDaemonOverride,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHosts,
} from "@/runtime/host-runtime";
import { getDaemonStartService } from "@/runtime/daemon-start-service";
import {
  selectPresentedMobilePanel,
  usePanelStore,
  type LeftSidebarPresentation,
} from "@/stores/panel-store";
import { flushDraftPersistStorage } from "@/stores/draft-store";
import { getNextThemePreference } from "@/styles/theme";
import { iconStrokeWidthForLayout } from "@/components/ui/control-geometry";
import { useSessionStore } from "@/stores/session-store";
import { sweepOrphanedWorkspaceDrafts } from "@/workspace-tabs/sweep-orphaned-drafts";
import {
  isDetachedPanelWindow,
  shouldShowWindowAppChrome,
  ReattachedPanelsListener,
  DetachedPanelsTitlebar,
  DetachedPanelsContentRegion,
} from "@/workspace-tabs";
import { installWebScrollbarStyles } from "@/styles/install-web-scrollbar-styles";
import type { HostProfile } from "@/types/host-connection";
import {
  useHasWindowChromeObstruction,
  WindowChromeProvider,
  WindowChromeRegion,
  WindowChromeSafeArea,
} from "@/utils/desktop-window";
import {
  buildNewWorkspaceRoute,
  parseHostWorkspaceRouteFromPathname,
  parseServerIdFromPathname,
} from "@/utils/host-routes";
import { NotificationOpenRouter } from "@/notification-open/react";
import { ensureOsNotificationPermission } from "@/utils/os-notifications";
import { readTestPairLink } from "@/utils/test-pair-link";

polyfillCrypto();

export interface HostRuntimeBootstrapState {
  splashError: string | null;
  retry: () => void;
  isWaitingForHost: boolean;
  isWaitingForSetup: boolean;
  storeReady: boolean;
  startupBlocker: StartupBlocker;
}

const HostRuntimeBootstrapContext = createContext<HostRuntimeBootstrapState>({
  splashError: null,
  retry: () => {},
  isWaitingForHost: true,
  isWaitingForSetup: false,
  storeReady: false,
  startupBlocker: { kind: "none" },
});

function ManagedDaemonSession({ daemon }: { daemon: HostProfile }) {
  const client = useHostRuntimeClient(daemon.serverId);

  if (!client) {
    return null;
  }

  return (
    <SessionProvider key={daemon.serverId} serverId={daemon.serverId} client={client}>
      <LegacyFavoriteProfileMigrationBootstrap serverId={daemon.serverId} client={client} />
    </SessionProvider>
  );
}

function LegacyFavoriteProfileMigrationBootstrap({
  serverId,
  client,
}: {
  serverId: string;
  client: NonNullable<ReturnType<typeof useHostRuntimeClient>>;
}) {
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo ?? null);
  const isConnected = useHostRuntimeIsConnected(serverId);

  useEffect(() => {
    if (!serverInfo || !isConnected) {
      return;
    }
    void legacyFavoriteProfileMigration.migrateHost(serverId, client).catch((error) => {
      console.warn("[AgentProfiles] Failed to migrate legacy favourites", error);
    });
  }, [client, isConnected, serverId, serverInfo]);

  return null;
}

function HostSessionManager() {
  const hosts = useHosts();

  if (hosts.length === 0) {
    return null;
  }

  return (
    <>
      {hosts.map((daemon) => (
        <ManagedDaemonSession key={daemon.serverId} daemon={daemon} />
      ))}
    </>
  );
}

export function useEarliestOnlineHostServerId(): string | null {
  const store = getHostRuntimeStore();
  const subscribe = useCallback(
    (listener: () => void) => {
      const unsubscribeAll = store.subscribeAll(listener);
      const unsubscribeHostList = store.subscribeHostList(listener);
      return () => {
        unsubscribeAll();
        unsubscribeHostList();
      };
    },
    [store],
  );
  return useSyncExternalStore(
    subscribe,
    () => store.getEarliestOnlineHostServerId(),
    () => store.getEarliestOnlineHostServerId(),
  );
}

function useDaemonStartLastError(): string | null {
  const service = getDaemonStartService({ store: getHostRuntimeStore() });
  return useSyncExternalStore(
    (listener) => service.subscribe(listener),
    () => service.getLastError(),
    () => service.getLastError(),
  );
}

function useDaemonStartIsRunning(): boolean {
  const service = getDaemonStartService({ store: getHostRuntimeStore() });
  return useSyncExternalStore(
    (listener) => service.subscribe(listener),
    () => service.isRunning(),
    () => service.isRunning(),
  );
}

// How long the splash waits on top of host startup to learn whether setup opens. A slow host
// lands on the home instead, and setup opens over it once it is decided.
const STARTUP_SETUP_WAIT_TIMEOUT_MS = 3_000;

async function shouldStartBuiltInDaemon(): Promise<boolean> {
  // A detached panel window only connects to the hosts the main window already runs.
  if (isDetachedPanelWindow() || isScreenAskPickerWindow() || !shouldUseDesktopDaemon()) {
    return false;
  }
  if (hasConfiguredLocalDaemonOverride()) {
    return false;
  }
  const settings = await loadDesktopSettings();
  return settings.daemon.manageBuiltInDaemon;
}

function HostRuntimeBootstrapProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const store = getHostRuntimeStore();
    const unbindAppState = bindHostRuntimeAppState(store, AppState);
    const stopRecovery = startConnectionRecovery(store);
    return () => {
      stopRecovery();
      unbindAppState();
    };
  }, []);

  // Once per device: drafts left by versions that closed New Agent tabs without discarding them.
  useEffect(() => {
    void sweepOrphanedWorkspaceDrafts();
  }, []);

  const [isWaitingForHost, setIsWaitingForHost] = useState(true);
  useEffect(() => {
    let isMounted = true;
    const store = getHostRuntimeStore();
    const daemonStartService = getDaemonStartService({ store });
    void startHostRuntimeBootstrap({
      store,
      daemonStartService,
      shouldStartDaemon: shouldStartBuiltInDaemon,
    }).then(() => {
      if (isMounted) {
        setIsWaitingForHost(false);
      }
      return;
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const anyOnlineHostServerId = useEarliestOnlineHostServerId();
  const daemonStartError = useDaemonStartLastError();
  const daemonStartIsRunning = useDaemonStartIsRunning();
  const isDesktopRuntime = shouldUseDesktopDaemon();
  const startupBlocker = useMemo(
    () =>
      resolveStartupBlocker({
        isDesktopRuntime,
        anyOnlineHostServerId,
        daemonStartIsRunning,
        daemonStartError,
      }),
    [anyOnlineHostServerId, daemonStartError, daemonStartIsRunning, isDesktopRuntime],
  );
  const isSetupDecisionPending = useIsSetupDecisionPending();
  const [hasGivenUpWaitingForSetup, setHasGivenUpWaitingForSetup] = useState(false);
  const isWaitingForSetup = isSetupDecisionPending && !hasGivenUpWaitingForSetup;
  const shouldRunSetupWaitTimer = isWaitingForSetup && startupBlocker.kind === "none";

  useEffect(() => {
    if (!shouldRunSetupWaitTimer) {
      return;
    }
    const handle = setTimeout(() => {
      setHasGivenUpWaitingForSetup(true);
    }, STARTUP_SETUP_WAIT_TIMEOUT_MS);
    return () => {
      clearTimeout(handle);
    };
  }, [shouldRunSetupWaitTimer]);

  const retry = useCallback(() => {
    if (isDetachedPanelWindow()) return;
    const daemonStartService = getDaemonStartService({ store: getHostRuntimeStore() });
    void daemonStartService.startIfEnabled({ shouldStart: shouldStartBuiltInDaemon });
  }, []);

  const splashError =
    startupBlocker.kind === "managed-daemon-error" ? startupBlocker.message : null;
  const storeReady = resolveStartupNavigationReady({ startupBlocker });

  const state = useMemo<HostRuntimeBootstrapState>(
    () => ({
      splashError,
      retry,
      isWaitingForHost,
      isWaitingForSetup,
      storeReady,
      startupBlocker,
    }),
    [splashError, retry, isWaitingForHost, isWaitingForSetup, storeReady, startupBlocker],
  );

  return (
    <HostRuntimeBootstrapContext.Provider value={state}>
      {children}
    </HostRuntimeBootstrapContext.Provider>
  );
}

export function useStoreReady(): boolean {
  return useContext(HostRuntimeBootstrapContext).storeReady;
}

export function useHostRuntimeBootstrapState(): HostRuntimeBootstrapState {
  return useContext(HostRuntimeBootstrapContext);
}

const rowStyle = { flex: 1, flexDirection: "row" } as const;
const flexStyle = { flex: 1 } as const;
const MOBILE_WEB_GESTURE_TOUCH_ACTION = isWeb ? "auto" : "pan-y";

interface AppContainerProps {
  children: ReactNode;
  chromeEnabled?: boolean;
}

const WINDOW_SIDEBAR_TOGGLE_HORIZONTAL_PADDING = 12;

/** The Quick Access Bar on the far left of wide layouts, until the sidebar lists its destinations. */
function QuickAccessRegion({
  compact,
  chromeEnabled,
  focusMode,
  sidebarDocked,
  merged,
}: {
  compact: boolean;
  chromeEnabled: boolean;
  focusMode: boolean;
  sidebarDocked: boolean;
  /** The docked sidebar lists the bar's destinations itself. */
  merged: boolean;
}) {
  if (compact || !chromeEnabled || focusMode || merged) return null;
  return (
    <WindowChromeRegion corners="top-left">
      <AppearanceStyleBoundary>
        <QuickAccessBar sidebarDocked={sidebarDocked} />
      </AppearanceStyleBoundary>
    </WindowChromeRegion>
  );
}

function AppShellLayoutProvider({
  chromeEnabled,
  children,
}: {
  chromeEnabled: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isWorkspaceRoute = parseHostWorkspaceRouteFromPathname(pathname) !== null;
  const isSettingsRoute = pathname.includes("/settings");
  const isFocusModeEnabled = usePanelStore((state) => state.desktop.focusModeEnabled);
  const isWorkspaceFocusModeEnabled = isWorkspaceRoute && isFocusModeEnabled;
  const leadingWantedDocked = usePanelStore((state) => state.desktop.agentListOpen);
  const leadingPreferredWidth = usePanelStore((state) => state.sidebarWidth);
  const mobilePanelTarget = usePanelStore(selectPresentedMobilePanel);
  const explorerIntent = useActiveWorkspaceExplorerIntent({ enabled: isWorkspaceRoute });
  const hasTopLeftWindowControls = useHasWindowChromeObstruction("top-left");
  const { inSidebar: leadingUsageItemShown } = useUsageInSidebar();
  const hasMountedSidebar = useLatchedBoolean(chromeEnabled);

  const intent = useMemo<ShellIntent>(
    () => ({
      chromeEnabled,
      focusMode: isWorkspaceFocusModeEnabled,
      leadingWantedDocked,
      leadingPreferredWidth,
      trailingWantedOpen: explorerIntent.open,
      trailingPreferredWidth: explorerIntent.preferredWidth,
      trailingMinWidth: explorerIntent.minWidth,
      centerMinWidth: isSettingsRoute ? SETTINGS_DESKTOP_SPLIT_MIN_WIDTH : 0,
      activeOverlay: mobilePanelTargetToShellOverlay(mobilePanelTarget),
      floatingHeaderEligible: isWorkspaceRoute,
      hasTopLeftWindowControls,
      leadingUsageItemShown,
      leadingMounted: hasMountedSidebar,
      consumesWideTopInset: isWeb,
    }),
    [
      chromeEnabled,
      explorerIntent.minWidth,
      explorerIntent.open,
      explorerIntent.preferredWidth,
      hasMountedSidebar,
      hasTopLeftWindowControls,
      isSettingsRoute,
      isWorkspaceFocusModeEnabled,
      isWorkspaceRoute,
      leadingPreferredWidth,
      leadingUsageItemShown,
      leadingWantedDocked,
      mobilePanelTarget,
    ],
  );

  return <ShellLayoutProvider intent={intent}>{children}</ShellLayoutProvider>;
}

function AppContainer({ children, chromeEnabled: chromeEnabledOverride }: AppContainerProps) {
  const daemons = useHosts();
  const { settings, updateSettings } = useAppSettings();
  const toggleMobileAgentList = usePanelStore((state) => state.toggleMobileAgentList);
  const toggleDesktopAgentList = usePanelStore((state) => state.toggleDesktopAgentList);
  const exitFocusMode = usePanelStore((state) => state.exitFocusMode);
  const isFocusModeEnabled = usePanelStore((state) => state.desktop.focusModeEnabled);
  const mobilePanel = usePanelStore((state) => state.mobilePanel.target);
  const layout = useShellLayout();
  const isCompactLayout = !layout.canDockSidebars;
  const divisionLayout = layout.division;

  // Keep workspace-layout store's layoutMode aligned at the app-shell boundary so compact sheets
  // promote to ordinary tabs when widening and non-React tab commands read the settled mode.
  useLayoutEffect(() => {
    useWorkspaceLayoutStore
      .getState()
      .setLayoutMode(resolveWorkspaceLayoutMode({ canDockSidebars: layout.canDockSidebars }));
  }, [layout.canDockSidebars]);

  const cycleTheme = useCallback(() => {
    void updateSettings({ theme: getNextThemePreference(settings.theme) });
  }, [settings.theme, updateSettings]);

  useCompactWebViewportZoomLock(isCompactLayout);
  const pathname = usePathname();
  const isWorkspaceRoute = parseHostWorkspaceRouteFromPathname(pathname) !== null;
  const isWorkspaceFocusModeEnabled = isWorkspaceRoute && isFocusModeEnabled;
  const detachedPanels = isDetachedPanelWindow();
  const chromeEnabled = shouldShowWindowAppChrome(chromeEnabledOverride ?? daemons.length > 0);
  const hasMountedSidebar = useLatchedBoolean(chromeEnabled);
  const toggleAgentList = isCompactLayout ? toggleMobileAgentList : toggleDesktopAgentList;
  // TODO: stop matching pathname here as a branch. `chromeEnabled` should not
  // conflate workspace/project-specific chrome (sidebar, mobile gesture) with
  // global concerns like keyboard shortcuts. Split those out so settings (and
  // other non-workspace routes) don't need a special-case to keep shortcuts alive.
  const keyboardShortcutsEnabled =
    detachedPanels || chromeEnabled || pathname.startsWith("/settings");

  useAppShellActions({ isMobile: isCompactLayout, toggleAgentList, cycleTheme });
  useCoreKeyboardShortcuts({
    enabled: keyboardShortcutsEnabled,
    isMobile: isCompactLayout,
    isWorkspaceFocusModeEnabled,
    exitFocusMode,
  });
  useGlobalNewWorkspaceAction();

  const desktopSidebarVisible = layout.leading.placement === "dock";
  const sidebarPresentation: LeftSidebarPresentation = layout.leading.placement;
  const sidebarCorners = layout.chromeCorners.leading;
  const contentCorners =
    !isCompactLayout && sidebarCorners === "top-left" ? ("top-right" as const) : ("both" as const);
  const sidebarToggleOwner = layout.chromeCorners.sidebarToggleOwner;
  useSidebarHaptics(settings.sidebarHaptics);
  const sidebarChrome = (
    <SidebarChrome
      mounted={hasMountedSidebar}
      presentation={sidebarPresentation}
      keyboardShortcutsEnabled={keyboardShortcutsEnabled}
    />
  );
  let themedSidebarChrome = sidebarChrome;
  if (isWeb) {
    themedSidebarChrome = <AppearanceStyleBoundary>{sidebarChrome}</AppearanceStyleBoundary>;
  }
  const workspaceChrome = (
    <WindowLayoutSurface compact={isCompactLayout} style={rowStyle}>
      <QuickAccessRegion
        compact={isCompactLayout}
        chromeEnabled={chromeEnabled}
        focusMode={isWorkspaceFocusModeEnabled}
        sidebarDocked={desktopSidebarVisible}
        merged={layout.leading.mergesQuickAccess}
      />
      <RegionSlot geometry={layout.leading} testID="leading-region-slot">
        <WindowChromeRegion corners={sidebarCorners}>{themedSidebarChrome}</WindowChromeRegion>
      </RegionSlot>
      <WindowLayoutDivisionGap
        layout={divisionLayout}
        sidebarVisible={desktopSidebarVisible}
        compact={isCompactLayout}
      />
      <WorkspaceExplorerOpenGesture enabled={chromeEnabled && isCompactLayout}>
        <DetachedPanelsContentRegion corners={contentCorners}>
          <WorkspaceSwitchDeck>{children}</WorkspaceSwitchDeck>
        </DetachedPanelsContentRegion>
      </WorkspaceExplorerOpenGesture>
    </WindowLayoutSurface>
  );

  // The App|Agent dock belongs to the Studio/Agent pane: the Library route, the compact
  // Files overlay and the other host routes are different destinations, so the dock and
  // the bottom inset it owns stay out of them.
  const showMobileNavigation = shouldShowMobileNavigation({
    isCompactLayout,
    chromeEnabled,
    isWorkspaceFocusModeEnabled,
    mobilePanel,
    pathname,
  });

  // Native panel gesture hosts outlive appearance keys, like native navigators.
  // Their tracked styles update in place; web numeric styles still need remounting.
  const surface = (
    <View style={layoutStyles.surfaceFill}>
      <DetachedPanelsTitlebar />
      {workspaceChrome}
      <AddHostFlowHost />
      <HostRefusalSheetHost />
      <WorkspaceArchiveShortcutHandler />
      <AppearanceStyleBoundary>
        {!isCompactLayout && sidebarToggleOwner === "window" ? (
          <WindowChromeRegion corners="top-left">
            <WindowChromeSafeArea
              placement="inline"
              horizontalPadding={WINDOW_SIDEBAR_TOGGLE_HORIZONTAL_PADDING}
              pointerEvents="box-none"
              style={layoutStyles.windowSidebarToggle}
            >
              <WindowSidebarMenuToggle />
            </WindowChromeSafeArea>
          </WindowChromeRegion>
        ) : null}
        <DesktopWindowControls />
        <FloatingPanelPortalHost />
      </AppearanceStyleBoundary>
      {showMobileNavigation ? <MobileProductNavigation /> : null}
      <AppearanceStyleBoundary>
        <DownloadToast />
        <RosettaCalloutSource />
        <RemoteViewingCalloutSource />
        <UpdateCalloutSource />
        <RemoteViewingNoticeHost />
        <HelpCenterHost />
        <LegacyAgentSkillsMigration />
        <WorktreeSetupCalloutSource />
        <RecoveredDatabaseCalloutSource />
        <RestartRecoveryCalloutSource />
        <OlderRelayDeviceCalloutSource />
        <CommandCenterRootActions />
        <CommandCenterWorkspaceActions />
        <PluginCommandCenterActions />
        <PluginShortcuts plugins={pluginRegistry} />
        <WorkspacePinShortcutHandler />
        <WorkspaceRenameHost />
        <WorkspaceArchiveUndoShortcutHost />
        <CommandCenter />
        <WorkspaceSwitcherHud />
        <AddProjectFlowHost />
        <SharedChatsHost />
        <HostChooserModal />
        <HostConfirmationSheet />
        <ExternalProtocolPromptSheet />
        <PluginExecutionApprovalSheet />
        <McpServerApprovalPrompts />
        <ProviderSettingsHost />
        <GenerativeUiDrawerHost />
        <WorkspaceSetupDialog />
        <KeyboardShortcutsDialog />
        <AppDiagnosticHost />
        <ClientErrorCaptureHost />
        <ChangelogHost />
        <QuittingOverlay />
      </AppearanceStyleBoundary>
      {/* Setup changes the theme while it is open, so it stays out of the remount above. Its
          colors are CSS variables and themed props, which update in place, and setup changes no
          font size. */}
      <OnboardingHost />
    </View>
  );

  return (
    <AppContainerLifetime
      sidebarGesturesEnabled={resolveSettingsSidebarGesturesEnabled({
        presentation: sidebarPresentation,
        pathname,
      })}
      navigationOwnsBottomInset={false}
    >
      <SheetHostScope enabled={isCompactLayout}>{surface}</SheetHostScope>
    </AppContainerLifetime>
  );
}

function AppContainerLifetime({
  children,
  sidebarGesturesEnabled,
  navigationOwnsBottomInset,
}: {
  children: ReactNode;
  sidebarGesturesEnabled: boolean;
  navigationOwnsBottomInset: boolean;
}) {
  return (
    <ComposerEditingSessionsProvider>
      <CommandCenterProvider>
        <MobileNavigationInsetScope enabled={navigationOwnsBottomInset}>
          <MobileGestureWrapper chromeEnabled={sidebarGesturesEnabled}>
            {children}
          </MobileGestureWrapper>
        </MobileNavigationInsetScope>
      </CommandCenterProvider>
    </ComposerEditingSessionsProvider>
  );
}

function SidebarChrome({
  mounted,
  presentation,
  keyboardShortcutsEnabled,
}: {
  mounted: boolean;
  presentation: LeftSidebarPresentation;
  keyboardShortcutsEnabled: boolean;
}) {
  const isMobileActive = useIsMobilePanelActive("agent-list");
  const overlay = presentation === "overlay";
  const active = resolveSidebarActivity(presentation !== "hidden", overlay, isMobileActive);
  const hardwareKeyboardPresent = useHardwareKeyboardPresent();
  return (
    <SidebarModelProvider
      active={active}
      keyboardNavigationActive={keyboardShortcutsEnabled && hardwareKeyboardPresent}
    >
      {mounted ? <LeftSidebar active={active} /> : null}
      <WorkspaceShortcutTargetsSubscriber
        enabled={keyboardShortcutsEnabled && !isDetachedPanelWindow()}
      />
    </SidebarModelProvider>
  );
}

function MobileGestureWrapper({
  children,
  chromeEnabled,
}: {
  children: ReactNode;
  chromeEnabled: boolean;
}) {
  const isCompactLayout = useIsCompactFormFactor();
  const openGesture = useOpenAgentListGesture(chromeEnabled);

  return (
    <GestureDetector gesture={openGesture} touchAction={MOBILE_WEB_GESTURE_TOUCH_ACTION}>
      <View
        collapsable={false}
        style={layoutStyles.surfaceFill}
        testID={isCompactLayout ? "compact-shell" : "wide-shell"}
      >
        {children}
      </View>
    </GestureDetector>
  );
}

function ProvidersWrapper({ children }: { children: ReactNode }) {
  return (
    <AppearanceProvider>
      <VoiceProvider>
        <DesktopWindowControlsSync />
        <OfferLinkListener />
        <DesktopInvitationLinkListener />
        <RendererHealthReporter />
        <PublicLinkSheetHost />
        <HostSessionManager />
        <HostLockStateReporter />
        {/* Registers this computer's capture engine with the daemon. Without it the host reports
            its desktop capture as disconnected and Remote Desktop cannot open a screen. */}
        <StreamRelayReporter />
        <PreviewRtcHostReporter />
        <DesktopActivityReporter />
        <AgentRemoteDesktopHost />
        <CrossHostAgentBridgeHost />
        {!isDetachedPanelWindow() ? (
          <>
            <AccountHostWatch />
            <AccountPreviewRestoreWatch />
          </>
        ) : null}
        <AccountListSyncWatch />
        <CloudFailoverWatch />
        <WatchCompanionHost />
        <ShareInHost />
        <DotsRuntime />
        <PreviewScreenshotListener />
        <FaviconStatusSync />
        {children}
        <AppBackgroundLayer />
      </VoiceProvider>
    </AppearanceProvider>
  );
}

function DesktopWindowControlsSync() {
  const { settings, isLoading } = useAppSettings();
  const { selected: selectedPluginTheme } = useContributedThemes();
  const { theme } = useUnistyles();
  const surface0 = theme.colors.surface0;
  const appearance = resolveWindowChromeAppearance({
    theme: settings.theme,
    hasContributedTheme: selectedPluginTheme !== null,
    colorScheme: theme.colorScheme,
  });

  useEffect(() => {
    if (isLoading) return;
    void desktopWindowChromeHost
      .updateChrome({
        backgroundColor: surface0,
        appearance,
        trafficLightOffsetY: -4,
      })
      .catch((error) => {
        console.warn("[DesktopWindow] Failed to update window controls overlay", error);
      });
  }, [appearance, isLoading, surface0]);

  return null;
}

function OfferLinkListener() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    const handleUrl = async (url: string | null) => {
      if (!url) return;
      if (!url.includes("#offer=") && !url.includes("#connect=") && !url.startsWith("relay://"))
        return;
      // A browser offer is a choice: the invitation landing owns the explicit
      // accept action. Root and unknown paths still reach the same chooser.
      if (isWeb && url.includes("#offer=")) {
        const hash = url.slice(url.indexOf("#"));
        if (typeof window !== "undefined" && window.location?.pathname !== "/join") {
          router.replace(`/join${hash}` as Href);
        }
        return;
      }
      try {
        const result = await getHostRuntimeStore().importConnectionLink(url, "openProject");
        if (!cancelled && result.status === "connected") {
          router.replace(buildNewWorkspaceRoute({ serverId: result.serverId }));
        }
      } catch (error) {
        // Declining the host confirmation is an answer, not a failure.
        if (isHostLinkCancelled(error)) return;
        console.warn("[OfferLinkListener] Pairing link failed", error);
        // Opening a link or scanning with the camera must say why nothing happened.
        Alert.alert(
          i18n.t("pairing.link.alert.failedTitle"),
          pairingErrorMessage(error, i18n.t("pairing.link.errors.unableToPair")),
        );
      }
    };

    void Linking.getInitialURL()
      .then((url) => handleUrl(url ?? readTestPairLink()))
      .catch(() => undefined);

    const subscription = Linking.addEventListener("url", (event) => {
      void handleUrl(event.url);
    });

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [router]);

  return null;
}

interface OpenProjectEventPayload {
  path?: unknown;
}

function OpenProjectListener() {
  const chooseHost = useHostChooser();
  const hosts = useHosts();
  const hasHosts = hosts.length > 0;
  const localDaemonServerId = useLocalDaemonServerId();
  const isLocalHostRegistered =
    localDaemonServerId !== null && hosts.some((host) => host.serverId === localDaemonServerId);
  const { isWaitingForHost, startupBlocker } = useHostRuntimeBootstrapState();
  const daemonStartIsRunning = useDaemonStartIsRunning();
  const hasDaemonStartError = useDaemonStartLastError() !== null && !isLocalHostRegistered;
  const [coordinator] = useState(createOpenProjectLaunchCoordinator);
  const launchState = useSyncExternalStore(
    coordinator.subscribe,
    coordinator.getState,
    coordinator.getState,
  );
  const targetServerId = getOpenProjectTargetServerId(launchState);
  const openProject = useOpenProject(targetServerId);
  const isHostConnected = useHostRuntimeIsConnected(targetServerId ?? "");

  // Wait for startup host sources and Retry blockers to clear. If local daemon startup
  // failed while another host is online (no Retry screen), require explicit host choice
  // so a local folder is never auto-sent to a remote host.
  const hostChoiceMode = resolveOpenProjectHostChoiceMode({
    isWaitingForHost,
    daemonStartIsRunning,
    hasDaemonStartError,
    startupBlocker,
  });

  useEffect(() => {
    coordinator.sync({
      hostChoiceMode,
      hasHosts,
      isHostConnected,
      chooseHost,
      openProject,
    });
  }, [
    chooseHost,
    coordinator,
    hasHosts,
    hostChoiceMode,
    isHostConnected,
    launchState,
    openProject,
  ]);

  // Reading the pending path consumes it, so this effect must not re-run and discard the reply.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    function queuePath(path: string) {
      if (!disposed) {
        coordinator.queuePath(path);
      }
    }

    void getDesktopHost()
      ?.getPendingOpenProject?.()
      ?.then((pending) => {
        if (pending) {
          queuePath(pending);
        }
        return;
      })
      .catch(() => undefined);

    void listenToDesktopEvent<OpenProjectEventPayload>("open-project", (payload) => {
      if (typeof payload?.path === "string") {
        queuePath(payload.path);
      }
    })
      .then((dispose) => {
        if (disposed) {
          dispose();
          return;
        }
        unlisten = dispose;
        return;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [coordinator]);

  return null;
}

function FaviconStatusSync() {
  useFaviconStatus();
  useAppIconBadge();
  useNeedsYouWidget();
  useOngoingChatsNotification();
  return null;
}

const ROOT_STACK_NESTED_NAVIGATOR_SCREENS = ["h/[serverId]"] as const;
// Settings owns reactive typography leaves; its scroll and form state survive appearance edits.
const ROOT_STACK_SCREEN_OWNED_APPEARANCE = ["settings/[section]"] as const;

function RootStack() {
  const storeReady = useStoreReady();
  useNativeSplashLaunchCommit();
  const isCompactLayout = useIsCompactFormFactor();
  const hasHosts = useHosts().length > 0;
  const options = (name: string) => resolveRootStackScreenOptions(name, isCompactLayout, hasHosts);
  return (
    <ThemedStack
      screenOptions={ROOT_STACK_SCREEN_OPTIONS}
      nestedNavigatorScreens={ROOT_STACK_NESTED_NAVIGATOR_SCREENS}
      screenOwnedAppearance={ROOT_STACK_SCREEN_OWNED_APPEARANCE}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="preview" />
      <Stack.Screen name="shared-chat" />
      <Stack.Protected guard={storeReady}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="viewer" />
        <Stack.Screen name="remote-desktop" />
        <Stack.Screen name="settings/index" options={options("settings/index")} />
        <Stack.Screen name="settings/hosts/index" options={options("settings/hosts/index")} />
        <Stack.Screen name="new" />
        <Stack.Screen name="open-project" />
        <Stack.Screen name="sessions" />
        <Stack.Screen name="activity" />
        <Stack.Screen name="schedules" />
        <Stack.Screen name="waiting" />
        <Stack.Screen name="dots" />
        <Stack.Screen name="artifacts" />
        <Stack.Screen name="customize" />
      </Stack.Protected>
      {/* Unguarded so a reload stays on the section while the desktop host starts; the route
          itself holds the splash until then. */}
      <Stack.Screen name="settings/[section]" options={options("settings/[section]")} />
      <Stack.Screen name="h/[serverId]" />
      <Stack.Screen
        name="settings/device-hosts/[serverId]"
        options={options("settings/device-hosts/[serverId]")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/index"
        options={options("settings/hosts/[serverId]/index")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/[hostSection]"
        options={options("settings/hosts/[serverId]/[hostSection]")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/plugins/[pluginId]/index"
        options={options("settings/hosts/[serverId]/plugins/[pluginId]/index")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/plugins/[pluginId]/[screenId]"
        options={options("settings/hosts/[serverId]/plugins/[pluginId]/[screenId]")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/plugin-directory/[owner]/[slug]"
        options={options("settings/hosts/[serverId]/plugin-directory/[owner]/[slug]")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/projects/index"
        options={options("settings/hosts/[serverId]/projects/index")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/projects/[projectId]"
        options={options("settings/hosts/[serverId]/projects/[projectId]")}
      />
      <Stack.Screen
        name="settings/hosts/[serverId]/providers/[providerId]"
        options={options("settings/hosts/[serverId]/providers/[providerId]")}
      />
    </ThemedStack>
  );
}

function WorkspaceRouteNavigationBridge() {
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    return registerWorkspaceRouteNavigationRef(navigationRef);
  }, [navigationRef]);

  return null;
}

function SettingsRouteEntryBridge() {
  useSettingsRouteEntry();
  return null;
}

function AppShell() {
  useEffect(() => {
    if (getDesktopHost()) void ensureOsNotificationPermission();
  }, []);
  const pathname = usePathname();
  const hosts = useHosts();
  const storeReady = useStoreReady();
  const isCompactLayout = useIsCompactFormFactor();
  const routeServerId = useMemo(() => parseServerIdFromPathname(pathname), [pathname]);
  const routeHasKnownHost =
    routeServerId !== null && hosts.some((host) => host.serverId === routeServerId);
  const isCompactSettingsRoute =
    isCompactLayout && hosts.length > 0 && isSettingsPathname(pathname);
  // Your apps keeps the sidebar for someone with a computer. A viewer-only device has
  // nothing to put in it, and native opens a full-screen remote app on the same route.
  const isViewerBesideSidebar = isWeb && pathname === "/viewer" && hosts.length > 0;
  const shouldShowAppChrome =
    storeReady &&
    (isHostlessAppChromePathname(pathname) ||
      isCompactSettingsRoute ||
      routeHasKnownHost ||
      isViewerBesideSidebar);
  return (
    <AppShellLayoutProvider chromeEnabled={shouldShowWindowAppChrome(shouldShowAppChrome)}>
      <MobilePanelsProvider>
        <SettingsRouteEntryBridge />
        <HorizontalScrollProvider>
          {!isDetachedPanelWindow() ? (
            <>
              <OpenProjectListener />
              <AgentNavigationListener />
              <QuickAskListener />
              <FloatingLiveCardHost />
            </>
          ) : null}
          <ReattachedPanelsListener />
          <WorkOnThisComputerIndicator />
          <AppContainer chromeEnabled={shouldShowAppChrome}>
            <WorkspaceRouteNavigationBridge />
            <WorkspacePreviewIdleHost>
              <RootStack />
              <NativeDesktopSessionHost />
            </WorkspacePreviewIdleHost>
            <StudioRootAdapter />
          </AppContainer>
        </HorizontalScrollProvider>
      </MobilePanelsProvider>
    </AppShellLayoutProvider>
  );
}

function NotificationOpenBridge() {
  const { startupBlocker } = useHostRuntimeBootstrapState();
  return <NotificationOpenRouter startupBlocked={startupBlocker.kind !== "none"} />;
}

function RuntimeProviders({ children }: { children: ReactNode }) {
  return (
    <HostRuntimeBootstrapProvider>
      <NotificationOpenBridge />
      <SidebarCalloutProvider>
        <ProvidersWrapper>{children}</ProvidersWrapper>
      </SidebarCalloutProvider>
    </HostRuntimeBootstrapProvider>
  );
}

// PortalProvider must stay inside normal app-wide context providers.
// `@gorhom/portal` renders portaled children at the host's location in the
// tree, so any context a portaled sheet might consume (QueryClient, theme,
// auth, settings, ...) must wrap PortalProvider, not be wrapped by it.
// BottomSheetModalProvider is the exception: Gorhom modals consume portal
// context and need one shared provider for sibling sheets to stack.
function RootOverlayProviders({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <WorkspaceToolsModelsProvider>
        <PortalProvider>
          <BottomSheetModalProvider>
            {children}
            <WindowLayoutActionsHost />
            <WorkspaceTabCloseErrorToasts />
          </BottomSheetModalProvider>
        </PortalProvider>
      </WorkspaceToolsModelsProvider>
    </ToastProvider>
  );
}

function RootProviders({ children }: { children: ReactNode }) {
  return (
    <CoreActionsProvider orderOwners={pluginActionOwnerOrder}>
      <ViewportProvider>
        <WindowChromeProvider>
          <KeyboardProvider>
            <KeyboardShiftProvider>
              <RootOverlayProviders>{children}</RootOverlayProviders>
            </KeyboardShiftProvider>
          </KeyboardProvider>
        </WindowChromeProvider>
      </ViewportProvider>
    </CoreActionsProvider>
  );
}

/** Every glyph's stroke, heavier in touch layouts. Glyphs that set their own keep it. */
function IconStrokeProvider({ children }: { children: ReactNode }) {
  const isCompactLayout = useIsCompactFormFactor();
  return (
    <LucideProvider strokeWidth={iconStrokeWidthForLayout(isCompactLayout)}>
      {children}
    </LucideProvider>
  );
}

async function closePreviewForBlockedAgeAccess() {
  await getClientPreviewBridge()?.closeActive?.();
}

function PreviewTree() {
  return (
    <AgeAssuranceGate onAccessBlocked={closePreviewForBlockedAgeAccess}>
      <AddHostProvider>
        <RootProviders>
          <RuntimeProviders>
            {isScreenAskPickerWindow() ? <ScreenAskPickerWindow /> : <AppShell />}
          </RuntimeProviders>
          {/* Chat media opened from a link needs the root action, gesture and chrome providers. */}
          <ChatMediaViewerHost />
          <AppLockGate />
          <LiveReplyTracker />
        </RootProviders>
      </AddHostProvider>
    </AgeAssuranceGate>
  );
}

function RootAppTree() {
  return (
    <GestureHandlerRootView
      style={flexStyle}
      onTouchStart={reportNativeUserActivity}
      onTouchEnd={reportNativeUserActivity}
    >
      <View style={layoutStyles.surfaceFill}>
        <IconStrokeProvider>
          <PreviewTree />
        </IconStrokeProvider>
      </View>
      <LaunchScreen />
    </GestureHandlerRootView>
  );
}

const sharedSnapshotStackOptions = { headerShown: false };

export default function RootLayout() {
  const pathname = usePathname();
  if (isFloatingLiveCardWindow()) {
    // The floating card window draws one card: no host connection, providers or routes. The
    // card comes from Bots, so it keeps the Bots styling scope.
    return (
      <AppearanceProvider>
        <BotsStyleScope>
          <FloatingLiveCardOverlayRoot />
        </BotsStyleScope>
      </AppearanceProvider>
    );
  }
  if (isQuickAskWindow()) {
    // The Quick Ask window is one field: no host connection or routes.
    return (
      <AppearanceProvider>
        <QuickAskWindow />
      </AppearanceProvider>
    );
  }
  if (isPetOverlayWindow()) {
    // The pop-out pet window draws only the pet: no host connection, providers or routes.
    return (
      <BotsStyleScope>
        <PetOverlayRoot />
      </BotsStyleScope>
    );
  }
  if (pathname === "/share" || pathname.startsWith("/share/")) {
    // A shared snapshot never mounts host bootstrap, Studio, agent or pairing providers.
    return (
      <GestureHandlerRootView style={flexStyle}>
        <IconStrokeProvider>
          <AgeAssuranceGate onAccessBlocked={closePreviewForBlockedAgeAccess}>
            <Stack screenOptions={sharedSnapshotStackOptions}>
              <Stack.Screen name="share/[id]" />
            </Stack>
          </AgeAssuranceGate>
        </IconStrokeProvider>
      </GestureHandlerRootView>
    );
  }
  return <NormalRootLayout />;
}

function NormalRootLayout() {
  useEffect(() => installWebScrollbarStyles(), []);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") preloadSettingsRoute();
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        void flushDraftPersistStorage();
      }
    });
    return () => subscription.remove();
  }, []);

  return <RootAppTree />;
}

const layoutStyles = StyleSheet.create((theme) => ({
  surfaceFill: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  windowSidebarToggle: {
    position: "absolute",
    top: 1,
    left: 0,
    zIndex: 20,
    height: HEADER_INNER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: "transparent",
  },
}));
