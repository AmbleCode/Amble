// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  View,
  type PressableStateCallbackType,
  type ViewStyle,
} from "react-native";
import { useNavigation, useRouter } from "expo-router";
import { useIsFocused, usePreventRemove } from "expo-router/react-navigation";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import Server from "lucide-react-native/icons/server";
import { SearchField } from "@/components/ui/search-field";
import { ComboboxTrigger, type ComboboxTriggerState } from "@/components/ui/combobox-trigger";
import { type EditingTextInputHandle } from "@/components/ui/text-input";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { SidebarSeparator } from "@/components/sidebar/sidebar-separator";
import { HostPicker as SharedHostPicker } from "@/components/hosts/host-picker";
import { HostStatusIcon } from "@/hosts/host-status-icon";
import type { SurfaceBackdrop } from "@/styles/surface-backdrop";
import { AppearanceText as Text } from "@/appearance/text";
import { SettingsSubpageChromeContext } from "@/components/settings/subpage";
import { useSettingsSubpageShell } from "@/screens/settings/use-subpage-shell";
import { useHardwareKeyboardPresent } from "@/keyboard";
import { useHostFeature } from "@/runtime/host-features";
import { useAddHost } from "@/hosts/add-host";
import { registerRouteLeaveGuard } from "@/navigation/route-leave-guard";
import { watchCompanionModule } from "@/features/mobile-viewer/watch-companion/platform";
import { useAppSettings } from "@/hooks/use-settings";
import { useHosts } from "@/runtime/host-runtime";
import {
  hostDisplayName,
  orderHostsLocalFirst,
  resolveActiveHostServerId,
  type HostProfile,
} from "@/types/host-connection";
import { TitlebarDragSurface } from "@/components/desktop/titlebar-drag-surface";
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import { BackHeader } from "@/components/headers/back-header";
import { PageLayout } from "@/components/page-layout";
import { isElectronRuntime } from "@/desktop/host";
import { aiAgentsTabForHostSection } from "@/screens/settings/ai-agents-tabs";
import { isExperimentsAvailable } from "@/screens/settings/experiments-availability";
import {
  SELF_REPORTING_SECTIONS,
  abandonSectionSwitch,
  markSectionSwitch,
  markSettingsShell,
  reportSectionContent,
} from "@/features/navigation/settings-timing";
import {
  HOST_TASK_GROUPS,
  groupSettingsItems,
  hostRailSlug,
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
import type { PluginPageSubject } from "@/plugins/gallery";
import { GENERATIVE_UI_PLUGIN_ID } from "@/plugins/built-in-features";
import {
  CONTAINERS_PLUGIN_ID,
  useHostSidebarScreens,
  type HostSidebarScreen,
} from "@/plugins/host-sidebar";
import { PluginIconView } from "@/plugins/icons";
import { buildPluginSettingsRoute } from "@/plugins/settings/routes";
import { SurfaceErrorBoundary } from "@/plugins/surface-error-boundary";
import {
  SETTINGS_DESKTOP_DETAIL_MIN_WIDTH,
  SETTINGS_DESKTOP_SIDEBAR_WIDTH,
  useIsCompactFormFactor,
} from "@/constants/layout";
import { resolveLayoutValue } from "@/components/ui/control-sizing";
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
import {
  openProviderSettings,
  returnFromSettings,
  type SettingsView,
} from "@/navigation/settings-navigation";
import {
  HOST_SECTION_ITEMS,
  HOST_SHORTCUT_ITEMS,
  SIDEBAR_SECTION_ITEMS,
  isSectionAvailable,
} from "@/screens/settings/settings-catalog";
import { isNative, isWeb } from "@/constants/platform";
import type { AppLanguage } from "@/i18n/locales";
import { retryLanguage } from "@/i18n/provider";

const LazySettingsBody = lazy(() => import("@/screens/settings/settings-body"));
const LazySettingsDetailActions = lazy(() =>
  import("@/screens/settings/settings-body").then((module) => ({
    default: module.SettingsDetailActions,
  })),
);
const LazySettingsAgentProfilesPage = lazy(() =>
  import("@/screens/settings/settings-body").then((module) => ({
    default: module.SettingsAgentProfilesPage,
  })),
);

function hostDestinationSlug(section: HostSectionSlug): HostSectionSlug {
  return aiAgentsTabForHostSection(section) ? "ai" : hostRailSlug(section);
}

function SettingsBodyLoading() {
  const { t } = useTranslation();
  return (
    <View style={styles.loadingContainer} testID="settings-body-loading">
      <Text style={styles.loadingText}>{t("settings.loading")}</Text>
    </View>
  );
}

const settingsBodyLoading = <SettingsBodyLoading />;

function makeSidebarItemStyle({
  isCompact,
  isSelected,
}: {
  isCompact: boolean;
  isSelected: boolean;
}) {
  return ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
    sidebarStyles.item,
    isCompact ? sidebarStyles.itemCompact : sidebarStyles.itemWide,
    Boolean(hovered) && sidebarStyles.itemHovered,
    isSelected && sidebarStyles.itemSelected,
    pressed && sidebarStyles.itemPressed,
  ];
}

