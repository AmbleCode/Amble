import { useMemo } from "react";
import { PluginSettingsContent } from "@/plugins/settings";
import { useInstalledPlugins } from "@/plugins/registry";
import type { InstalledPlugin } from "@/plugins/types";
import { useHostFeature } from "@/runtime/host-features";
import type { RoutingTabContribution } from "./routing-section";

const noop = () => undefined;

/** The optional placement fields of a plugin settings screen (see `PluginSettingsScreenContribution`). */
interface RoutingTabMarks {
  placement?: { page?: string };
  routingTab?: boolean;
}

function isRoutingTab(screen: object): boolean {
  const marks: RoutingTabMarks = screen;
  return marks.placement?.page === "ai.routing" || marks.routingTab === true;
}

/** Settings screens an installed plugin marked for the Routing page, as tabs for one host. */
export function routingTabsFromPlugins(
  plugins: readonly InstalledPlugin[],
  serverId: string,
): RoutingTabContribution[] {
  return plugins
    .filter((plugin) => plugin.serverId === serverId)
    .flatMap((plugin) =>
      plugin.settingsScreens
        .filter((screen) => isRoutingTab(screen))
        .map((screen) => ({
          id: `${plugin.id}/${screen.id}`,
          label: plugin.i18n.resolve(screen.title, plugin.locale),
          render: () => (
            <PluginSettingsContent
              serverId={serverId}
              pluginId={plugin.id}
              screenId={screen.id}
            />
          ),
        })),
    );
}

/**
 * Tabs contributed by installed plugins. This reuses the plugin settings-screen mechanism, so a
 * plugin needs no second registration API: it adds a settings screen with
 * `placement: { page: "ai.routing" }` (or the earlier `routingTab: true`).
 */
export function usePluginRoutingTabs(serverId: string): RoutingTabContribution[] {
  const plugins = useInstalledPlugins();
  const supported = useHostFeature(serverId, "pluginSettings");
  return useMemo(
    () => (supported ? routingTabsFromPlugins(plugins, serverId) : []),
    [plugins, serverId, supported],
  );
}
