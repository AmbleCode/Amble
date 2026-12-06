import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { EditingTextInput } from "@/components/ui/text-input";
import { isWeb } from "@/constants/platform";
import { settingsStyles } from "@/styles/settings";
import { createRegistryClient, type RegistryClient } from "./public-registry";
import { ExtensionDetails, RegistryLink } from "./details";
import { ExtensionMark, PLATFORM_LABELS } from "./identity";
import { VSCODIUM_META, VSCODIUM_SUMMARY, VscodiumExtension, VscodiumIcon } from "./vscodium";
import { TeamsActionPanel, useTeamsSubtitle } from "./teams";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { formatPluginInstallation } from "@getpaseo/protocol/plugin-source-reference";
import { builtExtensions, filterExtensionCatalog, type BuiltExtension } from "./built-catalog";
import { mergeInstalledAddons } from "./installed-addons";
import { mergeAddonCatalog, mergeAddonDownloads } from "./public-addons";
import { usePublicAddons } from "./use-public-addons";
import {
  BackToExtensions,
  BuiltExtensionDetail,
  InstalledBadge,
  builtExtensionIcon,
} from "./entry-detail";
import type { DownloadStatus } from "./built-extension";
import { useReleaseDownloads } from "./use-release-downloads";
import { ReinstallPrompt } from "./reinstall-prompt";
import {
  hostPluginsNotice,
  resolveAddonUpdate,
  resolveInstalledStatus,
  type HostPluginsState,
  type InstalledStatus,
} from "./installed-state";
import { useInstalledExtensions } from "./use-installed-extensions";
import type { ReleasedExtension } from "./release-downloads";
import {
  extensionPlatforms,
  filterExtensions,
  type ExtensionListing,
  type ExtensionPlatform,
} from "./registry";

const VSCODIUM_ICON = <VscodiumIcon />;

const SearchInput = withUnistyles(EditingTextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
  selectionColor: theme.colors.accent,
}));
const platforms = ["all", ...extensionPlatforms] as const;
/** The list and the detail sit side by side from this container width up. */
const SPLIT_MIN_WIDTH = 860;
type RegistryStatus = ReturnType<RegistryClient["getSnapshot"]>;
interface Selection {
  kind: "built" | "ide" | "community";
  id: string;
}
const selectionKey = (selection: Selection) => `${selection.kind}:${selection.id}`;
const IDE_SELECTION: Selection = { kind: "ide", id: "vscodium" };

/**
 * Installed add-ons the host reports, with the management controls the owner of the list
 * supplies (enable switch, actions menu, plugin settings). Curated shows each one as its
 * own row, so the Add-ons page needs no separate installed list.
 */
export interface ManagedAddons {
  plugins: readonly PluginListItem[];
  renderControls(plugin: PluginListItem): ReactNode;
  errorFor(plugin: PluginListItem): string | undefined;
  /** Chip naming the runtime kind (Tool extensions / Interface plugins). */
  kindLabel(plugin: PluginListItem): string;
}

export function ExtensionsSection({
  heading = true,
  serverId,
  categories = ["plugin", "addon"],
  managed,
}: {
  heading?: boolean;
  serverId?: string;
  categories?: readonly ("plugin" | "addon")[];
  managed?: ManagedAddons;
}) {
  const [client, setClient] = useState<RegistryClient | null>(null);
  useEffect(() => {
    const registry = createRegistryClient();
    setClient(registry);
    return () => registry.close();
  }, []);
  const { t } = useTranslation();
  if (client)
    return (
      <ExtensionsCatalog
        client={client}
        heading={heading}
        serverId={serverId}
        categories={categories}
        managed={managed}
      />
    );
  return (
    <SettingsSection title={t("Extensions")} heading={heading}>
      <Text style={settingsStyles.rowHint}>{t("Loading extension listings…")}</Text>
    </SettingsSection>
  );
}

function PlatformButton({
  platform,
  selected,
  onSelect,
}: {
  platform: ExtensionPlatform | "all";
  selected: boolean;
  onSelect(platform: ExtensionPlatform | "all"): void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(platform), [onSelect, platform]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      accessibilityState={accessibilityState}
      onPress={select}
    >
      {t(PLATFORM_LABELS[platform])}
    </Button>
  );
}

