import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AgentSkillsSection, SkillCatalogSection, SkillLibrarySection } from "@/agent-skills";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { SettingsSection } from "@/components/settings";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ServiceConnectionsPage } from "@/features/connections/service-connections";
import { SkillProposalsSection } from "@/features/agent-learning/skill-proposals";
import {
  SetupImportHostSection,
  useSetupImportHost,
} from "@/features/knowledge-and-memory/setup-import";
import {
  PluginGalleryMenu,
  PluginGalleryPage,
  usePluginUpdates,
  type PluginGalleryView,
} from "@/plugins/gallery";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";

type ExploreFilter = "all" | "skills" | "plugins" | "connectors";
type ExploreTab = "browse" | "installed";

function resolveExploreState({
  tab,
  filter,
  query,
  pluginSource,
}: {
  tab: ExploreTab;
  filter: ExploreFilter;
  query: string;
  pluginSource: "browse" | "community";
}) {
  const matches = (kind: ExploreFilter) => filter === "all" || filter === kind;
  const searching = query.trim().length > 0;
  const browse = tab === "browse";
  const overview = browse && filter === "all" && !searching;
  const pluginView: PluginGalleryView =
    tab === "installed" ? "installed" : filter === "plugins" ? pluginSource : "browse";
  return {
    browse,
    searching,
    skillsVisible: !browse && matches("skills"),
    pluginsVisible: matches("plugins"),
    browseSkillsVisible: browse && matches("skills"),
    pluginSourceVisible: browse && filter === "plugins",
    connectorsVisible: filter === "connectors" || (filter === "all" && (!browse || searching)),
    pluginView,
    includeCommunity: browse && pluginView === "browse" && searching,
    compactBrowse: overview,
    featuredSkillsOnly: overview,
  };
}

export function ExplorePage({
  serverId,
  initialFilter = "all",
}: {
  serverId: string;
  initialFilter?: ExploreFilter;
}) {
  const { t } = useTranslation();
  const host = useHosts().find((profile) => profile.serverId === serverId);
  const computerName = host ? hostDisplayName(host) : serverId;
  const updates = usePluginUpdates(serverId).data?.length ?? 0;
  const { available: canImport } = useSetupImportHost(serverId);
  const [tab, setTab] = useState<ExploreTab>("browse");
  const [filter, setFilter] = useState<ExploreFilter>(initialFilter);
  const [query, setQuery] = useState("");
  const [pluginSource, setPluginSource] = useState<"browse" | "community">("browse");
  const [importOpen, setImportOpen] = useState(false);
  const [visitedInstalledSkills, setVisitedInstalledSkills] = useState(false);

  const chooseTab = useCallback((next: ExploreTab) => {
    setTab(next);
    if (next === "installed") setVisitedInstalledSkills(true);
  }, []);
  const showAllPlugins = useCallback(() => {
    setTab("browse");
    setFilter("plugins");
    setPluginSource("browse");
  }, []);
  const importSkills = useCallback(() => setImportOpen(true), []);

  const view = resolveExploreState({ tab, filter, query, pluginSource });

  return (
    <View style={styles.page} testID="explore-page">
      <View style={styles.toolbar}>
        <View style={styles.toolbarTabs}>
          <SegmentedControl<ExploreTab>
            value={tab}
            onValueChange={chooseTab}
            options={[
              { value: "browse", label: t("settings.explore.browse"), testID: "explore-browse" },
              {
                value: "installed",
                label:
                  updates > 0
                    ? t("settings.explore.installedUpdates", { updates })
                    : t("settings.explore.installed"),
                testID: "explore-installed",
              },
            ]}
            variant="pills"
            wrap
          />
        </View>
        <PluginGalleryMenu
          serverId={serverId}
          addLabel={t("settings.explore.add")}
          onImportSkills={canImport ? importSkills : undefined}
        />
      </View>
      <SearchField
        fullWidth
        value={query}
        onChangeText={setQuery}
        placeholder={t("settings.explore.search")}
        clearAccessibilityLabel={t("settings.host.skills.catalog.clearSearch")}
        testID="explore-search"
      />
      <SegmentedControl<ExploreFilter>
        value={filter}
        onValueChange={setFilter}
        options={[
          { value: "all", label: t("settings.explore.all"), testID: "explore-filter-all" },
          {
            value: "connectors",
            label: t("settings.explore.connectors"),
            testID: "explore-filter-connectors",
          },
          { value: "skills", label: t("settings.explore.skills"), testID: "explore-filter-skills" },
          {
            value: "plugins",
            label: t("settings.plugins.title"),
            testID: "explore-filter-plugins",
          },
        ]}
        size="sm"
        variant="pills"
        wrap
        touchLine
      />
      <View style={importOpen ? undefined : styles.hidden}>
        <SetupImportHostSection
          serverId={serverId}
          computerName={computerName}
          open={importOpen}
          onOpenChange={setImportOpen}
        />
      </View>
      {view.pluginSourceVisible ? (
        <SegmentedControl
          options={[
            {
              value: "browse",
              label: t("settings.explore.directory"),
              testID: "explore-source-directory",
            },
            {
              value: "community",
              label: t("settings.plugins.gallery.tabs.community"),
              testID: "explore-source-community",
            },
          ]}
          value={pluginSource}
          onValueChange={setPluginSource}
          size="sm"
          wrap
        />
      ) : null}
      {view.browseSkillsVisible ? (
        <SkillLibrarySection
          serverId={serverId}
          computerName={computerName}
          search={query}
          featuredOnly={view.featuredSkillsOnly}
          onShowAll={() => setFilter("skills")}
        />
      ) : null}
      {view.pluginsVisible ? (
        <PluginGalleryPage
          serverId={serverId}
          view={view.pluginView}
          query={query}
          includeCommunity={view.includeCommunity}
          compactBrowse={view.compactBrowse}
          onBrowse={showAllPlugins}
        />
      ) : null}
      {visitedInstalledSkills ? (
        <PanelVisibilityProvider visible={view.skillsVisible}>
          <View style={view.skillsVisible ? styles.page : styles.hidden}>
            {/* First, because it shows only while something waits and the library below is long. */}
            <View style={view.searching ? styles.hidden : undefined}>
              <SkillProposalsSection serverId={serverId} />
            </View>
            {/* Amble skills come before the optional ones. */}
            <View style={view.searching ? styles.hidden : styles.page}>
              <AgentSkillsSection serverId={serverId} />
            </View>
            <SkillCatalogSection serverId={serverId} computerName={computerName} search={query} />
            <SkillLibrarySection
              serverId={serverId}
              computerName={computerName}
              search={query}
              installedOnly
            />
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {view.connectorsVisible ? (
        <SettingsSection title={t("settings.explore.connectors")}>
          <ServiceConnectionsPage
            serverId={serverId}
            discovery={{ query, installed: !view.browse }}
          />
        </SettingsSection>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: { gap: theme.spacing[4] },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  toolbarTabs: { flexGrow: 1, flexShrink: 1 },
  hidden: { display: "none" },
}));
