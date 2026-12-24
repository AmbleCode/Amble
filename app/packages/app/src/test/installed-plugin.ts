import { PluginTranslationRuntime } from "@amble/plugin/client/host";
import { createAmbleApi } from "@amble/client";
import { DaemonClient } from "@amble/client/internal/daemon-client";
import { QueryClient } from "@tanstack/react-query";
import type { InstalledPlugin } from "@/plugins/types";

export function createInstalledPlugin(serverId: string): InstalledPlugin {
  return {
    id: "dashboard",
    serverId,
    clientBundle: "",
    lifetime: new AbortController(),
    locale: "en",
    i18n: new PluginTranslationRuntime({ getLocale: () => "en", subscribe: () => () => {} }),
    amble: createAmbleApi(
      new DaemonClient({
        url: "ws://127.0.0.1:1",
        clientId: "plugin-markdown-test",
        reconnect: { enabled: false },
      }),
    ),
    invoke: async () => ({}),
    subscribe: () =>
      Object.assign(() => undefined, {
        ready: Promise.resolve(),
        release: () => Promise.resolve(),
      }),
    queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    cleanup: () => undefined,
    settingsScreens: [],
    surfaces: [],
    sidebarViews: [],
    sidebarItems: { header: [], footer: [] },
    legacySidebarItems: [],
    workspaceRowBadgeItems: [],
    filePanels: [],
    composerItems: [],
    composerPillItems: [],
    newWorkspaceItems: [],
    workspacePanels: [],
    actions: [],
    keybindings: [],
    commandCenterItems: [],
    clientSlashCommands: [],
    attachmentSources: [],
    themes: [],
    chatFooterItems: [],
    timelineTransformers: [],
    timelineRenderers: [],
    notificationOpenHandlers: [],
  };
}

export async function disposeInstalledPlugin(plugin: InstalledPlugin): Promise<void> {
  plugin.lifetime.abort();
  try {
    await plugin.amble.dispose();
  } finally {
    plugin.queryClient.clear();
  }
}