/** One scannable row for every kind of extension: identity, install state, one action. */
function ExtensionRow({
  selection,
  name,
  summary,
  meta,
  icon,
  badge,
  platformBadges,
  controls,
  error,
  footnote,
  testID,
  selected,
  isFirst,
  onSelect,
  registerNode,
}: {
  selection: Selection;
  name: string;
  summary: string;
  meta: string;
  icon?: ReactNode;
  badge?: ReactNode;
  platformBadges?: readonly ExtensionPlatform[];
  /** Management controls of an installed add-on, beside View details. */
  controls?: ReactNode;
  error?: string;
  footnote?: string;
  testID?: string;
  selected: boolean;
  isFirst: boolean;
  onSelect(selection: Selection): void;
  registerNode(key: string, node: View | null): void;
}) {
  const { t } = useTranslation();
  const key = selectionKey(selection);
  const select = useCallback(() => onSelect(selection), [onSelect, selection]);
  const ref = useCallback((node: View | null) => registerNode(key, node), [key, registerNode]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={[styles.row, !isFirst && settingsStyles.rowBorder]} testID={testID}>
      <ExtensionMark name={name}>{icon}</ExtensionMark>
      <View style={styles.rowBody}>
        <View style={styles.rowText}>
          <View style={styles.titleRow}>
            <Text style={settingsStyles.rowTitle} numberOfLines={2}>
              {name}
            </Text>
            {badge}
          </View>
          <Text style={settingsStyles.rowHint} numberOfLines={2}>
            {summary}
          </Text>
          <Text style={settingsStyles.rowHint} numberOfLines={1}>
            {meta}
          </Text>
          {footnote ? (
            <Text style={settingsStyles.rowHint} numberOfLines={1}>
              {footnote}
            </Text>
          ) : null}
          {error ? <Text style={settingsStyles.rowError}>{error}</Text> : null}
          {platformBadges?.length ? (
            <View style={styles.badges}>
              {platformBadges.map((platform) => (
                <StatusBadge key={platform} size="xs" label={t(PLATFORM_LABELS[platform])} />
              ))}
            </View>
          ) : null}
        </View>
        <View style={styles.rowActions}>
          <Button
            ref={ref}
            variant={selected ? "secondary" : "outline"}
            accessibilityLabel={t("View details: {{name}}", { name })}
            accessibilityState={accessibilityState}
            onPress={select}
          >
            {t("View details")}
          </Button>
          {controls}
        </View>
      </View>
    </View>
  );
}

function RegistryNotice({ status, refresh }: { status: RegistryStatus; refresh(): void }) {
  const { t } = useTranslation();
  if (!status.code) return null;
  return (
    <View accessibilityLiveRegion="polite" style={[settingsStyles.card, styles.panel]}>
      {!status.catalog ? (
        <Text style={settingsStyles.rowTitle}>{t("Extension registry unavailable")}</Text>
      ) : null}
      <Text style={settingsStyles.rowError}>
        {t("Could not refresh extension listings. Try again.")} ({status.code})
      </Text>
      {status.catalog ? (
        <Text style={settingsStyles.rowHint}>
          {t("Previously loaded listings remain available.")}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button variant="outline" onPress={refresh}>
          {t("Retry")}
        </Button>
      </View>
    </View>
  );
}

function RegistryFooter({ status, refresh }: { status: RegistryStatus; refresh(): void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.footer}>
      <View style={styles.actions}>
        <Button variant="outline" disabled={status.refreshing} onPress={refresh}>
          {status.refreshing ? t("Refreshing…") : t("Refresh")}
        </Button>
        <RegistryLink
          label={t("View community registry")}
          url="https://github.com/AmbleCode/extensions"
        />
      </View>
      {status.checkedAt ? (
        <Text style={settingsStyles.rowHint}>
          {t("Last checked: {{time}}", { time: new Date(status.checkedAt).toLocaleString() })}
        </Text>
      ) : null}
    </View>
  );
}

function curatedMatches(platform: string, query: string, terms: string): boolean {
  return (
    ["all", "windows", "macos", "linux"].includes(platform) &&
    terms.includes(query.trim().toLowerCase())
  );
}

/** Shown beside the list until something is chosen: the path every extension follows. */
function DetailIntro() {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.panel]} testID="extensions-detail-intro">
      <Text style={settingsStyles.rowTitle}>{t("Choose an extension to see how it works")}</Text>
      <Text style={settingsStyles.rowHint}>
        {t(
          "Each one is optional and not bundled with Amble. Browsing installs nothing, and Amble works without them.",
        )}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {t("1. Choose Install and turn on. Amble downloads and verifies it on your computer.")}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {t("2. It is added and enabled for you. Amble agents then discover the tools it declares.")}
      </Text>
    </View>
  );
}

