// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AppearanceText as Text } from "@/appearance/text";
import { PluginSettingsContent } from "@/plugins/settings";
import { useAppSettings, type AppSettings } from "@/hooks/use-settings";
import { useSessionStore } from "@/stores/session-store";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName, type HostProfile } from "@/types/host-connection";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { Alert, Platform, View, type PressableStateCallbackType } from "react-native";
import { Redirect } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { confirmDialog } from "@/utils/confirm-dialog";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { Theme } from "@/styles/theme";
import { SettingsRow, SettingsSection, SettingsSwitch } from "@/components/settings";
import { AppLockSetting } from "@/features/safety/app-lock";
import { AppearanceSection } from "@/screens/settings/appearance/appearance-section";
import { OpenLocationSection } from "@/screens/settings/open-location/open-location-section";
import { ChatSection } from "@/screens/settings/chat/chat-section";
import { SidebarNavSection } from "@/screens/settings/sidebar/sidebar-nav-section";
import { SendingSection } from "@/screens/settings/general/sending-section";
import { WatchSettingsSection } from "@/features/mobile-viewer/watch-companion/settings/index";
import { CarPlaySettingsSection } from "@/features/carplay";
import { KeyboardShortcutsSection } from "@/screens/settings/keyboard-shortcuts-section";
import { EditorSection } from "@/screens/settings/editor-section";
import { FilesSection } from "@/screens/settings/files-section";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Switch } from "@/components/ui/switch";
import { CommunityLinks } from "@/components/community-links";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { DesktopPermissionsSection } from "@/desktop/components/desktop-permissions-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { TerminalSection } from "@/screens/settings/terminal/terminal-section";
import { BrowserSettingsSection } from "@/screens/settings/browser-section";
import { DiscordPresenceSettingsSection } from "@/desktop/components/discord-presence-settings";
import { ExternalAppLinksRow } from "@/desktop/components/external-app-links-row";
import { getExternalProtocolApprovalsHandle } from "@/external-protocol";
import { IntegrationsSection } from "@/desktop/components/integrations-section";
import { useDesktopSettings, type DesktopUpdateMode } from "@/desktop/settings/desktop-settings";
import { UpdateWhenIdleRow } from "@/features/host-presence/update-when-idle/setting-row";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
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
import { markSettingsBody } from "@/features/navigation/settings-timing";
import { useReferralCode } from "@/features/account-billing/subscriptions";
import { AccountSettingsPage } from "@/screens/settings/account-page";
import { BillingSettingsPage } from "@/screens/settings/billing-page";
import {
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
import {
  HostRemoteDesktopPage,
  HostAgentProfilesPage,
  HostDaemonPage,
  HostTerminalsPage,
} from "@/screens/settings/host-page";
import { HostPairDeviceAdminPage } from "@/screens/settings/amble-host-pages";
import { AmbleCloudSettingsPage } from "@/features/cloud/amble-cloud";
import { ClientHostDetailPage, ClientHostsSection } from "@/screens/settings/client-hosts-page";
import {
  pluginExecutionApprovals,
  usePluginExecutionApprovalBypass,
  usePluginExecutionBypassDisableUnsaved,
} from "@/plugins/execution-approval";
import { PluginPage, type PluginPageSubject } from "@/plugins/gallery";
import { PairDeviceHeaderAction } from "@/devices";
import { TalkControlHostSetting } from "@/features/safety/computer-use/talk-control-settings";
import { HostVoicePage } from "@/screens/settings/voice/voice-page";
import { ThisComputerAppSection } from "@/screens/settings/this-computer-app-section";
import { RealBrowserProfileCard } from "@/screens/settings/real-browser-profile-card";
import ProjectsScreen from "@/screens/projects-screen";
import ProjectSettingsScreen from "@/screens/project-settings-screen";
import { ProviderDetailPage } from "@/provider-settings";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { useOpenOnboarding } from "@/onboarding";
import type { EnableBuiltInDaemonOption } from "@/desktop/hooks/use-enable-built-in-daemon-option";
import { buildSettingsSectionRoute, type SettingsSectionSlug } from "@/utils/host-routes";
import type { SettingsView } from "@/navigation/settings-navigation";
import {
  resolveSectionAccess,
  SECTION_REDIRECT_FALLBACK,
} from "@/screens/settings/section-availability";
import { SIDEBAR_SECTION_ITEMS } from "@/screens/settings/settings-catalog";
import { HostSimulatorsPage } from "@/features/app-development/simulators";

// ---------------------------------------------------------------------------
// Host section content
// ---------------------------------------------------------------------------

function renderHostSettingsContent(view: Extract<SettingsView, { kind: "host" }>): ReactNode {
  const ambleSection = renderAmbleHostSection(view);
  if (ambleSection !== undefined) return ambleSection;
  const aiSection = renderAiAgentsSection(view);
  if (aiSection !== undefined) return aiSection;
  // AI & agents and Tools & prompts compose their own pages through the host-settings
  // section renderers above. This switch owns the host pages that are not part of either.
  switch (view.section) {
    case "agent-profiles":
      // Rendered directly by SettingsDetailPane so AgentProfilesPage owns its wide PageLayout + drawer split.
      return null;
    case "projects":
      return <ProjectsScreen serverId={view.serverId} canManageHost />;
    case "voice":
      return (
        <>
          <HostVoicePage serverId={view.serverId} />
          <TalkControlHostSetting serverId={view.serverId} />
        </>
      );
    case "terminals":
      return <HostTerminalsPage serverId={view.serverId} />;
    case "remote-desktop":
      return <HostRemoteDesktopPage serverId={view.serverId} canManageHost />;
    case "devices":
      return <HostPairDeviceAdminPage serverId={view.serverId} />;
    case "simulators":
      return <HostSimulatorsPage serverId={view.serverId} />;
    case "daemon":
    default:
      return <HostDaemonPage serverId={view.serverId} />;
  }
}

// ---------------------------------------------------------------------------
// Trigger + sidebar style helpers
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Section components
// ---------------------------------------------------------------------------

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
      <DiscordPresenceSettingsSection />
      <CarPlaySettingsSection />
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
    valueText = "—";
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

const ThemedChevronRight = withUnistyles(ChevronRight);
const whatsNewChevronMuted = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foregroundMuted,
});
const whatsNewChevronActive = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foreground,
});

