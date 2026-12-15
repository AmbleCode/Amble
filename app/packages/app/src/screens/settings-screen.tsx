// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AgentMemorySettingsSection } from "@/features/knowledge-and-memory/agent-memory";
import { useSessionStore } from "@/stores/session-store";
import { useSettingsContentPresented } from "@/navigation/settings-presentation";
import { registerRouteLeaveGuard } from "@/navigation/route-leave-guard";
import { AppearanceText as Text } from "@/appearance/text";
import { useHardwareKeyboardPresent } from "@/keyboard";
import { useHostFeature } from "@/runtime/host-features";
import { useAddHost } from "@/hosts/add-host";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  View,
  type PressableStateCallbackType,
} from "react-native";
import { Redirect, useNavigation, useRouter } from "expo-router";
import {
  isSectionListed,
  resolveSectionAccess,
  SECTION_REDIRECT_FALLBACK,
} from "@/screens/settings/section-availability";
import { useFocusEffect, useIsFocused, usePreventRemove } from "expo-router/react-navigation";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  ArrowLeft,
  Settings,
  Palette,
  Server,
  Network,
  Boxes,
  Gauge,
  Keyboard,
  Info,
  Bell,
  Plus,
  FolderOpen,
  FolderGit2,
  SquareTerminal,
  Smartphone,
  Monitor,
  Mic,
  Blocks,
  Cloud,
  FlaskConical,
  Container,
  PanelLeft,
  MessageSquare,
  MessagesSquare,
  ChevronRight,
  Cpu,
  UserRound,
  Wrench,
  CreditCard,
  Layers,
  Laptop,
  Sparkles,
  Watch,
  BotMessageSquare,
} from "lucide-react-native";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { ComboboxTrigger, type ComboboxTriggerState } from "@/components/ui/combobox-trigger";
import {
  EditingTextInput as TextInput,
  type EditingTextInputHandle,
} from "@/components/ui/text-input";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { SidebarSeparator } from "@/components/sidebar/sidebar-separator";
import { HostPicker as SharedHostPicker } from "@/components/hosts/host-picker";
import { HostStatusIcon } from "@/hosts/host-status-icon";
import type { SurfaceBackdrop } from "@/styles/surface-backdrop";
import { SettingsRow, SettingsSection, SettingsSwitch } from "@/components/settings";
import { AppLockSetting } from "@/features/safety/app-lock";
import { AppearanceSection } from "@/screens/settings/appearance/appearance-section";
import { OpenLocationSection } from "@/screens/settings/open-location/open-location-section";
import { ChatSection } from "@/screens/settings/chat/chat-section";
import { SidebarNavSection } from "@/screens/settings/sidebar/sidebar-nav-section";
import { SendingSection } from "@/screens/settings/general/sending-section";
import { SharedChatsSettingsSection } from "@/features/conversations/workspace-share/saved-chats-section";
import {
  WatchSettingsSection,
  watchCompanionModule,
} from "@/features/mobile-viewer/watch-companion/settings/index";
import { useAppSettings, type AppSettings } from "@/hooks/use-settings";
import { useHosts, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  hostDisplayName,
  orderHostsLocalFirst,
  resolveActiveHostServerId,
  type HostProfile,
} from "@/types/host-connection";
import { TitlebarDragRegion } from "@/components/desktop/titlebar-drag-region";
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import { confirmDialog } from "@/utils/confirm-dialog";
import { BackHeader } from "@/components/headers/back-header";
import { PageLayout } from "@/components/page-layout";
import { KeyboardShortcutsSection } from "@/screens/settings/keyboard-shortcuts-section";
import { EditorSection } from "@/screens/settings/editor-section";
import { FilesSection } from "@/screens/settings/files-section";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CommunityLinks } from "@/components/community-links";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DesktopPermissionsSection } from "@/desktop/components/desktop-permissions-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { TerminalSection } from "@/screens/settings/terminal/terminal-section";
import { BrowserSettingsSection } from "@/screens/settings/browser-section";
import { ExternalAppLinksRow } from "@/desktop/components/external-app-links-row";
import { getExternalProtocolApprovalsHandle } from "@/external-protocol";
import { IntegrationsSection } from "@/desktop/components/integrations-section";
import { isElectronRuntime } from "@/desktop/host";
import { useDesktopSettings, type DesktopUpdateMode } from "@/desktop/settings/desktop-settings";
import { useDesktopAppUpdater } from "@/desktop/updates/use-desktop-app-updater";
import { formatVersionWithPrefix } from "@/desktop/updates/desktop-updates";
import { resolveAppVersion } from "@/utils/app-version";
import { openChangelog } from "@/changelog";
import { useAppDiagnosticStore } from "@/diagnostics/store";
import { useToast } from "@/contexts/toast-context";
import { TwoMachineAcceptancePanel } from "@/features/verification/two-machine-acceptance";
import { ErrorHistorySection, type DeviceErrorEntry } from "@/features/diagnostics/error-history";
import { LegalSection } from "@/features/account-billing/legal";
import { AccountListSyncSetting } from "@/features/account-billing/account-list-sync";
import { NotificationSettings } from "@/features/navigation/notifications";
import { ProductHelpSection } from "@/features/navigation/product-help";
import { markSettingsBody, markSettingsShell } from "@/features/navigation/settings-timing";
import {
  SELF_REPORTING_SECTIONS,
  abandonSectionSwitch,
  markSectionSwitch,
  reportSectionContent,
} from "@/features/navigation/settings-timing";
import { useReferralCode } from "@/features/account-billing/subscriptions";
import { AccountSettingsPage } from "@/screens/settings/account-page";
import { BillingSettingsPage } from "@/screens/settings/billing-page";
import { HostAiAgentsPage } from "@/screens/settings/ai-agents-page";
import { aiAgentsTabForHostSection } from "@/screens/settings/ai-agents-tabs";
import {
  hostDestinationSlug,
  renderAiAgentsSection,
  renderAmbleHostSection,
} from "@/features/host-presence/host-settings";
import { settingsStyles } from "@/styles/settings";
import { loadThinkingCue } from "@/voice/thinking-cue";
import { useVoiceAudioEngineOptional } from "@/contexts/voice-context";
import {
  LANGUAGE_OPTIONS,
  formatLanguageOptionLabel,
  parseAppLanguage,
  type AppLanguage,
  type SupportedLocale,
} from "@/i18n/locales";
import { PairDeviceHeaderAction } from "@/devices";
import {
  HostRemoteDesktopPage,
  HostToolsPage,
  HostAgentProfilesPage,
  HostDaemonPage,
  HostProvidersPage,
  HostUsagePage,
  HostTerminalsPage,
} from "@/screens/settings/host-page";
import { HostPairDeviceAdminPage } from "@/screens/settings/amble-host-pages";
import { AmbleCloudSettingsPage } from "@/features/cloud/amble-cloud";
import { isExperimentsAvailable } from "@/screens/settings/experiments-availability";
import {
  HOST_TASK_GROUPS,
  groupSettingsItems,
  orderRailItems,
  shouldShowGroupLabel,
} from "@/screens/settings/task-groups";
import { searchSettings, type SettingsSearchResult } from "@/screens/settings/settings-search";
import { buildSettingsSearchIndex } from "@/screens/settings/settings-search-build";
import {
  clearSettingsReveal,
  requestSettingsReveal,
  settingsSearchRevealRequest,
  useSettingsRevealIntent,
} from "@/screens/settings/settings-reveal";
import {
  resolveRevealView,
  shouldConsumeSettingsReveal,
} from "@/screens/settings/settings-reveal-match";
import { usePluginDisplayName } from "@/plugins/plugin-list";
import { ClientHostDetailPage, ClientHostsSection } from "@/screens/settings/client-hosts-page";
import {
  pluginExecutionApprovals,
  usePluginExecutionApprovalBypass,
  usePluginExecutionBypassDisableUnsaved,
} from "@/plugins/execution-approval";
import {
  PluginGalleryMenu,
  PluginGalleryPage,
  PluginPage,
  type PluginPageSubject,
} from "@/plugins/gallery";
import { HostVoicePage } from "@/screens/settings/voice/voice-page";
import { HostedVoiceSection } from "@/screens/settings/voice/hosted-voice-section";
import ProjectsScreen from "@/screens/projects-screen";
import ProjectSettingsScreen from "@/screens/project-settings-screen";
import { ProviderDetailPage } from "@/provider-settings";
import {
  SETTINGS_DESKTOP_DETAIL_MIN_WIDTH,
  SETTINGS_DESKTOP_SIDEBAR_WIDTH,
  useIsCompactFormFactor,
} from "@/constants/layout";
import { density, densityIconSize } from "@/styles/density";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import {
  type EnableBuiltInDaemonOption,
  useEnableBuiltInDaemonOption,
} from "@/desktop/hooks/use-enable-built-in-daemon-option";
import {
  buildClientHostSettingsRoute,
  buildSettingsHostSectionRoute,
  buildSettingsSectionRoute,
  type HostSectionSlug,
  type SettingsSectionSlug,
} from "@/utils/host-routes";
import {
  selectSettingsHost,
  useSettingsHostSelection,
  useSettingsSidebarScroll,
} from "@/navigation/settings-presentation";
import { returnFromSettings, type SettingsView } from "@/navigation/settings-navigation";
import { isNative, isWeb } from "@/constants/platform";
import { useOpenOnboarding } from "@/onboarding";

// ---------------------------------------------------------------------------
// View model
// ---------------------------------------------------------------------------

interface SidebarSectionItem {
  id: SettingsSectionSlug;
  labelKey: string;
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  desktopOnly?: boolean;
  webOnly?: boolean;
  hardwareKeyboardOnly?: boolean;
  /** Listed only where the optional Apple Watch companion module is present. */
  requiresWatchCompanion?: boolean;
  /** The page body, for pages that need nothing from the settings screen. */
  Content?: ComponentType;
}

const SIDEBAR_SECTION_ITEMS: SidebarSectionItem[] = [
  {
    id: "account",
    labelKey: "settings.sections.account",
    icon: UserRound,
    Content: AccountSettingsPage,
  },
  {
    id: "billing",
    labelKey: "settings.sections.billing",
    icon: CreditCard,
    Content: BillingSettingsPage,
  },
  {
    id: "amble-cloud",
    labelKey: "ambleCloud.title",
    icon: Cloud,
    Content: AmbleCloudSettingsPage,
  },
  { id: "general", labelKey: "settings.sections.general", icon: Settings },
  {
    id: "watch",
    labelKey: "settings.sections.watch",
    icon: Watch,
    requiresWatchCompanion: true,
    Content: WatchSettingsSection,
  },
  { id: "hosts", labelKey: "settings.sections.hosts", icon: Laptop },
  {
    id: "appearance",
    labelKey: "settings.sections.appearance",
    icon: Palette,
    Content: AppearanceSection,
  },
  {
    id: "sidebar",
    labelKey: "settings.sections.sidebar",
    icon: PanelLeft,
    Content: SidebarNavSection,
  },
  { id: "chat", labelKey: "settings.sections.chatAndPanes", icon: MessageSquare },
  {
    id: "shared-chats",
    labelKey: "sharedChat.sectionTitle",
    icon: MessagesSquare,
    Content: SharedChatsSettingsSection,
  },
  {
    id: "shortcuts",
    labelKey: "settings.sections.shortcuts",
    icon: Keyboard,
    hardwareKeyboardOnly: true,
    Content: KeyboardShortcutsSection,
  },
  {
    id: "notifications",
    labelKey: "settings.sections.notifications",
    icon: Bell,
  },
  { id: "about", labelKey: "settings.sections.about", icon: Info },
];

