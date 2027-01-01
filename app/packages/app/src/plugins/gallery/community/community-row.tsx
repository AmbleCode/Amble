import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { openExternalUrl } from "@/utils/open-external-url";
import { usePluginOperation } from "../operations";
import { PluginRow } from "../plugin-row";
import { SourceBadge } from "../source-badge";
import { discoverCommunityPlugins, type CommunityPlugin } from "./discovery";

const STALE_MS = 10 * 60_000;

export function communitySubject(plugin: CommunityPlugin): string {
  return `community:${plugin.repository}`;
}

/** Plugins other people publish on GitHub. Nothing here is installed or turned on by itself. */
export function useCommunityPlugins(enabled: boolean) {
  return useFetchQuery({
    queryKey: ["community-plugins"] as const,
    queryFn: () => discoverCommunityPlugins(),
    enabled,
    dataShape: "value",
    staleTimeMs: STALE_MS,
    refetchOnMount: true,
  });
}

export function CommunityRow({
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
  const source = plugin.official
    ? t("settings.plugins.gallery.community.official")
    : t("settings.plugins.gallery.community.badge");
  const badge = useMemo(() => <SourceBadge label={source} />, [source]);
  const meta = [
    ...(plugin.official ? [] : [t("settings.plugins.gallery.community.unreviewed")]),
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
      badge={badge}
      icon={plugin.icon}
      description={plugin.description}
      meta={meta}
      error={!installed && operation?.status === "failed" ? operation.error : undefined}
      onPress={open}
      accessibilityLabel={`${plugin.name}, ${source}`}
      testID={`plugin-community-${plugin.repository}`}
    >
      <Button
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