function WhatsNewRow() {
  const { t } = useTranslation();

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
          <ThemedChevronRight uniProps={hovered ? whatsNewChevronActive : whatsNewChevronMuted} />
        </>
      )}
    </Pressable>
  );
}

function getUpdateButtonLabel(
  t: TFunction,
  input: {
    isWaitingForAgents: boolean;
    isInstalling: boolean;
    isDownloading: boolean;
    isActionable: boolean;
    readyToInstall: boolean;
    latestVersion: string | null | undefined;
  },
): string {
  if (input.isWaitingForAgents) return t("updateWhenIdle.updateNow");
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

function CancelWaitingButton({ waiting, onPress }: { waiting: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  if (!waiting) return null;
  return (
    <Button variant="outline" onPress={onPress}>
      {t("common.actions.cancel")}
    </Button>
  );
}

function LocalUpdateWhenIdleRow() {
  const localServerId = useLocalDaemonServerId();
  if (!localServerId) return null;
  return (
    <View style={settingsStyles.rowBorder}>
      <UpdateWhenIdleRow serverId={localServerId} />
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
    isWaitingForAgents,
    cancelWaitingInstall,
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
        void installUpdate({ now: isWaitingForAgents });
        return;
      })
      .catch((error) => {
        console.error("[Settings] Failed to open app update confirmation", error);
        Alert.alert(
          t("settings.about.updates.alertTitle"),
          t("settings.about.updates.alertMessage"),
        );
      });
  }, [installUpdate, isDesktopApp, isUpdateReady, isWaitingForAgents, t]);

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
          {downloadPercent !== null ? (
            <ProgressBar
              percent={downloadPercent}
              style={styles.aboutUpdateProgress}
              testID="settings-about-update-progress"
            />
          ) : null}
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
          <CancelWaitingButton waiting={isWaitingForAgents} onPress={cancelWaitingInstall} />
          <Button
            variant="default"
            onPress={handleInstallUpdate}
            disabled={isChecking || isInstalling || !isUpdateActionable}
          >
            {getUpdateButtonLabel(t, {
              isWaitingForAgents,
              isInstalling,
              isDownloading: isInstalling && downloadProgress != null,
              isActionable: isUpdateActionable,
              readyToInstall: isUpdateReady,
              latestVersion: actionableVersion,
            })}
          </Button>
        </View>
      </View>
      <LocalUpdateWhenIdleRow />
    </>
  );
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------

