import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { SettingsCard } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { settingsStyles } from "@/styles/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { usePluginOperation } from "../operations";
import { PluginRow } from "../plugin-row";
import { PluginRowsSkeleton } from "../skeletons";
import {
  CommunityLimitError,
  discoverCommunityPlugins,
  installedFromRepository,
  type CommunityPlugin,
} from "./discovery";

const STALE_MS = 10 * 60_000;

export function communitySubject(plugin: CommunityPlugin): string {
  return `community:${plugin.repository}`;
}

function CommunityRow({
  serverId,
  plugin,
  installed,
  canInstall,
  onInstall,
}: {
  serverId: string;
  plugin: CommunityPlugin;
  installed: boolean;
  canInstall: boolean;
  onInstall(plugin: CommunityPlugin): void;
}) {
  const { t } = useTranslation();
  const operation = usePluginOperation(serverId, communitySubject(plugin));
  const open = useCallback(() => void openExternalUrl(plugin.url), [plugin.url]);
  const install = useCallback(() => onInstall(plugin), [onInstall, plugin]);
  const meta = [
    plugin.official
      ? t("settings.plugins.gallery.community.official")
      : t("settings.plugins.gallery.community.unreviewed"),
    plugin.license ?? t("settings.plugins.gallery.community.noLicense"),
    `${plugin.repository}@${plugin.commit.slice(0, 7)}`,
  ].join(" · ");
  const running = operation?.status === "running";
  let label = t("settings.plugins.gallery.actions.install");
  if (installed) label = t("settings.plugins.gallery.actions.installed");
  else if (running) label = t("settings.plugins.gallery.actions.installing");
  return (
    <PluginRow
      name={plugin.name}
      icon={plugin.icon}
      description={plugin.description}
      meta={meta}
      error={!installed && operation?.status === "failed" ? operation.error : undefined}
      onPress={open}
      accessibilityLabel={plugin.name}
      testID={`plugin-community-${plugin.repository}`}
    >
      <Button
        size="sm"
        variant="outline"
        onPress={install}
        disabled={installed || running || !canInstall}
        loading={running}
        testID={`plugin-community-install-${plugin.repository}`}
      >
        {label}
      </Button>
    </PluginRow>
  );
}

/** Plugins other people publish on GitHub. Nothing here is installed or turned on by itself. */
export function CommunityTab({
  serverId,
  plugins,
  query,
  onInstall,
}: {
  serverId: string;
  plugins: readonly PluginListItem[];
  query: string;
  onInstall(plugin: CommunityPlugin): void;
}) {
  const { t } = useTranslation();
  // COMPAT(pluginInstallDisabled): added in v0.2.7, remove gate after 2027-12-17.
  const canInstall = useHostFeature(serverId, "pluginInstallDisabled");
  const found = useFetchQuery({
    queryKey: ["community-plugins"] as const,
    queryFn: () => discoverCommunityPlugins(),
    dataShape: "value",
    staleTimeMs: STALE_MS,
    refetchOnMount: true,
  });
  const retry = useCallback(() => void found.refetch(), [found]);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (found.data ?? []).filter((plugin) =>
      [plugin.name, plugin.description, plugin.repository]
        .join("\n")
        .toLowerCase()
        .includes(needle),
    );
  }, [found.data, query]);

  if (found.isError)
    return (
      <Alert
        size="sm"
        variant="error"
        title={
          found.error instanceof CommunityLimitError
            ? t("settings.plugins.gallery.community.limit")
            : t("settings.plugins.gallery.community.error")
        }
      >
        <Button variant="outline" onPress={retry}>
          {t("settings.plugins.states.retry")}
        </Button>
      </Alert>
    );
  if (!found.data) return <PluginRowsSkeleton testID="plugin-community-loading" />;
  let empty: string | null = null;
  if (!found.data.length) empty = t("settings.plugins.gallery.community.empty");
  else if (!shown.length) empty = t("settings.plugins.gallery.empty.noMatches");
  return (
    <View style={styles.body}>
      {canInstall ? null : (
        <Alert size="sm" variant="warning" title={t("settings.plugins.gallery.community.update")} />
      )}
      <SettingsCard testID="plugin-community-list">
        {empty ? (
          <View style={styles.empty}>
            <Text style={settingsStyles.rowHint}>{empty}</Text>
          </View>
        ) : (
          shown.map((plugin) => (
            <CommunityRow
              key={plugin.repository}
              serverId={serverId}
              plugin={plugin}
              installed={installedFromRepository(plugins, plugin.repository) !== undefined}
              canInstall={canInstall}
              onInstall={onInstall}
            />
          ))
        )}
      </SettingsCard>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3] },
  empty: { padding: theme.spacing[6], alignItems: "center" },
}));
