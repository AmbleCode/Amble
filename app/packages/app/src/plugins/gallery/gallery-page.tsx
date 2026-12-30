// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListing } from "@getpaseo/protocol/plugin-registry";
import { preloadMarkdownParser } from "@/components/markdown/parser-ready";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings";
import { ExternalLink } from "@/components/ui/external-link";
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

export type PluginGalleryView = "installed" | "browse" | "community";

function pluginListState(plugins: { isLoading: boolean; isError: boolean }) {
  if (plugins.isLoading) return "loading";
  return plugins.isError ? "failed" : "ready";
}

export function PluginGalleryPage({
  serverId,
  view,
  query,
  compactBrowse,
  includeCommunity = false,
  onBrowse,
}: {
  serverId: string;
  view: PluginGalleryView;
  query: string;
  compactBrowse: boolean;
  includeCommunity?: boolean;
  onBrowse(): void;
}) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "pluginManagement");
  useEffect(() => {
    preloadMarkdownParser();
  }, []);
  useInstalledPlugins();
  const plugins = useLivePluginList(serverId);
  useSectionContentReport("explore", pluginListState(plugins));
  const directory = usePluginDirectory(serverId);
  const [installTarget, setInstallTarget] = useState<InstallTarget | null>(null);
  const installed = useMemo(() => plugins.data ?? [], [plugins.data]);
  const byListing = useMemo(() => installedByListing(installed), [installed]);
  const listed = useMemo(() => withoutBuiltInFeatures(installed), [installed]);
  const listings = useMemo(
    () => new Map((directory.query.data?.plugins ?? []).map((listing) => [listing.id, listing])),
    [directory.query.data],
  );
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
      <BrowseTab
        serverId={serverId}
        installed={byListing}
        query={query}
        onInstall={install}
        featuredOnly={compactBrowse}
        onShowAll={onBrowse}
      />
    );
    if (view === "installed")
      content = (
        <InstalledTab
          serverId={serverId}
          plugins={listed}
          listings={listings}
          query={query}
          onBrowse={onBrowse}
        />
      );
    if (view === "community")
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
      {view === "installed" ? <PluginsOffAlert serverId={serverId} /> : null}
      {content}
      {includeCommunity && plugins.data && !plugins.isError ? (
        <SettingsSection title={t("settings.plugins.gallery.tabs.community")}>
          <CommunityTab
            serverId={serverId}
            plugins={installed}
            query={query}
            onInstall={installCommunity}
          />
        </SettingsSection>
      ) : null}
      <View style={styles.submit}>
        <ExternalLink
          href={SUBMIT_PLUGIN_URL}
          label={t("settings.plugins.gallery.actions.submit")}
          testID="plugin-submit-link"
        />
      </View>
      {installTarget ? (
        <InstallPluginSheet serverId={serverId} target={installTarget} onClose={closeInstall} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  submit: { alignItems: "flex-end", marginTop: theme.spacing[4] },
}));