function isSectionAvailable(
  item: SidebarSectionItem,
  isDesktopApp: boolean,
  hardwareKeyboardPresent: boolean,
  watchCompanionAvailable: boolean,
): boolean {
  return isSectionListed(item, {
    isDesktopApp,
    isWeb,
    hardwareKeyboardPresent,
    watchCompanionAvailable,
  });
}

interface HostSectionItem {
  id: HostSectionSlug;
  labelKey: string;
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
}

const HOST_SECTION_ITEMS: HostSectionItem[] = [
  { id: "ai", labelKey: "settings.aiAgents.title", icon: Cpu },
  { id: "bots", labelKey: "botsSettings.title", icon: BotMessageSquare },
  { id: "providers", labelKey: "settings.hostSections.providers", icon: Boxes },
  { id: "agent-profiles", labelKey: "settings.hostSections.agentProfiles", icon: Layers },
  { id: "tools", labelKey: "settings.hostSections.tools", icon: Sparkles },
  { id: "projects", labelKey: "settings.projects", icon: FolderOpen },
  { id: "workspaces", labelKey: "settings.hostSections.workspaces", icon: FolderGit2 },
  { id: "voice", labelKey: "settings.hostSections.voice", icon: Mic },
  { id: "usage", labelKey: "settings.hostSections.usage", icon: Gauge },
  { id: "terminals", labelKey: "settings.hostSections.terminals", icon: SquareTerminal },
  { id: "plugins", labelKey: "settings.hostSections.plugins", icon: Blocks },
  { id: "amble-tools", labelKey: "settings.ambleTools.title", icon: Wrench },
  { id: "containers", labelKey: "settings.hostSections.containers", icon: Container },
  { id: "experiments", labelKey: "settings.aiAgents.tabs.experiments", icon: FlaskConical },
  { id: "integrations", labelKey: "settings.hostSections.connections", icon: Network },
  { id: "performance", labelKey: "settings.hostSections.performance", icon: Gauge },
  { id: "remote-desktop", labelKey: "workspace.tabs.fallback.remoteDesktop", icon: Monitor },
  { id: "devices", labelKey: "devices.title", icon: Smartphone },
  { id: "daemon", labelKey: "settings.hostSections.daemon", icon: Server },
];

function renderHostSettingsContent(view: Extract<SettingsView, { kind: "host" }>): ReactNode {
  const ambleSection = renderAmbleHostSection(view);
  if (ambleSection !== undefined) return ambleSection;
  const aiSection = renderAiAgentsSection(view);
  if (aiSection !== undefined) return aiSection;
  switch (view.section) {
    case "providers":
      return <HostProvidersPage serverId={view.serverId} />;
    case "ai":
      return <HostAiAgentsPage serverId={view.serverId} initialTab="agentSoftware" />;
    case "agent-profiles":
      // Rendered directly by SettingsDetailPane so AgentProfilesPage owns its wide PageLayout + drawer split.
      return null;
    case "tools":
      return <HostToolsPage serverId={view.serverId} />;
    case "projects":
      return <ProjectsScreen serverId={view.serverId} canManageHost />;
    case "workspaces":
      return <ProjectsScreen serverId={view.serverId} canManageHost revealWorkspaces />;
    case "voice":
      return (
        <>
          <HostVoicePage serverId={view.serverId} />
          <HostedVoiceSection serverId={view.serverId} />
        </>
      );
    case "usage":
      return <HostUsagePage serverId={view.serverId} />;
    case "terminals":
      return <HostTerminalsPage serverId={view.serverId} />;
    case "memory":
      return <AgentMemorySettingsSection serverId={view.serverId} />;
    case "plugins":
      return <PluginGalleryPage serverId={view.serverId} />;
    case "remote-desktop":
      return <HostRemoteDesktopPage serverId={view.serverId} canManageHost />;
    case "devices":
      return <HostPairDeviceAdminPage serverId={view.serverId} />;
    case "experiments":
    case "daemon":
    default:
      return <HostDaemonPage serverId={view.serverId} />;
  }
}

// ---------------------------------------------------------------------------
// Trigger + sidebar style helpers
// ---------------------------------------------------------------------------

function sidebarItemStyle({
  hovered,
  pressed,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [
    sidebarStyles.item,
    Boolean(hovered) && sidebarStyles.itemHovered,
    pressed && sidebarStyles.itemPressed,
  ];
}

function selectedSidebarItemStyle({
  hovered,
  pressed,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [
    sidebarStyles.item,
    Boolean(hovered) && sidebarStyles.itemHovered,
    sidebarStyles.itemSelected,
    pressed && sidebarStyles.itemPressed,
  ];
}

function getActiveLocale(language: string | undefined): SupportedLocale {
  const parsed = parseAppLanguage(language);
  return parsed && parsed !== "system" ? parsed : "en";
}

// ---------------------------------------------------------------------------
// Section components
// ---------------------------------------------------------------------------

interface GeneralSectionProps {
  settings: AppSettings;
  handleLanguageChange: (language: AppLanguage) => void;
}

interface LanguageMenuItemProps {
  value: AppLanguage;
  activeLocale: SupportedLocale;
  selected: boolean;
  onChange: (value: AppLanguage) => void;
}

function LanguageMenuItem({ value, activeLocale, selected, onChange }: LanguageMenuItemProps) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => {
    onChange(value);
  }, [onChange, value]);
  const option = LANGUAGE_OPTIONS.find((entry) => entry.value === value);
  const label = option
    ? formatLanguageOptionLabel(option, activeLocale, t(option.labelKey))
    : value;

  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {label}
    </DropdownMenuItem>
  );
}

function GeneralSection({ settings, handleLanguageChange }: GeneralSectionProps) {
  const { t, i18n } = useTranslation();
  const activeLocale = getActiveLocale(i18n.language);
  const selectedLanguageOption = LANGUAGE_OPTIONS.find(
    (option) => option.value === settings.language,
  );
  const selectedLanguageLabel = selectedLanguageOption
    ? formatLanguageOptionLabel(
        selectedLanguageOption,
        activeLocale,
        t(selectedLanguageOption.labelKey),
      )
    : settings.language;
  return (
    <>
      <SettingsSection title={t("settings.general.title")} heading={false}>
        <View style={settingsStyles.card}>
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>{t("settings.general.language.label")}</Text>
              <Text style={settingsStyles.rowHint}>
                {t("settings.general.language.description")}
              </Text>
            </View>
            <DropdownMenu>
              <DropdownTrigger
                accessibilityRole="button"
                accessibilityLabel={selectedLanguageLabel}
              >
                {selectedLanguageLabel}
              </DropdownTrigger>
              <DropdownMenuContent side="bottom" align="end" width={300}>
                {LANGUAGE_OPTIONS.map((option) => (
                  <LanguageMenuItem
                    key={option.value}
                    value={option.value}
                    activeLocale={activeLocale}
                    selected={settings.language === option.value}
                    onChange={handleLanguageChange}
                  />
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </View>
          {isNative ? null : <ShowSetupAgainRow />}
          <SidebarHapticsRow />
          <PluginExecutionBypassRow />
          {getExternalProtocolApprovalsHandle() ? <ExternalAppLinksRow /> : null}
          <AppLockSetting />
        </View>
      </SettingsSection>
      <SettingsSection title={t("settings.general.syncSection")} testID="settings-general-sync">
        <View style={settingsStyles.card}>
          <AccountListSyncSetting />
        </View>
      </SettingsSection>
    </>
  );
}

/** Only phones on iOS tick, so nothing else is offered the switch. */
function SidebarHapticsRow() {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (sidebarHaptics: boolean) => void updateSettings({ sidebarHaptics }),
    [updateSettings],
  );
  if (Platform.OS !== "ios" || !isCompact) return null;
  return (
    <SettingsSwitch
      testID="settings-sidebar-haptics"
      label={t("settings.general.sidebarHaptics.label")}
      hint={t("settings.general.sidebarHaptics.description")}
      value={settings.sidebarHaptics}
      onValueChange={change}
    />
  );
}

function ShowSetupAgainRow() {
  const { t } = useTranslation();
  const openOnboarding = useOpenOnboarding();
  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("settings.general.setup.label")}</Text>
        <Text style={settingsStyles.rowHint}>{t("settings.general.setup.description")}</Text>
      </View>
      <Button variant="secondary" onPress={openOnboarding ?? undefined} disabled={!openOnboarding}>
        {t("settings.general.setup.action")}
      </Button>
    </View>
  );
}

