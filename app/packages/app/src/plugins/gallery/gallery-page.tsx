// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListing } from "@getpaseo/protocol/plugin-registry";
import { preloadMarkdownParser } from "@/components/markdown/parser-ready";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/external-link";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useInstalledPlugins } from "@/plugins/registry";
import { withoutBuiltInFeatures } from "@/plugins/built-in-features";
import { useSectionContentReport } from "@/features/navigation/settings-timing";
import { BrowseTab } from "./browse-tab";
import { CommunityTab } from "./community/community-tab";
import type { CommunityPlugin } from "./community/discovery";
import { InstallPluginSheet, type InstallTarget } from "./install-sheet";
import { InstalledTab } from "./installed-tab";
import { installedByListing } from "./listing";
import { PluginsOffAlert } from "./plugins-off-alert";
import { useLivePluginList, usePluginDirectory } from "./queries";
import { PluginRowsSkeleton } from "./skeletons";
import { SUBMIT_PLUGIN_URL } from "./submit-plugin";
import { pluginErrorText } from "./error-text";

type GalleryTab = "installed" | "browse" | "community";

function pluginListState(plugins: { isLoading: boolean; isError: boolean }) {
  if (plugins.isLoading) return "loading";
  return plugins.isError ? "failed" : "ready";
}

/**
 * Settings → Plugins: the directory to add more and the plugins on this host, behind one switch.
 * Always opens on Browse.
 */
export function PluginGalleryPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "pluginManagement");
  useEffect(() => {
    preloadMarkdownParser();
  }, []);
  useInstalledPlugins();
  const plugins = useLivePluginList(serverId);
  useSectionContentReport("plugins", pluginListState(plugins));
  const directory = usePluginDirectory(serverId);
  const [tab, setTab] = useState<GalleryTab>("browse");
  const [query, setQuery] = useState("");
  const [installTarget, setInstallTarget] = useState<InstallTarget | null>(null);
  const installed = useMemo(() => plugins.data ?? [], [plugins.data]);
  const byListing = useMemo(() => installedByListing(installed), [installed]);
  const listed = useMemo(() => withoutBuiltInFeatures(installed), [installed]);
  const listings = useMemo(
    () => new Map((directory.query.data?.plugins ?? []).map((listing) => [listing.id, listing])),
    [directory.query.data],
  );
  const tabs = useMemo(
    () => [
      {
        value: "browse" as const,
        label: t("settings.plugins.gallery.tabs.browse"),
        testID: "plugin-tab-browse",
      },
      {
        value: "community" as const,
        label: t("settings.plugins.gallery.tabs.community"),
        testID: "plugin-tab-community",
      },
      {
        value: "installed" as const,
        label: plugins.data
          ? t("settings.plugins.gallery.tabs.installedCount", { count: listed.length })
          : t("settings.plugins.gallery.tabs.installed"),
        testID: "plugin-tab-installed",
      },
    ],
    [listed, plugins.data, t],
  );
  const browse = useCallback(() => setTab("browse"), []);
  const install = useCallback(
    (listing: PluginListing) => setInstallTarget({ kind: "listing", listing }),
    [],
  );
  const installCommunity = useCallback(
    (plugin: CommunityPlugin) => setInstallTarget({ kind: "community", plugin }),
    [],
  );
  const closeInstall = useCallback(() => setInstallTarget(null), []);
  const retry = useCallback(() => void plugins.refetch(), [plugins]);

  if (!connected)
    return (
      <Alert
        size="md"
        variant="warning"
        title={t("settings.plugins.states.offlineTitle")}
        description={t("settings.plugins.states.offlineDescription")}
      />
    );
  if (!supported)
    return <Alert size="md" variant="warning" title={t("settings.plugins.states.updateTitle")} />;

  let content = <PluginRowsSkeleton testID="plugin-list-loading" />;
  if (plugins.isError) {
    content = (
      <Alert
        size="sm"
        variant="error"
        title={t("settings.plugins.states.errorTitle")}
        description={pluginErrorText(plugins.error)}
      >
        <Button variant="outline" onPress={retry}>
          {t("settings.plugins.states.retry")}
        </Button>
      </Alert>
    );
  } else if (plugins.data) {
    content = (
      <BrowseTab serverId={serverId} installed={byListing} query={query} onInstall={install} />
    );
    if (tab === "installed")
      content = (
        <InstalledTab
          serverId={serverId}
          plugins={listed}
          listings={listings}
          query={query}
          onBrowse={browse}
        />
      );
    if (tab === "community")
      content = (
        <CommunityTab
          serverId={serverId}
          plugins={installed}
          query={query}
          onInstall={installCommunity}
        />
      );
  }

  return (
    <View>
      <View style={styles.toolbar}>
        <SegmentedControl options={tabs} value={tab} onValueChange={setTab} testID="plugin-tabs" />
        <View style={styles.search}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={
              tab === "installed"
                ? t("settings.plugins.gallery.search.installed")
                : t("settings.plugins.gallery.search.browse")
            }
            clearAccessibilityLabel={t("settings.plugins.gallery.search.clear")}
            testID="plugin-search"
          />
        </View>
      </View>
      <View style={styles.submit}>
        <ExternalLink
          href={SUBMIT_PLUGIN_URL}
          label={t("settings.plugins.gallery.actions.submit")}
          testID="plugin-submit-link"
        />
      </View>
      {tab === "installed" ? <PluginsOffAlert serverId={serverId} /> : null}
      {content}
      {installTarget ? (
        <InstallPluginSheet serverId={serverId} target={installTarget} onClose={closeInstall} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    marginBottom: theme.spacing[3],
  },
  submit: { alignItems: "flex-end", marginBottom: theme.spacing[4] },
  // The search box sits at the end of the row, as on the website, and takes the whole row when the
  // tabs leave it too little room.
  search: { flexGrow: 1, flexBasis: 220, flexDirection: "row", justifyContent: "flex-end" },
}));