function BuiltDetail({
  entry,
  download,
  downloadStatus,
  installed,
  serverId,
  onBack,
  showBack,
  heading,
  onInstalled,
}: {
  entry: BuiltExtension;
  download?: ReleasedExtension;
  downloadStatus: DownloadStatus;
  installed: InstalledStatus;
  serverId?: string;
  onBack(): void;
  showBack: boolean;
  heading: boolean;
  onInstalled(): void;
}) {
  const { t } = useTranslation();
  const teamsSubtitle = useTeamsSubtitle();
  const ownsPanel = entry.id === "amble-teams" && !download;
  let subtitle = t(
    download ? "Version {{version}} · {{license}}" : "Source {{version}} · {{license}}",
    { version: entry.version, license: entry.license },
  );
  if (ownsPanel) subtitle = teamsSubtitle;
  if (entry.synthesized) subtitle = t("Installed add-on");
  const panel = useMemo(
    () => (ownsPanel ? <TeamsActionPanel serverId={serverId} installed={installed} /> : undefined),
    [ownsPanel, serverId, installed],
  );
  return (
    <BuiltExtensionDetail
      entry={entry}
      subtitle={subtitle}
      download={download}
      downloadStatus={downloadStatus}
      installed={installed}
      serverId={serverId}
      onBack={onBack}
      showBack={showBack}
      heading={heading}
      onInstalled={onInstalled}
      panel={panel}
    />
  );
}

function BuiltRow({
  entry,
  download,
  releaseMissing = false,
  hostPlugins,
  managed,
  selected,
  isFirst,
  onSelect,
  registerNode,
}: {
  entry: BuiltExtension;
  download?: ReleasedExtension;
  releaseMissing?: boolean;
  hostPlugins: HostPluginsState;
  managed?: ManagedAddons;
  selected: boolean;
  isFirst: boolean;
  onSelect(selection: Selection): void;
  registerNode(key: string, node: View | null): void;
}) {
  const { t } = useTranslation();
  const selection = useMemo<Selection>(() => ({ kind: "built", id: entry.id }), [entry.id]);
  const installed = resolveInstalledStatus(hostPlugins, entry.id);
  const update = resolveAddonUpdate(installed, entry.id, entry.version);
  // The Add-ons page hands over the management controls of every add-on installed here.
  const plugin = managed?.plugins.find((candidate) => candidate.id === entry.id);
  const synthesized = entry.synthesized === true;
  const name = synthesized ? entry.name : t(entry.name);
  const badge = (
    <>
      {managed && plugin ? <StatusBadge size="xs" label={managed.kindLabel(plugin)} /> : null}
      <InstalledBadge installed={installed} />
      {update ? <StatusBadge size="xs" label={t("Update available")} variant="warning" /> : null}
    </>
  );
  let meta = t(
    download ? "Version {{version}} · {{license}}" : "Source {{version}} · {{license}}",
    { version: entry.version, license: entry.license },
  );
  if (synthesized) {
    meta = plugin?.installation ? formatPluginInstallation(plugin.installation) : entry.directory;
  }
  if (releaseMissing) meta += ` · ${t("Release not published yet")}`;
  return (
    <ExtensionRow
      selection={selection}
      name={name}
      summary={synthesized ? entry.summary : t(entry.summary)}
      meta={meta}
      footnote={plugin && name !== plugin.id ? plugin.id : undefined}
      controls={managed && plugin ? managed.renderControls(plugin) : undefined}
      error={managed && plugin ? managed.errorFor(plugin) : undefined}
      testID={plugin ? `plugin-row-${plugin.id}` : undefined}
      icon={builtExtensionIcon(entry)}
      badge={badge}
      selected={selected}
      isFirst={isFirst}
      onSelect={onSelect}
      registerNode={registerNode}
    />
  );
}