function PluginExecutionBypassRow() {
  const { t } = useTranslation();
  const bypass = usePluginExecutionApprovalBypass();
  const disableUnsaved = usePluginExecutionBypassDisableUnsaved();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistBypass = useCallback(
    async (enabled: boolean) => {
      setSaving(true);
      setSaveError(null);
      try {
        await pluginExecutionApprovals.setBypassEnabled(enabled);
      } catch {
        if (!mountedRef.current) return;
        setSaveError(t("common.errors.unableToSave"));
      } finally {
        if (mountedRef.current) {
          setSaving(false);
        }
      }
    },
    [t],
  );

  const handleChange = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        setConfirming(true);
        return;
      }
      void persistBypass(false);
    },
    [persistBypass],
  );

  const handleCancel = useCallback(() => {
    setConfirming(false);
  }, []);

  const handleConfirm = useCallback(() => {
    setConfirming(false);
    void persistBypass(true);
  }, [persistBypass]);

  const handleRetryDisable = useCallback(() => {
    void persistBypass(false);
  }, [persistBypass]);

  const confirmHeader = useMemo<SheetHeader>(
    () => ({ title: t("settings.general.pluginExecutionBypass.confirmTitle") }),
    [t],
  );

  const label = t("settings.general.pluginExecutionBypass.label");
  const hint = t("settings.general.pluginExecutionBypass.description");
  const visibleError = saveError ?? (disableUnsaved ? t("common.errors.unableToSave") : undefined);

  return (
    <>
      {disableUnsaved ? (
        <SettingsRow
          label={label}
          hint={hint}
          error={visibleError}
          testID="settings-plugin-execution-bypass-row"
        >
          <View style={styles.bypassControls}>
            <Button variant="outline" onPress={handleRetryDisable} disabled={saving}>
              {t("common.actions.retry")}
            </Button>
            <Switch
              value={bypass}
              onValueChange={handleChange}
              disabled={saving}
              accessibilityLabel={label}
            />
          </View>
        </SettingsRow>
      ) : (
        <SettingsSwitch
          label={label}
          hint={hint}
          value={bypass}
          onValueChange={handleChange}
          disabled={saving}
          error={visibleError}
          testID="settings-plugin-execution-bypass-row"
        />
      )}
      {confirming ? (
        <AdaptiveModalSheet
          header={confirmHeader}
          visible
          onClose={handleCancel}
          testID="plugin-execution-bypass-confirm-modal"
        >
          <Text style={styles.confirmText}>
            {t("settings.general.pluginExecutionBypass.confirmMessage")}
          </Text>
          <View style={styles.confirmActions}>
            <Button variant="secondary" style={FLEX_1_STYLE} onPress={handleCancel}>
              {t("common.actions.cancel")}
            </Button>
            <Button
              variant="destructive"
              style={FLEX_1_STYLE}
              onPress={handleConfirm}
              testID="plugin-execution-bypass-confirm"
            >
              {t("settings.general.pluginExecutionBypass.confirmAction")}
            </Button>
          </View>
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

interface DiagnosticsSectionProps {
  primaryServerId: string | null;
  voiceAudioEngine: ReturnType<typeof useVoiceAudioEngineOptional>;
  isPlaybackTestRunning: boolean;
  playbackTestResult: string | null;
  handlePlaybackTest: () => Promise<void>;
}

function DiagnosticsSection({
  primaryServerId,
  voiceAudioEngine,
  isPlaybackTestRunning,
  playbackTestResult,
  handlePlaybackTest,
}: DiagnosticsSectionProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const openAppDiagnostic = useAppDiagnosticStore((state) => state.open);
  const [acceptanceOpen, setAcceptanceOpen] = useState(false);
  const openAcceptance = useCallback(() => setAcceptanceOpen(true), []);
  const closeAcceptance = useCallback(() => setAcceptanceOpen(false), []);
  const handlePlayPress = useCallback(() => {
    void handlePlaybackTest();
  }, [handlePlaybackTest]);
  const handleErrorFollowUp = useCallback(
    (_entry: DeviceErrorEntry, action: "retry" | "regrant" | "restart") => {
      if (action === "regrant") {
        toast.show(t("settings.diagnostics.errorHistory.followUpRegrant"));
      } else if (action === "restart") {
        toast.show(t("settings.diagnostics.errorHistory.followUpRestart"));
      } else {
        toast.show(t("settings.diagnostics.errorHistory.followUpRetry"));
      }
    },
    [t, toast],
  );
  return (
    <>
      <SettingsSection title={t("settings.diagnostics.title")}>
        <View style={settingsStyles.card}>
          <View style={settingsStyles.row} testID="app-diagnostic-row">
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>{t("settings.diagnostics.app.rowTitle")}</Text>
              <Text style={settingsStyles.rowHint}>{t("settings.diagnostics.app.rowHint")}</Text>
            </View>
            <Button variant="secondary" onPress={openAppDiagnostic}>
              {t("settings.diagnostics.app.run")}
            </Button>
          </View>
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>{t("settings.diagnostics.testAudio")}</Text>
              {playbackTestResult ? (
                <Text style={settingsStyles.rowHint}>{playbackTestResult}</Text>
              ) : null}
            </View>
            <Button
              variant="secondary"
              onPress={handlePlayPress}
              disabled={!voiceAudioEngine || isPlaybackTestRunning}
            >
              {isPlaybackTestRunning
                ? t("settings.diagnostics.playing")
                : t("settings.diagnostics.playTest")}
            </Button>
          </View>
          <View
            style={[settingsStyles.row, settingsStyles.rowBorder, styles.diagnosticCheckRow]}
            testID="two-machine-diagnostics-row"
          >
            <View style={[settingsStyles.rowContent, styles.diagnosticCheckContent]}>
              <Text style={settingsStyles.rowTitle}>Two-computer checks</Text>
              <Text style={settingsStyles.rowHint}>
                Automatically check both computers and see what needs attention.
              </Text>
              {!primaryServerId ? (
                <Text style={settingsStyles.rowHint}>Connect a computer to run checks.</Text>
              ) : null}
            </View>
            <Button
              variant="secondary"
              onPress={openAcceptance}
              disabled={!primaryServerId}
              testID="two-machine-open-checks"
            >
              Run checks
            </Button>
          </View>
        </View>
      </SettingsSection>
      {acceptanceOpen && primaryServerId ? (
        <TwoMachineAcceptancePanel primaryServerId={primaryServerId} onClose={closeAcceptance} />
      ) : null}
      <ErrorHistorySection onFollowUp={handleErrorFollowUp} />
    </>
  );
}

function normalizeVersion(version: string | null | undefined): string | null {
  const trimmed = version?.trim();
  if (!trimmed) return null;
  return trimmed.replace(/^v/i, "");
}

/** Every paired computer and the version it runs, with a mismatch called out. */
function ConnectedHostsSection() {
  const { t } = useTranslation();
  const hosts = useHosts();
  const clientVersion = resolveAppVersion();
  if (hosts.length === 0) {
    return null;
  }
  return (
    <SettingsSection title={t("settings.about.connectedHosts")}>
      <View style={settingsStyles.card}>
        {hosts.map((host, index) => (
          <HostVersionRow
            key={host.serverId}
            host={host}
            showBorder={index > 0}
            clientVersion={clientVersion}
          />
        ))}
      </View>
    </SettingsSection>
  );
}

function HostVersionRow({
  host,
  showBorder,
  clientVersion,
}: {
  host: HostProfile;
  showBorder: boolean;
  clientVersion: string | null;
}) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(host.serverId);
  const daemonVersion = useSessionStore(
    (state) => state.sessions[host.serverId]?.serverInfo?.version ?? null,
  );
  const normalizedHost = normalizeVersion(daemonVersion);
  const normalizedClient = normalizeVersion(clientVersion);
  const isMismatch =
    normalizedHost !== null && normalizedClient !== null && normalizedHost !== normalizedClient;
  let valueText: string;
  if (!isConnected) {
    valueText = t("settings.about.offline");
  } else if (normalizedHost) {
    valueText = formatVersionWithPrefix(normalizedHost);
  } else {
    valueText = "â€”";
  }
  return (
    <View style={[settingsStyles.row, showBorder && settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle} numberOfLines={1}>
          {host.label}
        </Text>
        {isMismatch ? (
          <Text style={settingsStyles.rowHint}>{t("settings.about.versionDiffers")}</Text>
        ) : null}
      </View>
      <Text style={[styles.aboutValue, isMismatch && styles.aboutVersionMismatch]}>
        {valueText}
      </Text>
    </View>
  );
}

interface AboutSectionProps {
  appVersionText: string;
  isDesktopApp: boolean;
  serverId: string | null;
  diagnostics: DiagnosticsSectionProps;
}

function AboutSection({ appVersionText, isDesktopApp, serverId, diagnostics }: AboutSectionProps) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const connected = useHostRuntimeIsConnected(serverId ?? "");
  const canChangeProjects = useSessionStore((state) =>
    Boolean(
      serverId && state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write"),
    ),
  );
  const computer = hosts.find((host) => host.serverId === serverId);
  const helpContext = useMemo(
    () => ({
      computerName: computer ? hostDisplayName(computer) : undefined,
      connected,
      canChangeProjects,
    }),
    [computer, connected, canChangeProjects],
  );
  // One cached billing-owned code, read when About mounts. About never calls billing itself
  // and never polls, so sharing a link cannot start a read loop.
  const referralCode = useReferralCode();
  return (
    <>
      <SettingsSection title={t("settings.about.title")} heading={false}>
        <View style={settingsStyles.card}>
          <View style={settingsStyles.row} testID="settings-about-app-version">
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>{t("settings.about.appVersion")}</Text>
              <Text style={settingsStyles.rowHint}>{t("settings.about.thisDevice")}</Text>
            </View>
            <Text style={styles.aboutValue}>{appVersionText}</Text>
          </View>
          <WhatsNewRow />
          {isDesktopApp ? <DesktopAppUpdateRow /> : null}
        </View>
      </SettingsSection>
      <ConnectedHostsSection />
      <ProductHelpSection context={helpContext} referralCode={referralCode} />
      <DiagnosticsSection {...diagnostics} />
      <View style={styles.aboutCommunity}>
        <CommunityLinks />
      </View>
      <LegalSection />
    </>
  );
}

function WhatsNewRow() {
  const { t } = useTranslation();
  const { theme } = useUnistyles();

  return (
    <Pressable
      style={[settingsStyles.row, settingsStyles.rowBorder]}
      onPress={openChangelog}
      accessibilityRole="button"
      testID="settings-whats-new"
    >
      {({ hovered }: PressableStateCallbackType & { hovered?: boolean }) => (
        <>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("changelog.title")}</Text>
            <Text style={settingsStyles.rowHint}>{t("settings.about.whatsNewHint")}</Text>
          </View>
          <ChevronRight
            size={theme.iconSize.sm}
            color={hovered ? theme.colors.foreground : theme.colors.foregroundMuted}
          />
        </>
      )}
    </Pressable>
  );
}

function getUpdateButtonLabel(
  t: TFunction,
  input: {
    isInstalling: boolean;
    isDownloading: boolean;
    isActionable: boolean;
    readyToInstall: boolean;
    latestVersion: string | null | undefined;
  },
): string {
  if (input.isInstalling) {
    return input.isDownloading
      ? t("settings.about.updates.downloading")
      : t("settings.about.updates.installing");
  }
  if (input.isActionable && !input.readyToInstall) {
    if (input.latestVersion) {
      return t("settings.about.updates.downloadTo", {
        version: formatVersionWithPrefix(input.latestVersion),
      });
    }
    return t("settings.about.updates.download");
  }
  if (input.latestVersion) {
    return t("settings.about.updates.updateTo", {
      version: formatVersionWithPrefix(input.latestVersion),
    });
  }
  return t("settings.about.updates.update");
}

function getUpdateModeDescription(t: TFunction, mode: DesktopUpdateMode): string {
  if (mode === "off") return t("settings.about.autoUpdate.descriptions.off");
  if (mode === "notify") return t("settings.about.autoUpdate.descriptions.notify");
  return t("settings.about.autoUpdate.descriptions.automatic");
}

function getUpdateConfirmDialogCopy(t: TFunction, isUpdateReady: boolean) {
  if (isUpdateReady) {
    return {
      title: t("settings.about.updates.installTitle"),
      message: t("settings.about.updates.installMessage"),
      confirmLabel: t("settings.about.updates.installConfirm"),
      cancelLabel: t("common.actions.cancel"),
    };
  }
  return {
    title: t("settings.about.updates.downloadTitle"),
    message: t("settings.about.updates.downloadMessage"),
    confirmLabel: t("settings.about.updates.downloadConfirm"),
    cancelLabel: t("common.actions.cancel"),
  };
}

function DesktopUpdateProgressBar({ percent }: { percent: number }) {
  const accessibilityValue = useMemo(() => ({ min: 0, max: 100, now: percent }), [percent]);
  const fillStyle = useMemo(
    () => [styles.aboutUpdateProgressFill, { width: `${percent}%` as const }],
    [percent],
  );

  return (
    <View
      style={styles.aboutUpdateProgressTrack}
      accessibilityRole="progressbar"
      accessibilityValue={accessibilityValue}
      testID="settings-about-update-progress"
    >
      <View style={fillStyle} />
    </View>
  );
}

function DesktopAppUpdateRow() {
  const { t } = useTranslation();
  const {
    settings: desktopSettings,
    isLoading: isLoadingDesktopSettings,
    updateSettings: updateDesktopSettings,
  } = useDesktopSettings();
  const updateMode = desktopSettings.updates.mode;
  const {
    isDesktopApp,
    status,
    statusText,
    availableUpdate,
    downloadProgress,
    errorMessage,
    isChecking,
    isInstalling,
    checkForUpdates,
    installUpdate,
  } = useDesktopAppUpdater();

  useFocusEffect(
    useCallback(() => {
      if (!isDesktopApp || isLoadingDesktopSettings || updateMode === "off") {
        return undefined;
      }
      void checkForUpdates({ intent: "automatic", silent: true });
      return undefined;
    }, [checkForUpdates, isDesktopApp, isLoadingDesktopSettings, updateMode]),
  );

  const handleCheckForUpdates = useCallback(() => {
    if (!isDesktopApp) {
      return;
    }
    void checkForUpdates();
  }, [checkForUpdates, isDesktopApp]);

  const handleUpdateModeChange = useCallback(
    (mode: DesktopUpdateMode) => {
      void updateDesktopSettings({ updates: { mode } });
    },
    [updateDesktopSettings],
  );
  const updateModeOptions = useMemo(
    () => [
      { value: "automatic" as const, label: t("settings.about.autoUpdate.options.automatic") },
      { value: "notify" as const, label: t("settings.about.autoUpdate.options.notify") },
      { value: "off" as const, label: t("settings.about.autoUpdate.options.off") },
    ],
    [t],
  );

  const isUpdateReady = availableUpdate?.readyToInstall === true;
  const isUpdateActionable = status === "available" && availableUpdate?.hasUpdate === true;
  const readyUpdateVersion = isUpdateReady ? availableUpdate?.latestVersion : null;
  const actionableVersion = isUpdateActionable ? availableUpdate?.latestVersion : null;
  const downloadPercent =
    (isInstalling || status === "pending") && downloadProgress
      ? Math.max(0, Math.min(100, Math.round(downloadProgress.percent)))
      : null;

  const handleInstallUpdate = useCallback(() => {
    if (!isDesktopApp) {
      return;
    }

    void confirmDialog(getUpdateConfirmDialogCopy(t, isUpdateReady))
      .then((confirmed) => {
        if (!confirmed) {
          return;
        }
        void installUpdate();
        return;
      })
      .catch((error) => {
        console.error("[Settings] Failed to open app update confirmation", error);
        Alert.alert(
          t("settings.about.updates.alertTitle"),
          t("settings.about.updates.alertMessage"),
        );
      });
  }, [installUpdate, isDesktopApp, isUpdateReady, t]);

  if (!isDesktopApp) {
    return null;
  }

  return (
    <>
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("settings.about.autoUpdate.label")}</Text>
          <Text style={settingsStyles.rowHint}>{getUpdateModeDescription(t, updateMode)}</Text>
        </View>
        <SegmentedControl
          value={updateMode}
          onValueChange={handleUpdateModeChange}
          options={updateModeOptions}
          testID="settings-about-update-mode"
        />
      </View>
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("settings.about.updates.label")}</Text>
          <Text style={settingsStyles.rowHint}>{statusText}</Text>
          {readyUpdateVersion ? (
            <Text style={settingsStyles.rowHint}>
              {t("settings.about.updates.readyToInstall", {
                version: formatVersionWithPrefix(readyUpdateVersion),
              })}
            </Text>
          ) : null}
          {downloadPercent !== null ? <DesktopUpdateProgressBar percent={downloadPercent} /> : null}
          {errorMessage ? <Text style={styles.aboutErrorText}>{errorMessage}</Text> : null}
        </View>
        <View style={styles.aboutUpdateActions}>
          <Button
            variant="outline"
            onPress={handleCheckForUpdates}
            disabled={isChecking || isInstalling}
          >
            {isChecking ? t("settings.about.updates.checking") : t("settings.about.updates.check")}
          </Button>
          <Button
            variant="default"
            onPress={handleInstallUpdate}
            disabled={isChecking || isInstalling || !isUpdateActionable}
          >
            {getUpdateButtonLabel(t, {
              isInstalling,
              isDownloading: isInstalling && downloadProgress != null,
              isActionable: isUpdateActionable,
              readyToInstall: isUpdateReady,
              latestVersion: actionableVersion,
            })}
          </Button>
        </View>
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------

/**
 * Local daemon first, then remaining hosts in their existing order.
 */
function useSortedHosts(hosts: HostProfile[], localServerId: string | null): HostProfile[] {
  return useMemo(() => orderHostsLocalFirst(hosts, localServerId), [hosts, localServerId]);
}

interface SidebarSectionButtonProps {
  itemId: SettingsSectionSlug;
  label: string;
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  isSelected: boolean;
  onSelect: (section: SettingsSectionSlug) => void;
}

// Lighter than lucide's default 2px stroke so the nav reads quieter than the content.
const SIDEBAR_ICON_STROKE_WIDTH = 1.5;

function SidebarSectionButton({
  itemId,
  label,
  icon: IconComponent,
  isSelected,
  onSelect,
}: SidebarSectionButtonProps) {
  const { theme, rt } = useUnistyles();
  const handlePress = useCallback(() => {
    onSelect(itemId);
  }, [onSelect, itemId]);
  const accessibilityState = useMemo(() => ({ selected: isSelected }), [isSelected]);
  const labelStyle = useMemo(
    () => [sidebarStyles.label, isSelected && { color: theme.colors.foreground }],
    [isSelected, theme.colors.foreground],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-current={isSelected ? "location" : undefined}
      onPress={handlePress}
      testID={`settings-section-${itemId}`}
      style={isSelected ? selectedSidebarItemStyle : sidebarItemStyle}
    >
      <IconComponent
        size={densityIconSize(rt, "md")}
        color={isSelected ? theme.colors.foreground : theme.colors.foregroundMuted}
        strokeWidth={SIDEBAR_ICON_STROKE_WIDTH}
      />
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

interface SidebarHostSectionButtonProps {
  itemId: HostSectionSlug;
  label: string;
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  isSelected: boolean;
  onSelect: (section: HostSectionSlug) => void;
}

function SidebarHostSectionButton({
  itemId,
  label,
  icon: IconComponent,
  isSelected,
  onSelect,
}: SidebarHostSectionButtonProps) {
  const { theme, rt } = useUnistyles();
  const handlePress = useCallback(() => {
    onSelect(itemId);
  }, [onSelect, itemId]);
  const accessibilityState = useMemo(() => ({ selected: isSelected }), [isSelected]);
  const labelStyle = useMemo(
    () => [sidebarStyles.label, isSelected && { color: theme.colors.foreground }],
    [isSelected, theme.colors.foreground],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-current={isSelected ? "location" : undefined}
      onPress={handlePress}
      testID={`settings-host-section-${itemId}`}
      style={isSelected ? selectedSidebarItemStyle : sidebarItemStyle}
    >
      <IconComponent
        size={densityIconSize(rt, "md")}
        color={isSelected ? theme.colors.foreground : theme.colors.foregroundMuted}
        strokeWidth={SIDEBAR_ICON_STROKE_WIDTH}
      />
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

interface HostPickerProps {
  activeServerId: string | null;
  sortedHosts: HostProfile[];
  onSelectHost: (serverId: string) => void;
  onAddHost: () => void;
  enableBuiltInDaemonOption: EnableBuiltInDaemonOption;
  layout: "desktop" | "mobile";
}

/**
 * Scopes the host sections to a host. Reuses the canonical sidebar host
 * switcher pattern (left-sidebar.tsx): a quiet row-styled trigger opening a
 * <Combobox>. The local host is listed first, each row shows the connection it
 * is using right now; an "Add host" row is always reachable from the list â€”
 * even with a single host.
 */
function HostPicker({
  activeServerId,
  sortedHosts,
  onSelectHost,
  onAddHost,
  enableBuiltInDaemonOption,
  layout,
}: HostPickerProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<View | null>(null);
  const activeHost =
    sortedHosts.find((host) => host.serverId === activeServerId) ?? sortedHosts[0] ?? null;

  const handleOpen = useCallback(() => setIsOpen(true), []);
  const hostOptionTestID = useCallback(
    (serverId: string) => `settings-host-picker-item-${serverId}`,
    [],
  );
  const triggerStyle = useCallback(
    ({ hovered = false, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      sidebarStyles.pickerTrigger,
      hovered && sidebarStyles.pickerTriggerHovered,
      pressed && sidebarStyles.itemPressed,
    ],
    [],
  );
  const renderTriggerContent = useCallback(
    ({ hovered, pressed }: ComboboxTriggerState) => {
      let backdrop: SurfaceBackdrop;
      if (pressed) {
        backdrop = "surface2";
      } else if (hovered) {
        backdrop = "surfaceSidebarHover";
      } else {
        backdrop = layout === "mobile" ? "surface1" : "surfaceSidebar";
      }
      return (
        <>
          {activeHost ? (
            <HostStatusIcon
              serverId={activeHost.serverId}
              size="md"
              density
              strokeWidth={SIDEBAR_ICON_STROKE_WIDTH}
              backdrop={backdrop}
            />
          ) : null}
          <Text style={sidebarStyles.pickerTriggerLabel} numberOfLines={1}>
            {activeHost?.label ?? t("settings.groups.host")}
          </Text>
        </>
      );
    },
    [activeHost, layout, t],
  );

  return (
    <SharedHostPicker
      hosts={sortedHosts}
      value={activeServerId ?? ""}
      onSelect={onSelectHost}
      open={isOpen}
      onOpenChange={setIsOpen}
      anchorRef={triggerRef}
      includeAddHost
      onAddHost={onAddHost}
      includeEnableBuiltInDaemon={enableBuiltInDaemonOption.visible}
      onEnableBuiltInDaemon={enableBuiltInDaemonOption.onPress}
      showActiveConnection
      searchable={false}
      title={t("settings.hostPicker.switchHost")}
      desktopMinWidth={328}
      addHostTestID="settings-add-host"
      hostOptionTestID={hostOptionTestID}
    >
      <ComboboxTrigger
        ref={triggerRef}
        block
        style={triggerStyle}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={t("settings.hostPicker.switchHost")}
        testID="settings-host-picker"
      >
        {renderTriggerContent}
      </ComboboxTrigger>
    </SharedHostPicker>
  );
}

/** A labelled group of sidebar rows. On compact layouts the rows sit together in one island. */
function SidebarGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <View style={sidebarStyles.group}>
      {label ? <Text style={sidebarStyles.groupLabel}>{label}</Text> : null}
      <View style={sidebarStyles.island}>{children}</View>
    </View>
  );
}

interface SidebarSearchResultButtonProps {
  result: SettingsSearchResult;
  leadingIcon: ReactNode;
  onSelect: (result: SettingsSearchResult) => void;
  onSelectSection: (section: SettingsSectionSlug) => void;
  onSelectHostSection: (section: HostSectionSlug) => void;
  onSelectHost: (serverId: string) => void;
}

function SidebarSearchResultButton({
  result,
  leadingIcon,
  onSelect,
  onSelectSection,
  onSelectHostSection,
  onSelectHost,
}: SidebarSearchResultButtonProps) {
  // A row match names the matched row; a section match names the section.
  const primaryLabel = result.matchText ?? result.label;
  const handlePress = useCallback(() => {
    // Navigate first so any user-navigation cancellation runs before the reveal
    // intent is requested for the destination.
    if (result.kind === "app") onSelectSection(result.id as SettingsSectionSlug);
    else if (result.kind === "host-section") onSelectHostSection(result.id as HostSectionSlug);
    else if (result.serverId) onSelectHost(result.serverId);
    onSelect(result);
  }, [onSelect, onSelectHost, onSelectHostSection, onSelectSection, result]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={primaryLabel}
      testID={`settings-search-result-${result.kind}-${result.id}`}
      onPress={handlePress}
      style={sidebarItemStyle}
    >
      <View style={sidebarStyles.searchResultIcon}>{leadingIcon}</View>
      <View style={sidebarStyles.searchResultText}>
        <Text style={sidebarStyles.searchResultLabel} numberOfLines={1}>
          {primaryLabel}
        </Text>
        {result.path ? (
          <Text style={sidebarStyles.searchResultPath} numberOfLines={1}>
            {result.path}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** A collapsible scope heading ("This device", "Computers"). Collapsing never unmounts a page. */
function SidebarScopeHeader({
  label,
  expanded,
  onToggle,
  testID,
}: {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  testID: string;
}) {
  const { theme } = useUnistyles();
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      aria-expanded={expanded}
      onPress={onToggle}
      testID={testID}
      style={sidebarStyles.scopeHeader}
    >
      <View style={sidebarStyles.scopeHeaderCopy}>
        <Text style={sidebarStyles.groupLabel}>{label}</Text>
      </View>
      <View
        style={[
          sidebarStyles.scopeChevronSlot,
          expanded ? sidebarStyles.scopeChevronExpanded : sidebarStyles.scopeChevronCollapsed,
        ]}
      >
        <ChevronRight size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
      </View>
    </Pressable>
  );
}

interface SettingsSidebarProps {
  view: SettingsView;
  onSelectSection: (section: SettingsSectionSlug) => void;
  onSelectHostSection: (section: HostSectionSlug) => void;
  onSelectHost: (serverId: string) => void;
  onAddHost: () => void;
  onBackToWorkspace: () => void;
  activeHostServerId: string | null;
  layout: "desktop" | "mobile";
}

function SettingsSidebar({
  view,
  onSelectSection,
  onSelectHostSection,
  onSelectHost,
  onAddHost,
  onBackToWorkspace,
  activeHostServerId,
  layout,
}: SettingsSidebarProps) {
  const { theme, rt } = useUnistyles();
  const { t } = useTranslation();
  const hosts = useHosts();
  const localServerId = useLocalDaemonServerId();
  const sortedHosts = useSortedHosts(hosts, localServerId);
  const hasHosts = sortedHosts.length > 0;
  const enableBuiltInDaemonOption = useEnableBuiltInDaemonOption();
  const isDesktopApp = isElectronRuntime();
  const hardwareKeyboardPresent = useHardwareKeyboardPresent();
  const watchCompanionAvailable = useMemo(() => watchCompanionModule() !== null, []);
  // The Amble Cloud row stays reachable signed out: bring your own cloud needs no account.
  // The page itself omits the hosted-account controls until sign-in.
  const items = SIDEBAR_SECTION_ITEMS.filter((item) =>
    isSectionAvailable(item, isDesktopApp, hardwareKeyboardPresent, watchCompanionAvailable),
  );
  const remoteAppAvailable = useHostFeature(activeHostServerId, "streamRemoteApp");
  const wholeDesktopAvailable = useHostFeature(activeHostServerId, "streamWholeDesktop");
  const containersAvailable = useHostFeature(activeHostServerId, "temporaryContainers");
  const experimentsAvailable = useMemo(() => isExperimentsAvailable(), []);
  const hostSectionItems = HOST_SECTION_ITEMS.filter(
    (item) =>
      (item.id !== "remote-desktop" || remoteAppAvailable || wholeDesktopAvailable) &&
      (item.id !== "containers" || containersAvailable) &&
      (item.id !== "experiments" || experimentsAvailable),
  );
  // This device's preferences, account services and Support are separate groups; the
  // computer's pages are grouped by task. Rows a platform or computer lacks are dropped.
  const railItems = useMemo(() => orderRailItems(items), [items]);
  const hostGroups = useMemo(
    () => groupSettingsItems(hostSectionItems, HOST_TASK_GROUPS),
    [hostSectionItems],
  );
  const activeScope: "device" | "computer" =
    view.kind === "section" || view.kind === "root" ? "device" : "computer";
  // The active route's scope is open and the other starts collapsed. Manual disclosure never
  // changes the destination or unmounts a page.
  const [deviceOpen, setDeviceOpen] = useState(activeScope === "device");
  const [computerOpen, setComputerOpen] = useState(activeScope === "computer");
  useEffect(() => {
    if (activeScope === "device") setDeviceOpen(true);
    else setComputerOpen(true);
  }, [activeScope]);
  const toggleDeviceScope = useCallback(() => setDeviceOpen((open) => !open), []);
  const toggleComputerScope = useCallback(() => setComputerOpen((open) => !open), []);
  const insets = useSafeAreaInsets();
  const isDesktop = layout === "desktop";
  const sidebarScroll = useSettingsSidebarScroll(isDesktop);
  const outerContainerStyle = useMemo(
    () => [isDesktop ? sidebarStyles.desktopContainer : sidebarStyles.mobileContainer],
    [isDesktop],
  );
  const innerContainerStyle = useMemo(
    () => [{ flex: 1 }, isDesktop ? { paddingTop: insets.top } : null],
    [insets.top, isDesktop],
  );
  let selectedSectionId: SettingsSectionSlug | null = null;
  if (view.kind === "section") {
    selectedSectionId = view.section;
  } else if (view.kind === "clientHost") {
    selectedSectionId = "hosts";
  }
  let selectedHostSection: HostSectionSlug | null = null;
  if (view.kind === "host") {
    // A slug that opens another destination's page (providers, usage, extensions, ...)
    // highlights that destination; a retained Experiments link on an official build presents
    // Overview. The sidebar must highlight what the page shows.
    selectedHostSection = hostDestinationSlug(view.section);
    if (view.section === "experiments" && !experimentsAvailable) selectedHostSection = "daemon";
  }
  if (view.kind === "project") selectedHostSection = "projects";
  if (view.kind === "provider") selectedHostSection = "providers";
  if (view.kind === "plugin" || view.kind === "pluginListing") selectedHostSection = "plugins";

  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<EditingTextInputHandle>(null);
  const clearSearch = useCallback(() => {
    searchInputRef.current?.reset();
    setSearchQuery("");
  }, []);
  const normalizedSearch = searchQuery.trim();
  // A row-level match carries a scoped reveal intent to the destination owner, which survives
  // compact root-to-detail navigation (the sidebar unmounts).
  const handleSearchResultSelect = useCallback(
    (result: SettingsSearchResult) => {
      clearSearch();
      const request = settingsSearchRevealRequest(result);
      if (request) requestSettingsReveal(request);
    },
    [clearSearch],
  );
  const searchIndex = useMemo(
    () =>
      buildSettingsSearchIndex({
        t,
        appDestinations: items,
        hostDestinations: hostSectionItems.filter((item) =>
          hostGroups.some((group) => group.items.some((entry) => entry.id === item.id)),
        ),
        hosts: sortedHosts.map((host) => ({
          serverId: host.serverId,
          label: hostDisplayName(host),
        })),
        hostServerId: activeHostServerId,
        isNative,
        isDesktopApp,
        appScopeLabel: t("settings.groups.thisDevice"),
        hostScopeLabel: t("settings.groups.computer"),
      }),
    [activeHostServerId, hostGroups, hostSectionItems, isDesktopApp, items, sortedHosts, t],
  );
  const searchResults = useMemo(
    () => searchSettings(searchIndex, normalizedSearch),
    [normalizedSearch, searchIndex],
  );
  // The glyph leads the row: "Aa" for typography, "</>" for code, the destination's own icon
  // otherwise.
  const searchResultLeadingIcon = useCallback(
    (result: SettingsSearchResult): ReactNode => {
      if (result.icon === "text") {
        return <Text style={sidebarStyles.searchResultGlyph}>Aa</Text>;
      }
      if (result.icon === "code") {
        return <Text style={sidebarStyles.searchResultGlyph}>{"</>"}</Text>;
      }
      if (result.kind === "host") {
        return (
          <HostStatusIcon
            serverId={result.id}
            size="md"
            density
            strokeWidth={SIDEBAR_ICON_STROKE_WIDTH}
            backdrop={layout === "mobile" ? "surface1" : "surfaceSidebar"}
          />
        );
      }
      const item =
        result.kind === "app"
          ? items.find((entry) => entry.id === result.id)
          : HOST_SECTION_ITEMS.find((entry) => entry.id === result.id);
      if (!item) return null;
      const Icon = item.icon;
      return <Icon size={densityIconSize(rt, "md")} color={theme.colors.foregroundMuted} />;
    },
    [items, layout, theme.colors.foregroundMuted, rt],
  );

  const renderAppButtons = (list: typeof items) =>
    list.map((item) => (
      <SidebarSectionButton
        key={item.id}
        itemId={item.id}
        label={t(item.labelKey)}
        icon={item.icon}
        isSelected={selectedSectionId === item.id}
        onSelect={onSelectSection}
      />
    ));

  const deviceAndComputerBody = (
    <>
      <View style={sidebarStyles.group}>
        <SidebarScopeHeader
          label={t("settings.groups.thisDevice")}
          expanded={deviceOpen}
          onToggle={toggleDeviceScope}
          testID="settings-scope-this-device"
        />
        {deviceOpen ? (
          <View style={sidebarStyles.island}>{renderAppButtons(railItems.main)}</View>
        ) : null}
      </View>
      <SidebarSeparator />
      {hasHosts ? (
        <View style={sidebarStyles.group}>
          <SidebarScopeHeader
            label={t("settings.groups.computer")}
            expanded={computerOpen}
            onToggle={toggleComputerScope}
            testID="settings-scope-computer"
          />
          {computerOpen ? (
            <>
              <View style={sidebarStyles.island}>
                <HostPicker
                  activeServerId={activeHostServerId}
                  sortedHosts={sortedHosts}
                  onSelectHost={onSelectHost}
                  onAddHost={onAddHost}
                  enableBuiltInDaemonOption={enableBuiltInDaemonOption}
                  layout={layout}
                />
              </View>
              {hostGroups.map((group) => (
                <View key={group.id} style={sidebarStyles.hostSectionGroup}>
                  {/* A group heading that repeats one of its own destination labels names the
                      same thing twice; the row already names it, so the heading is omitted. */}
                  {shouldShowGroupLabel(
                    t(group.labelKey),
                    group.items.map((item) => t(item.labelKey)),
                  ) ? (
                    <Text style={sidebarStyles.groupLabel}>{t(group.labelKey)}</Text>
                  ) : null}
                  <View style={sidebarStyles.island}>
                    {group.items.map((item) => (
                      <SidebarHostSectionButton
                        key={item.id}
                        itemId={item.id}
                        label={t(item.labelKey)}
                        icon={item.icon}
                        isSelected={selectedHostSection === item.id}
                        onSelect={onSelectHostSection}
                      />
                    ))}
                  </View>
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : (
        <SidebarGroup>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("settings.addHost")}
            onPress={onAddHost}
            testID="settings-add-host"
            style={sidebarItemStyle}
          >
            <Plus
              size={densityIconSize(rt, "md")}
              color={theme.colors.foregroundMuted}
              strokeWidth={SIDEBAR_ICON_STROKE_WIDTH}
            />
            <Text style={sidebarStyles.label} numberOfLines={1}>
              {t("settings.addHost")}
            </Text>
          </Pressable>
          {enableBuiltInDaemonOption.visible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("settings.enableBuiltInDaemon")}
              onPress={enableBuiltInDaemonOption.onPress}
              testID="settings-enable-built-in-daemon"
              style={sidebarItemStyle}
            >
              <Server
                size={densityIconSize(rt, "md")}
                color={theme.colors.foregroundMuted}
                strokeWidth={SIDEBAR_ICON_STROKE_WIDTH}
              />
              <Text style={sidebarStyles.label} numberOfLines={1}>
                {t("settings.enableBuiltInDaemon")}
              </Text>
            </Pressable>
          ) : null}
        </SidebarGroup>
      )}
      {railItems.account.length > 0 ? (
        <>
          <SidebarSeparator />
          <SidebarGroup label={t("settings.sections.account")}>
            {renderAppButtons(railItems.account)}
          </SidebarGroup>
        </>
      ) : null}
      {railItems.support.length > 0 ? (
        <>
          <SidebarSeparator />
          <SidebarGroup label={t("settings.groups.support")}>
            {renderAppButtons(railItems.support)}
          </SidebarGroup>
        </>
      ) : null}
    </>
  );

  const sidebarBody = (
    <>
      <View style={sidebarStyles.searchWrap}>
        <TextInput
          ref={searchInputRef}
          initialValue=""
          onChangeText={setSearchQuery}
          placeholder={t("settings.search.placeholder")}
          accessibilityLabel={t("settings.search.placeholder")}
          placeholderTextColor={theme.colors.foregroundMuted}
          style={sidebarStyles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          testID="settings-search-input"
        />
      </View>
      {normalizedSearch ? (
        <View style={sidebarStyles.group} testID="settings-search-results">
          {searchResults.length === 0 ? (
            <Text style={sidebarStyles.searchEmpty}>{t("settings.search.noResults")}</Text>
          ) : (
            searchResults.map((result) => (
              <SidebarSearchResultButton
                key={`${result.kind}:${result.id}:${result.matchText ?? ""}`}
                result={result}
                leadingIcon={searchResultLeadingIcon(result)}
                onSelect={handleSearchResultSelect}
                onSelectSection={onSelectSection}
                onSelectHostSection={onSelectHostSection}
                onSelectHost={onSelectHost}
              />
            ))
          )}
        </View>
      ) : (
        deviceAndComputerBody
      )}
    </>
  );

  return (
    <View
      accessibilityLabel={t("settings.title")}
      role="navigation"
      style={outerContainerStyle}
      testID="settings-sidebar"
    >
      {isDesktop ? (
        <View style={innerContainerStyle}>
          <View style={sidebarStyles.sidebarDragArea}>
            <TitlebarDragRegion />
            <WindowChromeSafeArea placement="below" />
            <SidebarHeaderRow
              icon={ArrowLeft}
              label={t("settings.backToWorkspace")}
              onPress={onBackToWorkspace}
              testID="settings-back-to-workspace"
            />
          </View>
          <ScrollView
            style={sidebarStyles.scrollBody}
            showsVerticalScrollIndicator={false}
            testID="settings-sidebar-scroll-body"
            {...sidebarScroll}
          >
            {sidebarBody}
          </ScrollView>
        </View>
      ) : (
        sidebarBody
      )}
    </View>
  );
}

interface SettingsBeforeLeaveGuard {
  isDirty: () => boolean;
  confirmDiscard: () => Promise<boolean>;
  subscribeDirty?: (listener: () => void) => () => void;
}

/**
 * Lets an active Settings editor (such as Agent profiles) veto both in-app
 * section switches and route-boundary exits (browser Back, native swipe-back,
 * hardware Back) with a single discard confirmation.
 *
 * Uses `usePreventRemove` so native stacks set `preventNativeDismiss` before
 * iOS can interactively dismiss the screen on a back swipe.
 */
function useSettingsBeforeLeaveGuard() {
  const navigation = useNavigation();
  const beforeLeaveRef = useRef<SettingsBeforeLeaveGuard | null>(null);
  const dirtyUnsubRef = useRef<(() => void) | null>(null);
  const [preventRemove, setPreventRemove] = useState(false);

  const registerBeforeLeave = useCallback((guard: SettingsBeforeLeaveGuard | null) => {
    dirtyUnsubRef.current?.();
    dirtyUnsubRef.current = null;
    beforeLeaveRef.current = guard;
    const syncDirty = () => {
      setPreventRemove(Boolean(beforeLeaveRef.current?.isDirty()));
    };
    syncDirty();
    if (guard?.subscribeDirty) {
      dirtyUnsubRef.current = guard.subscribeDirty(syncDirty);
    }
  }, []);

  useEffect(() => {
    return () => {
      dirtyUnsubRef.current?.();
      dirtyUnsubRef.current = null;
    };
  }, []);

  useEffect(() => {
    return registerRouteLeaveGuard({
      isDirty: () => Boolean(beforeLeaveRef.current?.isDirty()),
      confirmDiscard: async () => (await beforeLeaveRef.current?.confirmDiscard()) ?? true,
    });
  }, []);

  usePreventRemove(preventRemove, ({ data }) => {
    const guard = beforeLeaveRef.current;
    if (!guard?.isDirty()) {
      navigation.dispatch(data.action);
      return;
    }
    const confirmAndLeave = async () => {
      if (await guard.confirmDiscard()) {
        navigation.dispatch(data.action);
      }
    };
    void confirmAndLeave();
  });

  const guardNavigation = useCallback((navigate: () => void) => {
    const guard = beforeLeaveRef.current;
    if (!guard?.isDirty()) {
      navigate();
      return;
    }
    const run = async () => {
      if (await guard.confirmDiscard()) {
        navigate();
      }
    };
    void run();
  }, []);

  return { registerBeforeLeave, guardNavigation };
}

function SettingsDetailPane({
  view,
  isCompactLayout,
  detailTitle,
  detailActions,
  detailWidth,
  wide,
  paneRef,
  onBack,
  onRegisterBeforeLeave,
  content,
}: {
  view: SettingsView;
  isCompactLayout: boolean;
  detailTitle: string | undefined;
  detailActions: React.ReactNode;
  detailWidth: React.ComponentProps<typeof PageLayout>["width"];
  wide: boolean;
  paneRef: React.Ref<View>;
  onBack: () => void;
  onRegisterBeforeLeave: (guard: SettingsBeforeLeaveGuard | null) => void;
  content: React.ReactNode;
}) {
  const isStandaloneAgentProfilesView = view.kind === "host" && view.section === "agent-profiles";
  const pageTitle =
    !isCompactLayout &&
    (view.kind === "project" || view.kind === "provider" || view.kind === "clientHost")
      ? undefined
      : detailTitle;

  return (
    <WindowChromeRegion corners={isCompactLayout ? "both" : "top-right"}>
      <View
        ref={paneRef}
        style={isCompactLayout ? desktopStyles.compactContentPane : desktopStyles.contentPane}
        testID={isCompactLayout ? undefined : "settings-detail-pane"}
      >
        {isStandaloneAgentProfilesView ? (
          <HostAgentProfilesPage
            serverId={view.serverId}
            onBack={isCompactLayout ? onBack : undefined}
            onRegisterBeforeLeave={onRegisterBeforeLeave}
          />
        ) : (
          <PageLayout
            // A project or provider page draws its own title on desktop, naming the list it came from.
            title={pageTitle}
            onBack={isCompactLayout ? onBack : undefined}
            actions={detailActions}
            width={detailWidth}
            wide={wide}
            titleTestID={isCompactLayout ? undefined : "settings-detail-header-title"}
            testID={isCompactLayout ? undefined : "settings-detail-scroll-body"}
          >
            {content}
          </PageLayout>
        )}
      </View>
    </WindowChromeRegion>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

function accessibleLabel(element: HTMLElement): string {
  return (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().toLowerCase();
}

/** The visible element that directly holds the matched row text. */
function findTextOwner(scope: HTMLElement, needle: string): HTMLElement | undefined {
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? "").trim().toLowerCase();
    const owner = node.parentElement;
    if (text.length > 0 && text.includes(needle) && owner && owner.offsetParent !== null) {
      return owner;
    }
  }
  return undefined;
}

/** A row's text sits beside its control; the nearest enclosing row that holds a control wins. */
function nearestFocusable(
  target: HTMLElement,
  candidates: readonly HTMLElement[],
): HTMLElement | undefined {
  let container: HTMLElement | null = target;
  // A group title can sit several wrappers above its row (title, body, card, section), so walk
  // far enough to reach the row. The many-controls guard below still stops at a whole card.
  for (let depth = 0; container && depth < 8; depth += 1) {
    const inside = candidates.filter((element) => container?.contains(element));
    // A container that holds many controls is a whole card, not the matched row.
    if (inside.length > 3) return undefined;
    if (inside.length > 0) return inside[0];
    container = container.parentElement;
  }
  return undefined;
}

export interface SettingsScreenProps {
  view: SettingsView;
  /** Opens the add-computer flow once per distinct value (from an `?addHost=` link). */
  openAddHostIntent?: string | null;
}

export default function SettingsScreen({ view, openAddHostIntent = null }: SettingsScreenProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const voiceAudioEngine = useVoiceAudioEngineOptional();
  const { settings, isLoading: settingsLoading, updateSettings } = useAppSettings();
  // Log-only timing (features/navigation/settings-timing): one line per open.
  const timingSection =
    view.kind === "host"
      ? (aiAgentsTabForHostSection(view.section) ?? view.section)
      : view.kind === "section"
        ? view.section
        : view.kind;
  useEffect(() => {
    if (!settingsLoading) markSettingsBody(timingSection);
  }, [settingsLoading, timingSection]);
  // Sections that report their own loading state; the rest have nothing to wait for.
  useEffect(() => {
    if (SELF_REPORTING_SECTIONS.has(timingSection)) return;
    reportSectionContent(timingSection, "ready");
  }, [timingSection]);
  useEffect(() => () => abandonSectionSwitch(timingSection), [timingSection]);
  const [isPlaybackTestRunning, setIsPlaybackTestRunning] = useState(false);
  const [playbackTestResult, setPlaybackTestResult] = useState<string | null>(null);
  const isDesktopApp = isElectronRuntime();
  const hardwareKeyboardPresent = useHardwareKeyboardPresent();
  const watchCompanionAvailable = useMemo(() => watchCompanionModule() !== null, []);
  const appVersion = resolveAppVersion();
  const appVersionText = formatVersionWithPrefix(appVersion);
  const isCompactLayout = useIsCompactFormFactor();
  const onContentLayout = useSettingsContentPresented();
  const handleShellLayout = useCallback(() => {
    markSettingsShell();
    onContentLayout();
  }, [onContentLayout]);
  const insets = useSafeAreaInsets();
  const insetBottomStyle = useMemo(() => ({ paddingBottom: insets.bottom }), [insets.bottom]);
  const hosts = useHosts();
  const localServerId = useLocalDaemonServerId();
  const sortedHosts = useSortedHosts(hosts, localServerId);
  const selectedSettingsHostServerId = useSettingsHostSelection();

  // The host the four sections scope to: the host on the active view, otherwise
  // the picker choice, otherwise the connected local daemon, otherwise the first host.
  const activeHostServerId = useMemo(() => {
    if (
      view.kind === "host" ||
      view.kind === "project" ||
      view.kind === "plugin" ||
      view.kind === "pluginListing" ||
      view.kind === "provider"
    )
      return view.serverId;
    return resolveActiveHostServerId({
      selectedServerId: selectedSettingsHostServerId,
      localServerId,
      hosts,
      orderedHosts: sortedHosts,
    });
  }, [view, selectedSettingsHostServerId, localServerId, hosts, sortedHosts]);

  // Instance-bound detail pane; the search reveal never scopes to a global query.
  const detailPaneRef = useRef<View>(null);
  const reduceMotion = useReducedMotion();
  const isFocused = useIsFocused();
  const revealIntent = useSettingsRevealIntent();
  // This instance's destination identity for reveal matching, so a retained screen with a
  // different section/host never consumes the request.
  const revealView = useMemo(
    () =>
      resolveRevealView(
        {
          kind: view.kind,
          section: "section" in view ? view.section : undefined,
          serverId: "serverId" in view ? view.serverId : undefined,
        },
        view.kind === "section" ? view.section : "general",
      ),
    [view],
  );

  // Resolve a search reveal by focusing the visible control whose label is the matched row,
  // scoped to this instance's detail pane. Only the focused owner consumes; a request is
  // acknowledged only after it applies, and a stale timeout cannot clear a newer request.
  // A request carrying an explicit anchor belongs to the page that owns the anchor.
  useEffect(() => {
    const intent = revealIntent;
    if (!intent || intent.anchor) return;
    if (!shouldConsumeSettingsReveal(intent, isFocused, revealView)) return;
    // Native has no DOM to search; the routed section is the reveal.
    if (!isWeb || typeof document === "undefined") {
      clearSettingsReveal(intent.id);
      return;
    }
    let cancelled = false;
    let frame = 0;
    let attempts = 0;
    const run = () => {
      if (cancelled) return;
      const node = detailPaneRef.current as unknown;
      const scope = node instanceof HTMLElement ? node : null;
      if (!scope) {
        if (attempts++ < 60) frame = requestAnimationFrame(run);
        else clearSettingsReveal(intent.id);
        return;
      }
      const needle = (intent.labelText ?? "").trim().toLowerCase();
      const candidates = Array.from(
        scope.querySelectorAll<HTMLElement>(
          'button, a[href], input, select, textarea, [role="button"], [tabindex]',
        ),
      ).filter((element) => element.offsetParent !== null);
      const labelTarget =
        needle.length > 0
          ? (candidates.find((element) => accessibleLabel(element) === needle) ??
            candidates.find((element) => accessibleLabel(element).startsWith(`${needle} (`)) ??
            candidates.find((element) => accessibleLabel(element).includes(needle)))
          : undefined;
      // A row's label is plain text beside its control, so also look for the text itself.
      const textTarget =
        labelTarget ?? (needle.length > 0 ? findTextOwner(scope, needle) : undefined);
      if (textTarget) {
        textTarget.scrollIntoView({
          block: "center",
          behavior: reduceMotion ? "auto" : "smooth",
        });
        const focusTarget =
          candidates.find((element) => element === textTarget || textTarget.contains(element)) ??
          nearestFocusable(textTarget, candidates);
        (focusTarget ?? textTarget).focus?.({ preventScroll: true });
        clearSettingsReveal(intent.id);
        return;
      }
      if (attempts++ < 60) frame = requestAnimationFrame(run);
      else clearSettingsReveal(intent.id);
    };
    frame = requestAnimationFrame(run);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [isFocused, reduceMotion, revealIntent, revealView]);

  const handleLanguageChange = useCallback(
    (language: AppLanguage) => {
      void updateSettings({ language });
    },
    [updateSettings],
  );

  const handlePlaybackTest = useCallback(async () => {
    if (!voiceAudioEngine || isPlaybackTestRunning) {
      return;
    }

    setIsPlaybackTestRunning(true);
    setPlaybackTestResult(null);

    try {
      const { source } = await loadThinkingCue();
      await voiceAudioEngine.initialize();
      voiceAudioEngine.stop();
      await voiceAudioEngine.play(source);
      setPlaybackTestResult(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[Settings] Playback test failed", error);
      setPlaybackTestResult(t("settings.diagnostics.playbackFailed", { message }));
    } finally {
      setIsPlaybackTestRunning(false);
    }
  }, [isPlaybackTestRunning, t, voiceAudioEngine]);

  const handleHostAdded = useCallback(
    (serverId: string) => {
      selectSettingsHost(serverId);
      const target = buildClientHostSettingsRoute(serverId);
      if (isCompactLayout) {
        router.push(target);
      } else {
        router.replace(target);
      }
    },
    [isCompactLayout, router],
  );

  const handleAddHost = useAddHost({ onAdded: handleHostAdded });
  const enableBuiltInDaemonOption = useEnableBuiltInDaemonOption();
  const { registerBeforeLeave, guardNavigation } = useSettingsBeforeLeaveGuard();

  // An "Add computer" link carries a fresh intent id; each id opens the flow once.
  const lastOpenedAddHostIntentRef = useRef<string | null>(null);
  useEffect(() => {
    if (!openAddHostIntent || lastOpenedAddHostIntentRef.current === openAddHostIntent) {
      return;
    }
    lastOpenedAddHostIntentRef.current = openAddHostIntent;
    handleAddHost();
  }, [handleAddHost, openAddHostIntent]);

  const navigateRoute = useCallback(
    (target: Parameters<typeof router.push>[0]) => {
      if (isCompactLayout) {
        router.push(target);
      } else {
        router.replace(target);
      }
    },
    [isCompactLayout, router],
  );

  const handleSelectSection = useCallback(
    (section: SettingsSectionSlug) => {
      if (view.kind === "section" && view.section === section) {
        return;
      }
      // A user navigation cancels any pending search reveal.
      clearSettingsReveal();
      markSectionSwitch(timingSection, aiAgentsTabForHostSection(section) ?? section);
      const target = buildSettingsSectionRoute(section);
      guardNavigation(() => navigateRoute(target));
    },
    [guardNavigation, navigateRoute, timingSection, view],
  );

  // Picker: choose the host for host-section rows. If the user is already on a
  // host detail route, keep that detail section and swap only the host segment.
  const handleSelectHost = useCallback(
    (serverId: string) => {
      if (view.kind === "host" && view.serverId === serverId) {
        return;
      }
      const applySelection = () => {
        selectSettingsHost(serverId);
        if (view.kind === "project" || view.kind === "provider") {
          // The detail belongs to the old host; open the same list on the new one.
          navigateRoute(
            buildSettingsHostSectionRoute(
              serverId,
              view.kind === "project" ? "projects" : "providers",
            ),
          );
          return;
        }
        if (view.kind === "host") {
          navigateRoute(buildSettingsHostSectionRoute(serverId, view.section));
        }
      };
      guardNavigation(applySelection);
    },
    [guardNavigation, navigateRoute, view],
  );

  const handleSelectHostSection = useCallback(
    (section: HostSectionSlug) => {
      if (!activeHostServerId) {
        guardNavigation(handleAddHost);
        return;
      }
      if (
        view.kind === "host" &&
        view.serverId === activeHostServerId &&
        view.section === section
      ) {
        return;
      }
      clearSettingsReveal();
      markSectionSwitch(timingSection, aiAgentsTabForHostSection(section) ?? section);
      const target = buildSettingsHostSectionRoute(activeHostServerId, section);
      guardNavigation(() => navigateRoute(target));
    },
    [activeHostServerId, guardNavigation, handleAddHost, navigateRoute, timingSection, view],
  );

  const handleSelectClientHost = useCallback(
    (serverId: string) => {
      const target = buildClientHostSettingsRoute(serverId);
      guardNavigation(() => navigateRoute(target));
    },
    [guardNavigation, navigateRoute],
  );

  const handleHostRemoved = useCallback(() => {
    const target = buildSettingsSectionRoute("hosts");
    if (isCompactLayout) {
      router.dismissTo(target);
    } else {
      router.replace(target);
    }
  }, [isCompactLayout, router]);

  const handleBackFromDetail = useCallback(() => {
    guardNavigation(() => {
      if (view.kind === "clientHost" && !isCompactLayout) {
        router.replace(buildSettingsSectionRoute("hosts"));
        return;
      }
      returnFromSettings(view);
    });
  }, [guardNavigation, isCompactLayout, router, view]);

  const handleBackToWorkspace = useCallback(() => {
    guardNavigation(() => returnFromSettings({ kind: "root" }));
  }, [guardNavigation]);

  // The header names the plugin; its tabs name the open settings screen.
  const wideContent =
    view.kind === "host" &&
    (view.section === "integrations" || view.section === "service-connections");
  const _pluginDisplayName = usePluginDisplayName(view.kind === "plugin" ? view : null);
  // A plugin's page draws its own header; the compact back header names the plugin.
  const pluginPage = useMemo((): { serverId: string; subject: PluginPageSubject } | null => {
    if (view.kind === "plugin")
      return {
        serverId: view.serverId,
        subject: { kind: "installed", pluginId: view.pluginId, screenId: view.screenId },
      };
    if (view.kind === "pluginListing")
      return { serverId: view.serverId, subject: { kind: "listing", listingId: view.listingId } };
    return null;
  }, [view]);
  const detailTitle = ((): string | undefined => {
    // The plugin page heads itself with the plugin's name and icon.
    if (pluginPage) return undefined;
    if (view.kind === "host") {
      // A slug that opens another destination's page is titled for that destination.
      const item = HOST_SECTION_ITEMS.find((s) => s.id === hostDestinationSlug(view.section));
      return item ? t(item.labelKey) : undefined;
    }
    if (view.kind === "section") {
      const item = SIDEBAR_SECTION_ITEMS.find((s) => s.id === view.section);
      return item ? t(item.labelKey) : undefined;
    }
    if (view.kind === "clientHost") {
      return t("settings.sections.hosts");
    }
    if (view.kind === "project") {
      return t("settings.projects");
    }
    if (view.kind === "provider") return t("settings.hostSections.providers");
    return undefined;
  })();

  const pluginGalleryServerId =
    view.kind === "host" && view.section === "plugins" ? view.serverId : null;
  const devicesServerId = view.kind === "host" && view.section === "devices" ? view.serverId : null;
  const detailActions = useMemo(() => {
    if (pluginGalleryServerId) return <PluginGalleryMenu serverId={pluginGalleryServerId} />;
    if (devicesServerId) return <PairDeviceHeaderAction serverId={devicesServerId} />;
    return undefined;
  }, [devicesServerId, pluginGalleryServerId]);
  // The gallery and a plugin's page share one width, so opening a plugin keeps the page edges put.
  const detailWidth = pluginGalleryServerId || pluginPage ? "wide" : "default";

  const aboutDiagnostics = useMemo(
    () => ({
      primaryServerId: activeHostServerId,
      voiceAudioEngine,
      isPlaybackTestRunning,
      playbackTestResult,
      handlePlaybackTest,
    }),
    [
      activeHostServerId,
      handlePlaybackTest,
      isPlaybackTestRunning,
      playbackTestResult,
      voiceAudioEngine,
    ],
  );

  const content: ReactNode = (() => {
    // Keep the sidebar and page chrome on screen while saved settings load; only the body waits.
    if (settingsLoading)
      return (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>{t("settings.loading")}</Text>
        </View>
      );
    if (pluginPage)
      return (
        <PluginPage
          serverId={pluginPage.serverId}
          subject={pluginPage.subject}
          onBack={handleBackFromDetail}
        />
      );
    if (view.kind === "clientHost") {
      return (
        <ClientHostDetailPage
          serverId={view.serverId}
          onBack={handleBackFromDetail}
          onAddHost={handleAddHost}
          onHostRemoved={handleHostRemoved}
        />
      );
    }
    if (view.kind === "host") {
      return renderHostSettingsContent(view);
    }
    if (view.kind === "project") {
      return (
        <ProjectSettingsScreen
          serverId={view.serverId}
          projectId={view.projectId}
          onBackToProjects={handleBackFromDetail}
        />
      );
    }
    if (view.kind === "provider") {
      return (
        <ProviderDetailPage
          serverId={view.serverId}
          provider={view.providerId}
          onBack={handleBackFromDetail}
        />
      );
    }
    if (view.kind === "section") {
      const item = SIDEBAR_SECTION_ITEMS.find((candidate) => candidate.id === view.section);
      if (!item) return null;
      // A link to a page this device cannot show lands on General, never an empty body.
      // Keyboard-only pages stay put: they explain themselves until a keyboard appears.
      const access = resolveSectionAccess(item, {
        isDesktopApp,
        isWeb,
        hardwareKeyboardPresent,
        watchCompanionAvailable,
      });
      if (access === "redirect") {
        return <Redirect href={buildSettingsSectionRoute(SECTION_REDIRECT_FALLBACK)} />;
      }
      switch (view.section) {
        case "general":
          return (
            <>
              <GeneralSection settings={settings} handleLanguageChange={handleLanguageChange} />
              {isDesktopApp ? <IntegrationsSection /> : null}
            </>
          );
        case "hosts":
          return (
            <ClientHostsSection
              onSelectHost={handleSelectClientHost}
              onAddHost={handleAddHost}
              enableBuiltInDaemonOption={enableBuiltInDaemonOption}
            />
          );
        case "chat":
          return (
            <>
              <SendingSection />
              <ChatSection />
              {isDesktopApp ? <OpenLocationSection /> : null}
              {isWeb ? <EditorSection /> : null}
              <TerminalSection />
              <FilesSection />
              {isDesktopApp ? <BrowserSettingsSection /> : null}
            </>
          );
        case "notifications":
          return (
            <>
              <NotificationSettings heading={false} />
              {/* The mode control above owns the master on/off choice; events and plugins
                  stay, without a second Enable notifications switch or a second sound group. */}
              <NotificationsSection showMaster={false} showSystem={false} />
              {isDesktopApp ? <DesktopPermissionsSection /> : null}
            </>
          );
        case "about":
          return (
            <AboutSection
              appVersionText={appVersionText}
              isDesktopApp={isDesktopApp}
              serverId={activeHostServerId}
              diagnostics={aboutDiagnostics}
            />
          );
        default:
          return item.Content ? <item.Content /> : null;
      }
    }
    return null;
  })();

  // Mobile root: full-screen sidebar-as-list.
  if (isCompactLayout && view.kind === "root") {
    return (
      <View style={styles.container} onLayout={handleShellLayout}>
        <BackHeader title={t("settings.title")} onBack={handleBackToWorkspace} />
        <ScrollView style={styles.scrollView} contentContainerStyle={insetBottomStyle}>
          <SettingsSidebar
            view={view}
            onSelectSection={handleSelectSection}
            onSelectHostSection={handleSelectHostSection}
            onSelectHost={handleSelectHost}
            onAddHost={handleAddHost}
            onBackToWorkspace={handleBackToWorkspace}
            activeHostServerId={activeHostServerId}
            layout="mobile"
          />
        </ScrollView>
      </View>
    );
  }

  // Desktop split view and compact detail view share one wrapper tree around the
  // detail pane so resizing across the compact breakpoint never unmounts active
  // detail screens or discards in-progress edits (e.g., Agent profiles drawer â†’ sheet).
  return (
    <View style={styles.container} onLayout={handleShellLayout}>
      <View style={desktopStyles.row}>
        {isCompactLayout ? null : (
          <WindowChromeRegion corners="top-left">
            <SettingsSidebar
              view={view}
              onSelectSection={handleSelectSection}
              onSelectHostSection={handleSelectHostSection}
              onSelectHost={handleSelectHost}
              onAddHost={handleAddHost}
              onBackToWorkspace={handleBackToWorkspace}
              activeHostServerId={activeHostServerId}
              layout="desktop"
            />
          </WindowChromeRegion>
        )}
        <SettingsDetailPane
          view={view}
          isCompactLayout={isCompactLayout}
          detailTitle={detailTitle}
          detailActions={detailActions}
          detailWidth={detailWidth}
          wide={wideContent}
          paneRef={detailPaneRef}
          onBack={handleBackFromDetail}
          onRegisterBeforeLeave={registerBeforeLeave}
          content={content}
        />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create((theme) => ({
  diagnosticCheckRow: { flexWrap: "wrap", gap: theme.spacing[3] },
  diagnosticCheckContent: { minWidth: 200 },
  loadingContainer: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.spacing[8],
  },
  loadingText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  scrollView: {
    flex: 1,
  },
  aboutValue: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  aboutVersionMismatch: {
    color: theme.colors.palette.amber[500],
  },
  aboutErrorText: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  aboutCommunity: {
    marginTop: theme.spacing[4],
  },
  aboutUpdateActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  aboutUpdateProgressTrack: {
    marginTop: theme.spacing[2],
    height: 4,
    maxWidth: 260,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
    overflow: "hidden",
  },
  aboutUpdateProgressFill: {
    height: "100%",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.spacing[8],
  },
  placeholderText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  confirmText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  confirmActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginTop: theme.spacing[4],
  },
  bypassControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));

const FLEX_1_STYLE = { flex: 1 } as const;

const desktopStyles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: "row",
  },
  contentPane: {
    flex: 1,
    minWidth: SETTINGS_DESKTOP_DETAIL_MIN_WIDTH,
  },
  compactContentPane: {
    flex: 1,
    minWidth: 0,
  },
});

const sidebarStyles = StyleSheet.create((theme) => ({
  desktopContainer: {
    width: SETTINGS_DESKTOP_SIDEBAR_WIDTH,
    flexShrink: 1,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  scrollBody: {
    flex: 1,
  },
  sidebarDragArea: {
    position: "relative",
  },
  mobileContainer: {
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
  },
  // Compact values draw each group as an island of tiles; desktop keeps a plain list.
  // Use vertical margin rather than padding so trailing empty group padding cannot
  // intersect the scrollport top alone and capture browser scroll anchoring.
  group: {
    marginVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    gap: { xs: theme.spacing[1], md: theme.spacing[0.5] },
  },
  groupLabel: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
    paddingHorizontal: { xs: theme.spacing[4], md: theme.spacing[2] },
    paddingVertical: theme.spacing[1],
  },
  hostSectionGroup: { gap: { xs: theme.spacing[1], md: theme.spacing[0.5] } },
  searchWrap: { paddingHorizontal: theme.spacing[2], paddingTop: theme.spacing[2] },
  searchInput: {
    minHeight: 36,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  searchEmpty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  searchResultIcon: {
    width: theme.iconSize.md,
    height: theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
  },
  searchResultGlyph: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  searchResultText: { flex: 1, minWidth: 0 },
  searchResultLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  searchResultPath: {
    marginTop: 2,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  scopeHeaderCopy: { flex: 1, minWidth: 0, justifyContent: "center" },
  scopeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 36,
    borderRadius: theme.borderRadius.lg,
  },
  scopeChevronSlot: {
    width: theme.iconSize.md,
    height: theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: { xs: theme.spacing[4], md: theme.spacing[1] },
  },
  scopeChevronCollapsed: { transform: [{ rotate: "0deg" }] },
  scopeChevronExpanded: { transform: [{ rotate: "90deg" }] },
  island: {
    gap: { xs: 2, md: theme.spacing[0.5] },
    borderRadius: { xs: theme.borderRadius["2xl"], md: 0 },
    overflow: "hidden",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: { xs: theme.spacing[3], md: theme.spacing[2] },
    minHeight: { xs: 52, md: density.tightRowHeight.md },
    paddingVertical: theme.spacing[1],
    paddingHorizontal: { xs: theme.spacing[4], md: theme.spacing[2] },
    borderRadius: { xs: 0, md: theme.borderRadius.lg },
    backgroundColor: { xs: theme.colors.surface1, md: "transparent" },
  },
  itemHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  itemSelected: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  // The workspace rows' pressed fill.
  itemPressed: {
    backgroundColor: theme.colors.surface2,
  },
  label: {
    fontSize: { xs: theme.fontSize.lg, md: theme.fontSize.base },
    color: theme.colors.foregroundMuted,
    fontWeight: theme.fontWeight.normal,
    flex: 1,
  },
  pickerTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: { xs: theme.spacing[3], md: theme.spacing[2] },
    minHeight: { xs: 52, md: density.tightRowHeight.md },
    paddingVertical: theme.spacing[1],
    paddingHorizontal: { xs: theme.spacing[4], md: theme.spacing[2] },
    borderRadius: { xs: 0, md: theme.borderRadius.lg },
    backgroundColor: { xs: theme.colors.surface1, md: "transparent" },
  },
  pickerTriggerHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  pickerTriggerLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: { xs: theme.fontSize.lg, md: theme.fontSize.base },
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.normal,
  },
}));
