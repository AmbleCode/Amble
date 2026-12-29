import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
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
import { PluginGalleryMenu, PluginGalleryPage, type PluginGalleryView } from "@/plugins/gallery";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";

type ExploreFilter = "all" | "skills" | "plugins" | "connectors";
type ExploreTab = "browse" | "installed";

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

  const matches = (kind: ExploreFilter) => filter === "all" || filter === kind;
  const searching = query.trim().length > 0;
  const browse = tab === "browse";
  const skillsVisible = !browse && matches("skills");
  const pluginsVisible = matches("plugins");
  const connectorsVisible = filter === "connectors" || (filter === "all" && (!browse || searching));
  const pluginView: PluginGalleryView =
    tab === "installed" ? "installed" : filter === "plugins" ? pluginSource : "browse";

  return (
    <View style={styles.page} testID="explore-page">
      <View style={styles.toolbar}>
        <SegmentedControl<ExploreTab>
          value={tab}
          onValueChange={chooseTab}
          options={[
            { value: "browse", label: t("settings.explore.browse"), testID: "explore-browse" },
            {
              value: "installed",
              label: t("settings.explore.installed"),
              testID: "explore-installed",
            },
          ]}
          variant="pills"
          wrap
        />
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
      {browse && filter === "plugins" ? (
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
      {browse && matches("skills") ? (
        <SkillLibrarySection
          serverId={serverId}
          computerName={computerName}
          search={query}
          featuredOnly={filter === "all" && !searching}
          onShowAll={() => setFilter("skills")}
        />
      ) : null}
      {pluginsVisible ? (
        <PluginGalleryPage
          serverId={serverId}
          view={pluginView}
          query={query}
          includeCommunity={browse && pluginView === "browse" && searching}
          compactBrowse={browse && filter === "all" && !searching}
          onBrowse={showAllPlugins}
        />
      ) : null}
      {visitedInstalledSkills ? (
        <PanelVisibilityProvider visible={skillsVisible}>
          <View style={skillsVisible ? styles.page : styles.hidden}>
            <SkillCatalogSection serverId={serverId} computerName={computerName} search={query} />
            <SkillLibrarySection
              serverId={serverId}
              computerName={computerName}
              search={query}
              installedOnly
            />
            <View style={searching ? styles.hidden : styles.page}>
              <SkillProposalsSection serverId={serverId} />
              <AgentSkillsSection serverId={serverId} />
            </View>
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {connectorsVisible ? (
        <SettingsSection title={t("settings.explore.connectors")}>
          <ServiceConnectionsPage serverId={serverId} discovery={{ query, installed: !browse }} />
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
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  hidden: { display: "none" },
}));