function useSortedHosts(hosts: HostProfile[], localServerId: string | null): HostProfile[] {
  return useMemo(() => orderHostsLocalFirst(hosts, localServerId), [hosts, localServerId]);
}

interface SidebarSectionButtonProps {
  itemId: SettingsSectionSlug;
  label: string;
  icon: ComponentType<{ size: number; color: string }>;
  isSelected: boolean;
  onSelect: (section: SettingsSectionSlug) => void;
}

function SidebarSectionButton({
  itemId,
  label,
  icon: IconComponent,
  isSelected,
  onSelect,
}: SidebarSectionButtonProps) {
  const { theme, rt } = useUnistyles();
  const isCompact = useIsCompactFormFactor();
  const handlePress = useCallback(() => {
    onSelect(itemId);
  }, [onSelect, itemId]);
  const accessibilityState = useMemo(() => ({ selected: isSelected }), [isSelected]);
  const itemStyle = useMemo(
    () => makeSidebarItemStyle({ isCompact, isSelected }),
    [isCompact, isSelected],
  );
  const labelStyle = useMemo(
    () => [
      sidebarStyles.label,
      isCompact ? sidebarStyles.labelCompact : sidebarStyles.labelWide,
      isSelected && { color: theme.colors.foreground },
    ],
    [isCompact, isSelected, theme.colors.foreground],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-current={isSelected ? "location" : undefined}
      onPress={handlePress}
      testID={`settings-section-${itemId}`}
      style={itemStyle}
    >
      <IconComponent
        size={densityIconSize(rt, "md")}
        color={isSelected ? theme.colors.foreground : theme.colors.foregroundMuted}
      />
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

interface SidebarHostSectionButtonProps<Id extends string> {
  itemId: Id;
  label: string;
  icon: ComponentType<{ size: number; color: string }>;
  isSelected: boolean;
  onSelect: (section: Id) => void;
}

function SidebarHostSectionButton<Id extends string>({
  itemId,
  label,
  icon: IconComponent,
  isSelected,
  onSelect,
}: SidebarHostSectionButtonProps<Id>) {
  const { theme, rt } = useUnistyles();
  const isCompact = useIsCompactFormFactor();
  const handlePress = useCallback(() => {
    onSelect(itemId);
  }, [onSelect, itemId]);
  const accessibilityState = useMemo(() => ({ selected: isSelected }), [isSelected]);
  const itemStyle = useMemo(
    () => makeSidebarItemStyle({ isCompact, isSelected }),
    [isCompact, isSelected],
  );
  const labelStyle = useMemo(
    () => [
      sidebarStyles.label,
      isCompact ? sidebarStyles.labelCompact : sidebarStyles.labelWide,
      isSelected && { color: theme.colors.foreground },
    ],
    [isCompact, isSelected, theme.colors.foreground],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-current={isSelected ? "location" : undefined}
      onPress={handlePress}
      testID={`settings-host-section-${itemId}`}
      style={itemStyle}
    >
      <IconComponent
        size={densityIconSize(rt, "md")}
        color={isSelected ? theme.colors.foreground : theme.colors.foregroundMuted}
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
  const isCompact = useIsCompactFormFactor();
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
      isCompact ? sidebarStyles.pickerTriggerCompact : sidebarStyles.pickerTriggerWide,
      hovered && sidebarStyles.pickerTriggerHovered,
      pressed && sidebarStyles.itemPressed,
    ],
    [isCompact],
  );
  const renderTriggerContent = useCallback(
    ({ hovered, pressed }: ComboboxTriggerState) => {
      let backdrop: SurfaceBackdrop;
      if (pressed) {
        backdrop = "surfaceSidebarSelected";
      } else if (hovered) {
        backdrop = "surfaceSidebarHover";
      } else {
        backdrop = layout === "mobile" ? "surface1" : "surfaceSidebar";
      }
      return (
        <>
          {activeHost ? (
            <HostStatusIcon serverId={activeHost.serverId} size="md" density backdrop={backdrop} />
          ) : null}
          <Text
            style={[
              sidebarStyles.pickerTriggerLabel,
              isCompact ? sidebarStyles.labelCompact : sidebarStyles.labelWide,
            ]}
            numberOfLines={1}
          >
            {activeHost?.label ?? t("settings.groups.host")}
          </Text>
        </>
      );
    },
    [activeHost, isCompact, layout, t],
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
  const isCompact = useIsCompactFormFactor();
  return (
    <View
      style={[
        sidebarStyles.group,
        isCompact ? sidebarStyles.groupCompact : sidebarStyles.groupWide,
      ]}
    >
      {label ? (
        <Text
          style={[
            sidebarStyles.groupLabel,
            isCompact ? sidebarStyles.groupLabelCompact : sidebarStyles.groupLabelWide,
          ]}
        >
          {label}
        </Text>
      ) : null}
      <View
        style={[
          sidebarStyles.island,
          isCompact ? sidebarStyles.islandCompact : sidebarStyles.islandWide,
        ]}
      >
        {children}
      </View>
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
  const isCompact = useIsCompactFormFactor();
  const itemStyle = useMemo(
    () => makeSidebarItemStyle({ isCompact, isSelected: false }),
    [isCompact],
  );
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
      style={itemStyle}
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
  const isCompact = useIsCompactFormFactor();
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
        <Text
          style={[
            sidebarStyles.groupLabel,
            isCompact ? sidebarStyles.groupLabelCompact : sidebarStyles.groupLabelWide,
          ]}
        >
          {label}
        </Text>
      </View>
      <View
        style={[
          sidebarStyles.scopeChevronSlot,
          isCompact && sidebarStyles.scopeChevronSlotCompact,
          expanded ? sidebarStyles.scopeChevronExpanded : sidebarStyles.scopeChevronCollapsed,
        ]}
      >
        <ChevronRight size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
      </View>
    </Pressable>
  );
}

/** The computer row to highlight for the current view. */
function selectedHostSectionFor(view: SettingsView): HostSectionSlug | null {
  let selectedHostSection: HostSectionSlug | null = null;
  if (view.kind === "host") {
    // A slug that opens another destination's page (providers, usage, extensions, ...)
    // highlights that destination; a retained Experiments link on an official build presents
    // Overview. The sidebar must highlight what the page shows.
    selectedHostSection = hostDestinationSlug(view.section);
    if (view.section === "experiments" && !isExperimentsAvailable()) selectedHostSection = "daemon";
  }
  if (view.kind === "project") selectedHostSection = "projects";
  if (view.kind === "provider") selectedHostSection = "providers";
  if (view.kind === "plugin" || view.kind === "pluginListing") selectedHostSection = "explore";
  // Built-in features are not plugins to a person, so their options light no plugin row.
  if (isBuiltInFeatureView(view)) selectedHostSection = null;
  return selectedHostSection;
}

/** A plugin's row in the computer's sidebar, drawn like the built-in rows around it. */
function SidebarPluginScreenButton({
  screen,
  isSelected,
  onSelect,
}: {
  screen: HostSidebarScreen;
  isSelected: boolean;
  onSelect: (screen: HostSidebarScreen) => void;
}) {
  const Icon = useCallback(
    ({ size, color }: { size: number; color: string }) => (
      <SurfaceErrorBoundary
        installation={screen.plugin}
        Surface={screen.icon}
        renderError={renderNothing}
      >
        <PluginIconView icon={screen.icon} size={size} color={color} />
      </SurfaceErrorBoundary>
    ),
    [screen.icon, screen.plugin],
  );
  const handleSelect = useCallback(() => onSelect(screen), [onSelect, screen]);
  return (
    <SidebarHostSectionButton
      itemId={`${screen.pluginId}-${screen.screenId}`}
      label={screen.title}
      icon={Icon}
      isSelected={isSelected}
      onSelect={handleSelect}
    />
  );
}

/** The options of a feature that ships with Amble, which is installed as a plugin underneath. */
function isBuiltInFeatureView(view: SettingsView): boolean {
  return (
    view.kind === "plugin" &&
    view.pluginId === GENERATIVE_UI_PLUGIN_ID &&
    view.screenId !== undefined
  );
}

/** The computer's plugin rows, and the one the current view is showing. */
function usePluginSidebarRows(view: SettingsView, serverId: string | null) {
  const screens = useHostSidebarScreens(serverId);
  const selected =
    view.kind === "plugin"
      ? screens.find(
          (screen) => screen.pluginId === view.pluginId && screen.screenId === view.screenId,
        )
      : undefined;
  return {
    screens,
    selected,
    hasContainers: screens.some((screen) => screen.pluginId === CONTAINERS_PLUGIN_ID),
  };
}

function renderNothing() {
  return null;
}

interface SettingsSidebarProps {
  view: SettingsView;
  onSelectSection: (section: SettingsSectionSlug) => void;
  onSelectHostSection: (section: HostSectionSlug) => void;
  onSelectPluginScreen: (screen: HostSidebarScreen) => void;
  onSelectHost: (serverId: string) => void;
  onAddHost: () => void;
  onBackToWorkspace: () => void;
  activeHostServerId: string | null;
  layout: "desktop" | "mobile";
}

function useAvailableHostSections(serverId: string | null, pluginContainers: boolean) {
  const remoteApp = useHostFeature(serverId, "streamRemoteApp");
  const wholeDesktop = useHostFeature(serverId, "streamWholeDesktop");
  const containers = useHostFeature(serverId, "temporaryContainers");
  const experiments = useMemo(() => isExperimentsAvailable(), []);
  return HOST_SECTION_ITEMS.filter(
    (item) =>
      (item.id !== "remote-desktop" || remoteApp || wholeDesktop) &&
      // The Containers plugin brings its own row; without it this row offers to install it.
      (item.id !== "containers" || (containers && !pluginContainers)) &&
      (item.id !== "experiments" || experiments),
  );
}

function SettingsSidebar({
  view,
  onSelectSection,
  onSelectHostSection,
  onSelectPluginScreen,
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
  const pluginRows = usePluginSidebarRows(view, activeHostServerId);
  const hostSectionItems = useAvailableHostSections(activeHostServerId, pluginRows.hasContainers);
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
  const isCompact = useIsCompactFormFactor();
  const groupLabelStyle = useMemo(
    () => [
      sidebarStyles.groupLabel,
      isCompact ? sidebarStyles.groupLabelCompact : sidebarStyles.groupLabelWide,
    ],
    [isCompact],
  );
  const isDesktop = layout === "desktop";
  const actionItemStyle = useMemo(
    () => makeSidebarItemStyle({ isCompact, isSelected: false }),
    [isCompact],
  );
  const actionLabelStyle = useMemo(
    () => [sidebarStyles.label, isCompact ? sidebarStyles.labelCompact : sidebarStyles.labelWide],
    [isCompact],
  );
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
  const selectedHostSection = pluginRows.selected ? null : selectedHostSectionFor(view);

  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<EditingTextInputHandle>(null);
  const clearSearch = useCallback(() => {
    searchInputRef.current?.reset();
    setSearchQuery("");
  }, []);
  const normalizedSearch = searchQuery.trim();
  const hasSearch = normalizedSearch.length > 0;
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
  // Building the searchable copy index is only needed once someone searches.
  const searchIndex = useMemo(
    () =>
      hasSearch
        ? buildSettingsSearchIndex({
            t,
            appDestinations: items,
            hostDestinations: [
              ...hostGroups.flatMap((group) => group.items),
              ...HOST_SHORTCUT_ITEMS,
            ],
            hosts: sortedHosts.map((host) => ({
              serverId: host.serverId,
              label: hostDisplayName(host),
            })),
            hostServerId: activeHostServerId,
            isNative,
            isDesktopApp,
            appScopeLabel: t("settings.groups.thisDevice"),
            hostScopeLabel: t("settings.groups.computer"),
          })
        : null,
    [activeHostServerId, hasSearch, hostGroups, isDesktopApp, items, sortedHosts, t],
  );
  const searchResults = useMemo(
    () => (searchIndex ? searchSettings(searchIndex, normalizedSearch) : []),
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
            backdrop={layout === "mobile" ? "surface1" : "surfaceSidebar"}
          />
        );
      }
      const item =
        result.kind === "app"
          ? items.find((entry) => entry.id === result.id)
          : [...HOST_SECTION_ITEMS, ...HOST_SHORTCUT_ITEMS].find((entry) => entry.id === result.id);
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
                <View
                  key={group.id}
                  style={[
                    sidebarStyles.hostSectionGroup,
                    isCompact && sidebarStyles.hostSectionGroupCompact,
                  ]}
                >
                  {/* A group heading that repeats one of its own destination labels names the
                      same thing twice; the row already names it, so the heading is omitted. The
                      Computer group sits directly under the host picker, which already says which
                      computer these rows are for; its heading would be a third "computer" line. */}
                  {group.id !== "computer" &&
                  shouldShowGroupLabel(
                    t(group.labelKey),
                    group.items.map((item) => t(item.labelKey)),
                  ) ? (
                    <Text style={groupLabelStyle}>{t(group.labelKey)}</Text>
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
                    {group.id === "work"
                      ? pluginRows.screens.map((screen) => (
                          <SidebarPluginScreenButton
                            key={`${screen.pluginId}/${screen.screenId}`}
                            screen={screen}
                            isSelected={pluginRows.selected === screen}
                            onSelect={onSelectPluginScreen}
                          />
                        ))
                      : null}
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
            style={actionItemStyle}
          >
            <Plus size={densityIconSize(rt, "md")} color={theme.colors.foregroundMuted} />
            <Text style={actionLabelStyle} numberOfLines={1}>
              {t("settings.addHost")}
            </Text>
          </Pressable>
          {enableBuiltInDaemonOption.visible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("settings.enableBuiltInDaemon")}
              onPress={enableBuiltInDaemonOption.onPress}
              testID="settings-enable-built-in-daemon"
              style={actionItemStyle}
            >
              <Server size={densityIconSize(rt, "md")} color={theme.colors.foregroundMuted} />
              <Text style={actionLabelStyle} numberOfLines={1}>
                {t("settings.enableBuiltInDaemon")}
              </Text>
            </Pressable>
          ) : null}
        </SidebarGroup>
      )}
      {railItems.account.length > 0 ? (
        <>
          <SidebarSeparator />
          <SidebarGroup
            label={
              shouldShowGroupLabel(
                t("settings.sections.account"),
                railItems.account.map((item) => t(item.labelKey)),
              )
                ? t("settings.sections.account")
                : undefined
            }
          >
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
        {/* Mounted afresh with the font: on web a live size change leaves its padding behind. */}
        <SearchField
          key={theme.fontSize.base}
          inputRef={searchInputRef}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t("settings.search.placeholder")}
          clearAccessibilityLabel={t("shell.commandCenter.clearSearch")}
          fullWidth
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
          <TitlebarDragSurface style={sidebarStyles.sidebarDragArea}>
            <WindowChromeSafeArea placement="below" />
            <SidebarHeaderRow
              icon={ArrowLeft}
              label={t("settings.backToWorkspace")}
              onPress={onBackToWorkspace}
              testID="settings-back-to-workspace"
            />
          </TitlebarDragSurface>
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
  renderContent,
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
  renderContent: () => ReactNode;
}) {
  const isStandaloneAgentProfilesView = view.kind === "host" && view.section === "agent-profiles";
  const pageTitle =
    !isCompactLayout &&
    (view.kind === "project" || view.kind === "provider" || view.kind === "clientHost")
      ? undefined
      : detailTitle;

  const shell = useSettingsSubpageShell({
    isCompactLayout,
    title: pageTitle,
    onBack,
    actions: detailActions,
  });

  return (
    <WindowChromeRegion corners={isCompactLayout ? "both" : "top-right"}>
      <View
        ref={paneRef}
        style={isCompactLayout ? desktopStyles.compactContentPane : desktopStyles.contentPane}
        testID={isCompactLayout ? undefined : "settings-detail-pane"}
      >
        {isStandaloneAgentProfilesView ? (
          <Suspense fallback={settingsBodyLoading}>
            <LazySettingsAgentProfilesPage
              serverId={view.serverId}
              onBack={isCompactLayout ? onBack : undefined}
              onRegisterBeforeLeave={onRegisterBeforeLeave}
            />
          </Suspense>
        ) : (
          <SettingsSubpageChromeContext.Provider value={shell.setSubpage}>
            <PageLayout
              // A project or provider page draws its own title on desktop, naming the list it came from.
              title={shell.title}
              onBack={shell.onBack}
              actions={shell.actions}
              width={detailWidth}
              wide={wide}
              scrollKey={shell.scrollKey}
              titleTestID={isCompactLayout ? undefined : "settings-detail-header-title"}
              testID={isCompactLayout ? undefined : "settings-detail-scroll-body"}
            >
              {renderContent()}
            </PageLayout>
          </SettingsSubpageChromeContext.Provider>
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
  onContentLayout: () => void;
  /** Opens the add-computer flow once per distinct value (from an `?addHost=` link). */
  openAddHostIntent?: string | null;
}

export default function SettingsScreen({
  view,
  onContentLayout,
  openAddHostIntent = null,
}: SettingsScreenProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const { settings, isLoading: settingsLoading, updateSettings } = useAppSettings();
  // Log-only timing (features/navigation/settings-timing): one line per open.
  const timingSection =
    view.kind === "host"
      ? (aiAgentsTabForHostSection(view.section) ?? view.section)
      : view.kind === "section"
        ? view.section
        : view.kind;
  // Sections that report their own loading state; the rest have nothing to wait for.
  useEffect(() => {
    if (SELF_REPORTING_SECTIONS.has(timingSection)) return;
    reportSectionContent(timingSection, "ready");
  }, [timingSection]);
  useEffect(() => () => abandonSectionSwitch(timingSection), [timingSection]);
  const isDesktopApp = isElectronRuntime();
  const hardwareKeyboardPresent = useHardwareKeyboardPresent();
  const watchCompanionAvailable = useMemo(() => watchCompanionModule() !== null, []);
  const isCompactLayout = useIsCompactFormFactor();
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
      // The body loads separately; the frames allowed for finding the row start once it is in.
      if (scope?.querySelector('[data-testid="settings-body-loading"]')) {
        frame = requestAnimationFrame(run);
        return;
      }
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
      )
        .filter((element) => element.offsetParent !== null)
        // A field's pressable frame is not the control: focus goes to the field inside it.
        .filter(
          (element) => !(element.tabIndex < 0 && element.querySelector("input, textarea, select")),
        );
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
      if (language === settings.language) {
        retryLanguage(language);
        return;
      }
      void updateSettings({ language });
    },
    [settings.language, updateSettings],
  );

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

  const handleSelectPluginScreen = useCallback(
    (screen: HostSidebarScreen) => {
      if (!activeHostServerId) return;
      clearSettingsReveal();
      const target = buildPluginSettingsRoute(activeHostServerId, screen.pluginId, screen.screenId);
      guardNavigation(() => navigateRoute(target));
    },
    [activeHostServerId, guardNavigation, navigateRoute],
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

  const handleOpenProvider = useCallback(
    (providerId: string) => {
      if (view.kind !== "provider") return;
      guardNavigation(() => openProviderSettings(view.serverId, providerId));
    },
    [guardNavigation, view],
  );

  const handleBackToWorkspace = useCallback(() => {
    const canOpenSidebar = isCompactLayout && sortedHosts.length > 0;
    guardNavigation(() => returnFromSettings({ kind: "root" }, { canOpenSidebar }));
  }, [guardNavigation, isCompactLayout, sortedHosts.length]);

  // The header names the plugin; its tabs name the open settings screen.
  const wideContent =
    view.kind === "host" &&
    (view.section === "integrations" || view.section === "service-connections");
  const _pluginDisplayName = usePluginDisplayName(view.kind === "plugin" ? view : null);
  // A plugin's page draws its own header; the compact back header names the plugin.
  // A screen with its own sidebar row reads as a settings page, not as part of the plugin's page.
  const sidebarRowTitle = usePluginSidebarRows(view, activeHostServerId).selected?.title;
  const sidebarScreenTitle = isBuiltInFeatureView(view)
    ? t("generativeUiCards.title")
    : sidebarRowTitle;
  const pluginPage = useMemo((): { serverId: string; subject: PluginPageSubject } | null => {
    if (sidebarScreenTitle !== undefined) return null;
    if (view.kind === "plugin")
      return {
        serverId: view.serverId,
        subject: { kind: "installed", pluginId: view.pluginId, screenId: view.screenId },
      };
    if (view.kind === "pluginListing")
      return { serverId: view.serverId, subject: { kind: "listing", listingId: view.listingId } };
    return null;
  }, [sidebarScreenTitle, view]);
  const detailTitle = ((): string | undefined => {
    // The plugin page heads itself with the plugin's name and icon.
    if (pluginPage) return undefined;
    if (sidebarScreenTitle !== undefined) return sidebarScreenTitle;
    if (view.kind === "host") {
      // A slug that opens another destination's page is titled for that destination.
      // A shortcut page keeps its own name, though no sidebar row carries it.
      const item =
        HOST_SHORTCUT_ITEMS.find((s) => s.id === view.section) ??
        HOST_SECTION_ITEMS.find((s) => s.id === hostDestinationSlug(view.section));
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

  const isExplore = view.kind === "host" && hostDestinationSlug(view.section) === "explore";
  const devicesServerId = view.kind === "host" && view.section === "devices" ? view.serverId : null;
  const detailActions = useMemo(() => {
    if (devicesServerId) {
      return (
        <Suspense fallback={null}>
          <LazySettingsDetailActions devicesServerId={devicesServerId} />
        </Suspense>
      );
    }
    return undefined;
  }, [devicesServerId]);
  // The gallery and a plugin's page share one width, so opening a plugin keeps the page edges put.
  const detailWidth = isExplore || pluginPage ? "wide" : "default";

  const renderContent = () => {
    if (settingsLoading) return settingsBodyLoading;
    return (
      <Suspense fallback={settingsBodyLoading}>
        <LazySettingsBody
          view={view}
          timingSection={timingSection}
          settings={settings}
          settingsLoading={settingsLoading}
          handleLanguageChange={handleLanguageChange}
          handleBackFromDetail={handleBackFromDetail}
          handleOpenProvider={handleOpenProvider}
          handleAddHost={handleAddHost}
          handleHostRemoved={handleHostRemoved}
          handleSelectClientHost={handleSelectClientHost}
          activeHostServerId={activeHostServerId}
          enableBuiltInDaemonOption={enableBuiltInDaemonOption}
          pluginPage={pluginPage}
          isDesktopApp={isDesktopApp}
          hardwareKeyboardPresent={hardwareKeyboardPresent}
          watchCompanionAvailable={watchCompanionAvailable}
        />
      </Suspense>
    );
  };

  // Mobile root: full-screen sidebar-as-list.
  if (isCompactLayout && view.kind === "root") {
    return (
      <View style={[styles.container, COMPACT_ROOT_TOUCH_STYLE]} onLayout={handleShellLayout}>
        <BackHeader title={t("settings.title")} onBack={handleBackToWorkspace} />
        <ScrollView
          style={[styles.scrollView, COMPACT_ROOT_TOUCH_STYLE]}
          contentContainerStyle={insetBottomStyle}
        >
          <SettingsSidebar
            view={view}
            onSelectSection={handleSelectSection}
            onSelectHostSection={handleSelectHostSection}
            onSelectPluginScreen={handleSelectPluginScreen}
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
              onSelectPluginScreen={handleSelectPluginScreen}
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
          renderContent={renderContent}
        />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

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
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  scrollView: {
    flex: 1,
  },
}));

// Compact /settings root only scrolls vertically, so allow vertical browser
// panning while leaving horizontal edge swipes to MobileGestureWrapper on web.
const COMPACT_ROOT_TOUCH_STYLE = isWeb
  ? ({ touchAction: "pan-y" } as unknown as ViewStyle)
  : undefined;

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
  },
  groupCompact: {
    gap: theme.spacing[1],
  },
  groupWide: {
    gap: theme.spacing[0.5],
  },
  groupLabel: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foregroundExtraMuted,
    paddingVertical: theme.spacing[1],
  },
  groupLabelCompact: {
    paddingHorizontal: theme.spacing[4],
  },
  groupLabelWide: {
    paddingHorizontal: theme.spacing[2],
  },
  hostSectionGroup: { gap: theme.spacing[0.5] },
  hostSectionGroupCompact: { gap: theme.spacing[1] },
  searchWrap: { paddingHorizontal: theme.spacing[2], paddingTop: theme.spacing[2] },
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
    minHeight: 36,
    borderRadius: theme.borderRadius.lg,
  },
  scopeChevronSlot: {
    width: theme.iconSize.md,
    height: theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: theme.spacing[1],
  },
  scopeChevronSlotCompact: { marginRight: theme.spacing[4] },
  scopeChevronCollapsed: { transform: [{ rotate: "0deg" }] },
  scopeChevronExpanded: { transform: [{ rotate: "90deg" }] },
  island: {
    overflow: "hidden",
  },
  islandCompact: {
    gap: 2,
    borderRadius: theme.borderRadius["2xl"],
  },
  islandWide: {
    gap: theme.spacing[0.5],
    borderRadius: 0,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing[1],
  },
  itemCompact: {
    gap: theme.spacing[3],
    minHeight: 52,
    paddingHorizontal: theme.spacing[4],
    borderRadius: 0,
    backgroundColor: theme.colors.surface1,
  },
  itemWide: {
    gap: theme.spacing[2],
    minHeight: resolveLayoutValue(density.tightRowHeight, { compactLayout: false }),
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: "transparent",
  },
  itemHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  itemSelected: {
    backgroundColor: theme.colors.surfaceSidebarSelected,
  },
  // The workspace rows' pressed fill.
  itemPressed: {
    backgroundColor: theme.colors.surfaceSidebarSelected,
  },
  label: {
    color: theme.colors.foregroundMuted,
    fontWeight: theme.fontWeight.normal,
    flex: 1,
  },
  labelCompact: {
    fontSize: theme.fontSize.lg,
  },
  labelWide: {
    fontSize: theme.fontSize.base,
  },
  pickerTrigger: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing[1],
  },
  pickerTriggerCompact: {
    gap: theme.spacing[3],
    minHeight: 52,
    paddingHorizontal: theme.spacing[4],
    borderRadius: 0,
    backgroundColor: theme.colors.surface1,
  },
  pickerTriggerWide: {
    gap: theme.spacing[2],
    minHeight: resolveLayoutValue(density.tightRowHeight, { compactLayout: false }),
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: "transparent",
  },
  pickerTriggerHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  pickerTriggerLabel: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.normal,
  },
}));