/**
 * Local daemon first, then remaining hosts in their existing order.
 */

// ---------------------------------------------------------------------------
// Section body
// ---------------------------------------------------------------------------

const SECTION_CONTENT: Partial<Record<SettingsSectionSlug, ComponentType>> = {
  account: AccountSettingsPage,
  billing: BillingSettingsPage,
  "amble-cloud": AmbleCloudSettingsPage,
  watch: WatchSettingsSection,
  appearance: AppearanceSection,
  sidebar: SidebarNavSection,
  shortcuts: KeyboardShortcutsSection,
};

interface SectionBodyRenderContext {
  settings: AppSettings;
  handleLanguageChange: (language: AppLanguage) => void;
  handleSelectClientHost: (serverId: string) => void;
  handleAddHost: () => void;
  enableBuiltInDaemonOption: EnableBuiltInDaemonOption;
  activeHostServerId: string | null;
  appVersionText: string;
  aboutDiagnostics: DiagnosticsSectionProps;
  isDesktopApp: boolean;
  hardwareKeyboardPresent: boolean;
  watchCompanionAvailable: boolean;
}

function renderSectionBody(
  view: Extract<SettingsView, { kind: "section" }>,
  context: SectionBodyRenderContext,
): ReactNode {
  const item = SIDEBAR_SECTION_ITEMS.find((candidate) => candidate.id === view.section);
  if (!item) return null;
  // A link to a page this device cannot show lands on General, never an empty body.
  // Keyboard-only pages stay put: they explain themselves until a keyboard appears.
  const access = resolveSectionAccess(item, {
    isDesktopApp: context.isDesktopApp,
    isWeb,
    hardwareKeyboardPresent: context.hardwareKeyboardPresent,
    watchCompanionAvailable: context.watchCompanionAvailable,
  });
  if (access === "redirect") {
    return <Redirect href={buildSettingsSectionRoute(SECTION_REDIRECT_FALLBACK)} />;
  }
  switch (view.section) {
    case "general":
      return (
        <>
          <GeneralSection
            settings={context.settings}
            handleLanguageChange={context.handleLanguageChange}
          />
          {context.isDesktopApp ? <ThisComputerAppSection /> : null}
          {context.isDesktopApp ? <IntegrationsSection /> : null}
        </>
      );
    case "hosts":
      return (
        <ClientHostsSection
          onSelectHost={context.handleSelectClientHost}
          onAddHost={context.handleAddHost}
          enableBuiltInDaemonOption={context.enableBuiltInDaemonOption}
        />
      );
    case "chat":
      return (
        <>
          <SendingSection />
          <ChatSection />
          {context.isDesktopApp ? <OpenLocationSection /> : null}
          {isWeb ? <EditorSection /> : null}
          <TerminalSection />
          <FilesSection />
          {context.isDesktopApp ? <BrowserSettingsSection /> : null}
          {context.isDesktopApp ? (
            <View style={settingsStyles.section}>
              <RealBrowserProfileCard />
            </View>
          ) : null}
        </>
      );
    case "notifications":
      return (
        <>
          <NotificationSettings heading={false} />
          {/* The mode control above owns the master on/off choice; events and plugins
              stay, without a second Enable notifications switch or a second sound group. */}
          <NotificationsSection showMaster={false} showSystem={false} />
          {context.isDesktopApp ? <DesktopPermissionsSection /> : null}
        </>
      );
    case "about":
      return (
        <AboutSection
          appVersionText={context.appVersionText}
          isDesktopApp={context.isDesktopApp}
          serverId={context.activeHostServerId}
          diagnostics={context.aboutDiagnostics}
        />
      );
    default: {
      const Content = SECTION_CONTENT[view.section];
      return Content ? <Content /> : null;
    }
  }
}

interface SettingsBodyContentContext extends SectionBodyRenderContext {
  view: SettingsView;
  pluginPage: { serverId: string; subject: PluginPageSubject } | null;
  handleBackFromDetail: () => void;
  handleOpenProvider: (providerId: string) => void;
  handleHostRemoved: () => void;
}