function CommunityRow({
  entry,
  selected,
  isFirst,
  onSelect,
  registerNode,
}: {
  entry: ExtensionListing;
  selected: boolean;
  isFirst: boolean;
  onSelect(selection: Selection): void;
  registerNode(key: string, node: View | null): void;
}) {
  const selection = useMemo<Selection>(() => ({ kind: "community", id: entry.id }), [entry.id]);
  return (
    <ExtensionRow
      selection={selection}
      name={entry.name}
      summary={entry.summary}
      meta={`${entry.author} · ${entry.license.id} · ${entry.version}`}
      platformBadges={entry.compatibility.platforms}
      selected={selected}
      isFirst={isFirst}
      onSelect={onSelect}
      registerNode={registerNode}
    />
  );
}

export function ExtensionsCatalog({
  client,
  heading = true,
  serverId,
  categories = ["plugin", "addon"],
  managed,
}: {
  client: RegistryClient;
  heading?: boolean;
  serverId?: string;
  categories?: readonly ("plugin" | "addon")[];
  managed?: ManagedAddons;
}) {
  const { t } = useTranslation();
  const status = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  const releases = useReleaseDownloads();
  const refreshDownloads = releases.refresh;
  const publicAddons = usePublicAddons();
  const refreshPublicAddons = publicAddons.refresh;
  const managedPlugins = managed?.plugins;
  const addonCatalog = useMemo(
    () =>
      mergeInstalledAddons(
        mergeAddonCatalog(builtExtensions, publicAddons.catalog?.addons ?? []),
        managedPlugins,
      ),
    [publicAddons.catalog, managedPlugins],
  );
  const addonDownloads = useMemo(
    () =>
      mergeAddonDownloads(publicAddons.catalog?.addons ?? [], releases.downloads, builtExtensions),
    [publicAddons.catalog, releases.downloads],
  );
  const { state: hostPlugins, refresh: refreshInstalled } = useInstalledExtensions(serverId);
  const pluginsNotice = hostPluginsNotice(hostPlugins);
  let downloadStatus: DownloadStatus = "checking";
  if (releases.checked) downloadStatus = "ready";
  if (releases.unavailable) downloadStatus = "unavailable";
  const [query, setQuery] = useState("");
  const [searchGeneration, setSearchGeneration] = useState(0);
  const [platform, setPlatform] = useState<ExtensionPlatform | "all">("all");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [width, setWidth] = useState(0);
  const rowNodes = useRef(new Map<string, View | null>());
  const restoreKey = useRef<string | null>(null);
  useEffect(() => {
    void client.refresh();
  }, [client]);
  const refresh = useCallback(() => {
    void client.refresh();
    refreshDownloads();
    refreshPublicAddons();
    refreshInstalled();
  }, [client, refreshDownloads, refreshPublicAddons, refreshInstalled]);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width)),
    [],
  );
  const registerNode = useCallback((key: string, node: View | null) => {
    if (node) rowNodes.current.set(key, node);
    else rowNodes.current.delete(key);
  }, []);
  const open = useCallback((next: Selection) => setSelection(next), []);
  const back = useCallback(() => {
    setSelection((current) => {
      restoreKey.current = current ? selectionKey(current) : null;
      return null;
    });
  }, []);
  const clear = useCallback(() => {
    setQuery("");
    setPlatform("all");
    setSearchGeneration((generation) => generation + 1);
  }, []);
  // Returning to the list lands on the row that was open instead of the top of the page.
  useEffect(() => {
    if (selection || !restoreKey.current) return;
    const node = rowNodes.current.get(restoreKey.current) as unknown as HTMLElement | undefined;
    restoreKey.current = null;
    if (!isWeb || !node) return;
    node.scrollIntoView?.({ block: "nearest" });
    node.focus?.();
  }, [selection]);

  const split = width >= SPLIT_MIN_WIDTH;
  const includeCommunity = categories.includes("plugin");
  const entries = includeCommunity ? filterExtensions(status.catalog, query, platform) : [];
  const selectedCommunity =
    selection?.kind === "community"
      ? status.catalog?.extensions.find(
          (entry) => entry.id === selection.id && entry.status === "listed",
        )
      : undefined;
  const selectedBuilt =
    selection?.kind === "built"
      ? addonCatalog.find((entry) => entry.id === selection.id)
      : undefined;
  const selectedIde = selection?.kind === "ide";
  const hasDetail = Boolean(selectedCommunity || selectedBuilt || selectedIde);
  const showIde =
    categories.includes("addon") &&
    curatedMatches(platform, query, "vscodium ide code editor git terminals mit");
  const built = filterExtensionCatalog(addonCatalog, query, platform, categories);
  const hasFilters = query.trim().length > 0 || platform !== "all";
  const hasListings =
    status.catalog?.extensions.some((entry) => entry.status === "listed") === true;
  // The notice already names an unavailable registry; the empty state must not repeat it.
  const unavailable = !status.catalog && Boolean(status.code);
  let emptyTitle = t("No community extensions listed yet");
  if (hasListings) emptyTitle = t("No matching community extensions");
  if (status.refreshing && !status.catalog) emptyTitle = t("Loading community extension listings…");
  const notice = <RegistryNotice status={status} refresh={refresh} />;
  const footer = <RegistryFooter status={status} refresh={refresh} />;
  const rowSelected = (key: string) => selection !== null && selectionKey(selection) === key;

  let detail: ReactNode = null;
  if (selectedCommunity) {
    detail = (
      <>
        <ExtensionDetails
          key={`${selectedCommunity.id}:${selectedCommunity.commit}`}
          entry={selectedCommunity}
          onBack={back}
          title={t("Extensions")}
          heading={heading && !split}
          showBack={!split}
        >
          {notice}
        </ExtensionDetails>
        {split ? null : <SettingsSection title={t("Community registry")}>{footer}</SettingsSection>}
      </>
    );
  } else if (selectedBuilt) {
    detail = (
      <BuiltDetail
        key={selectedBuilt.id}
        entry={selectedBuilt}
        download={addonDownloads[selectedBuilt.id]}
        downloadStatus={releases.missing.includes(selectedBuilt.id) ? "missing" : downloadStatus}
        installed={resolveInstalledStatus(hostPlugins, selectedBuilt.id)}
        serverId={serverId}
        onBack={back}
        showBack={!split}
        heading={heading && !split}
        onInstalled={refreshInstalled}
      />
    );
  } else if (selectedIde) {
    detail = (
      <SettingsSection title={t("Extensions")} heading={heading && !split}>
        {split ? null : <BackToExtensions onBack={back} />}
        <VscodiumExtension />
      </SettingsSection>
    );
  }

  const list = (
    <>
      <SettingsSection title={t("Extensions")} heading={heading}>
        <Text style={styles.lede}>
          {t(
            "Optional tools you choose to add. Browsing installs nothing, and Amble works without them. Pick one to see how it works before you download it.",
          )}
        </Text>
        <ReinstallPrompt
          enabled={categories.includes("addon")}
          serverId={serverId}
          catalog={addonCatalog}
          downloads={addonDownloads}
          onInstalled={refreshInstalled}
        />
        <SearchInput
          key={searchGeneration}
          accessibilityLabel={t("Search extensions")}
          placeholder={t("Search by name, author or license")}
          initialValue={query}
          onChangeText={setQuery}
          maxLength={128}
          autoCorrect={false}
          autoCapitalize="none"
          style={styles.searchInput}
        />
        <View style={styles.actions}>
          {platforms.map((value) => (
            <PlatformButton
              key={value}
              platform={value}
              selected={value === platform}
              onSelect={setPlatform}
            />
          ))}
          {hasFilters ? (
            <Button variant="ghost" onPress={clear}>
              {t("Clear filters")}
            </Button>
          ) : null}
        </View>
      </SettingsSection>
      {showIde || built.length ? (
        <SettingsSection title={t("Curated")}>
          {releases.unavailable ? (
            <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
              {t("Could not check release downloads. Choose Refresh to try again.")}{" "}
              (MARKETPLACE_CATALOG_UNAVAILABLE)
            </Text>
          ) : null}
          {pluginsNotice ? (
            <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
              {t(pluginsNotice)}
            </Text>
          ) : null}
          <View style={settingsStyles.card}>
            {showIde ? (
              <ExtensionRow
                selection={IDE_SELECTION}
                name={t("VSCodium IDE")}
                summary={t(VSCODIUM_SUMMARY)}
                meta={t(VSCODIUM_META)}
                icon={VSCODIUM_ICON}
                selected={rowSelected(selectionKey(IDE_SELECTION))}
                isFirst
                onSelect={open}
                registerNode={registerNode}
              />
            ) : null}
            {built.map((entry, index) => (
              <BuiltRow
                key={entry.id}
                entry={entry}
                download={addonDownloads[entry.id]}
                releaseMissing={releases.missing.includes(entry.id) && !addonDownloads[entry.id]}
                hostPlugins={hostPlugins}
                managed={managed}
                selected={rowSelected(`built:${entry.id}`)}
                isFirst={!showIde && index === 0}
                onSelect={open}
                registerNode={registerNode}
              />
            ))}
          </View>
        </SettingsSection>
      ) : null}
      {!includeCommunity && !showIde && built.length === 0 ? (
        <View style={[settingsStyles.card, styles.panel]} accessibilityLiveRegion="polite">
          <Text style={settingsStyles.rowTitle}>{t("uiRecovery.noMatchingAddons")}</Text>
          {releases.unavailable || publicAddons.unavailable ? (
            <Text style={settingsStyles.rowHint}>
              {t("Could not check release downloads. Choose Refresh to try again.")}{" "}
              (MARKETPLACE_CATALOG_UNAVAILABLE)
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button variant="outline" onPress={refresh}>
              {t("Refresh")}
            </Button>
          </View>
        </View>
      ) : null}
      {includeCommunity ? (
        <SettingsSection title={t("Community")}>
          {notice}
          {entries.length ? (
            <View style={settingsStyles.card}>
              {entries.map((entry, index) => (
                <CommunityRow
                  key={entry.id}
                  entry={entry}
                  selected={rowSelected(`community:${entry.id}`)}
                  isFirst={index === 0}
                  onSelect={open}
                  registerNode={registerNode}
                />
              ))}
            </View>
          ) : null}
          {!entries.length && !unavailable ? (
            <View style={[settingsStyles.card, styles.panel]} accessibilityLiveRegion="polite">
              <Text style={settingsStyles.rowTitle}>{emptyTitle}</Text>
            </View>
          ) : null}
          {footer}
        </SettingsSection>
      ) : null}
    </>
  );

  // Narrow: the detail replaces the list; Back returns to the same filters and row.
  if (!split) return <View onLayout={onLayout}>{hasDetail ? detail : list}</View>;
  return (
    <View onLayout={onLayout} style={styles.split}>
      <View style={styles.listColumn}>{list}</View>
      <View style={styles.detailColumn}>{hasDetail ? detail : <DetailIntro />}</View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  lede: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  panel: { padding: theme.spacing[4], gap: theme.spacing[2] },
  footer: { gap: theme.spacing[1], minWidth: 0 },
  split: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[6], minWidth: 0 },
  listColumn: { width: 360, flexShrink: 0, minWidth: 0 },
  detailColumn: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    minWidth: 0,
  },
  // Text and action share one rail beside the mark; the action drops below on narrow widths.
  rowBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  rowActions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0 },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    marginTop: theme.spacing[2],
  },
  searchInput: {
    minWidth: 0,
    minHeight: 44,
    backgroundColor: theme.colors.surface1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
}));
