import { useMemo } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { useInstalledPlugins } from "./registry";
import type { InstalledPlugin } from "./types";

/** The plugin whose sidebar screen takes the place of the built-in Containers row. */
export const CONTAINERS_PLUGIN_ID = "amble-containers";

/** A plugin settings screen with its own row in one computer's settings sidebar. */
export interface HostSidebarScreen {
  pluginId: string;
  screenId: string;
  title: string;
  icon: InstalledPlugin["settingsScreens"][number]["icon"];
  plugin: InstalledPlugin;
}

export function hostSidebarScreens(
  plugins: readonly InstalledPlugin[],
  serverId: string,
): HostSidebarScreen[] {
  return plugins
    .filter((plugin) => plugin.serverId === serverId)
    .flatMap((plugin) =>
      plugin.settingsScreens
        .filter((screen) => screen.placement !== undefined && "sidebar" in screen.placement)
        .map((screen) => ({
          pluginId: plugin.id,
          screenId: screen.id,
          title: plugin.i18n.resolve(screen.title, plugin.locale),
          icon: screen.icon,
          plugin,
        })),
    )
    .sort((left, right) => left.title.localeCompare(right.title));
}

export function useHostSidebarScreens(serverId: string | null): HostSidebarScreen[] {
  const plugins = useInstalledPlugins();
  const supported = useHostFeature(serverId, "pluginSettings");
  return useMemo(
    () => (serverId && supported ? hostSidebarScreens(plugins, serverId) : []),
    [plugins, serverId, supported],
  );
}