function renderSettingsBodyContent(context: SettingsBodyContentContext): ReactNode {
  const { view } = context;
  if (context.pluginPage) {
    return (
      <PluginPage
        serverId={context.pluginPage.serverId}
        subject={context.pluginPage.subject}
        onBack={context.handleBackFromDetail}
      />
    );
  }
  if (view.kind === "clientHost") {
    return (
      <ClientHostDetailPage
        serverId={view.serverId}
        onBack={context.handleBackFromDetail}
        onAddHost={context.handleAddHost}
        onHostRemoved={context.handleHostRemoved}
      />
    );
  }
  if (view.kind === "plugin" && view.screenId) {
    // No plugin page here: this screen has its own sidebar row.
    return (
      <PluginSettingsContent
        serverId={view.serverId}
        pluginId={view.pluginId}
        screenId={view.screenId}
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
        onBackToProjects={context.handleBackFromDetail}
      />
    );
  }
  if (view.kind === "provider") {
    return (
      <ProviderDetailPage
        serverId={view.serverId}
        provider={view.providerId}
        onBack={context.handleBackFromDetail}
        onOpenProvider={context.handleOpenProvider}
      />
    );
  }
  if (view.kind === "section") {
    return renderSectionBody(view, context);
  }
  return null;
}

export interface SettingsBodyProps {
  view: SettingsView;
  timingSection: string;
  settings: AppSettings;
  settingsLoading: boolean;
  handleLanguageChange: (language: AppLanguage) => void;
  handleBackFromDetail: () => void;
  handleOpenProvider: (providerId: string) => void;
  handleAddHost: () => void;
  handleHostRemoved: () => void;
  handleSelectClientHost: (serverId: string) => void;
  activeHostServerId: string | null;
  enableBuiltInDaemonOption: EnableBuiltInDaemonOption;
  pluginPage: { serverId: string; subject: PluginPageSubject } | null;
  isDesktopApp: boolean;
  hardwareKeyboardPresent: boolean;
  watchCompanionAvailable: boolean;
}

export default function SettingsBody({
  view,
  timingSection,
  settings,
  settingsLoading,
  handleLanguageChange,
  handleBackFromDetail,
  handleOpenProvider,
  handleAddHost,
  handleHostRemoved,
  handleSelectClientHost,
  activeHostServerId,
  enableBuiltInDaemonOption,
  pluginPage,
  isDesktopApp,
  hardwareKeyboardPresent,
  watchCompanionAvailable,
}: SettingsBodyProps) {
  const { t } = useTranslation();
  const voiceAudioEngine = useVoiceAudioEngineOptional();
  const [isPlaybackTestRunning, setIsPlaybackTestRunning] = useState(false);
  const [playbackTestResult, setPlaybackTestResult] = useState<string | null>(null);
  const appVersion = resolveAppVersion();
  const appVersionText = formatVersionWithPrefix(appVersion);

  useEffect(() => {
    if (!settingsLoading) markSettingsBody(timingSection);
  }, [settingsLoading, timingSection]);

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

  if (settingsLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>{t("settings.loading")}</Text>
      </View>
    );
  }

  return renderSettingsBodyContent({
    view,
    settings,
    handleLanguageChange,
    handleBackFromDetail,
    handleOpenProvider,
    handleAddHost,
    handleHostRemoved,
    handleSelectClientHost,
    activeHostServerId,
    enableBuiltInDaemonOption,
    appVersionText,
    aboutDiagnostics,
    isDesktopApp,
    hardwareKeyboardPresent,
    watchCompanionAvailable,
    pluginPage,
  });
}

export function SettingsAgentProfilesPage({
  serverId,
  onBack,
  onRegisterBeforeLeave,
}: {
  serverId: string;
  onBack?: () => void;
  onRegisterBeforeLeave: (
    guard: {
      isDirty: () => boolean;
      confirmDiscard: () => Promise<boolean>;
      subscribeDirty?: (listener: () => void) => () => void;
    } | null,
  ) => void;
}) {
  return (
    <HostAgentProfilesPage
      serverId={serverId}
      onBack={onBack}
      onRegisterBeforeLeave={onRegisterBeforeLeave}
    />
  );
}

export function SettingsDetailActions({ devicesServerId }: { devicesServerId: string | null }) {
  if (devicesServerId) return <PairDeviceHeaderAction serverId={devicesServerId} />;
  return null;
}

const FLEX_1_STYLE = { flex: 1 } as const;

const styles = StyleSheet.create((theme) => ({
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
  diagnosticCheckRow: { flexWrap: "wrap", gap: theme.spacing[3] },
  diagnosticCheckContent: { minWidth: 200 },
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
  aboutUpdateProgress: {
    marginTop: theme.spacing[2],
    maxWidth: 260,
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
