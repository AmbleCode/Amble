import type { PluginClientContext } from "@amble/plugin/client";
import { ClaudeModsSettings } from "./client/settings.js";

export default function contribute(client: PluginClientContext) {
  const removeSettings = client.addSettingsScreen({
    id: "mods",
    title: "Claude Code mods",
    icon: "Blocks",
    Component: ClaudeModsSettings,
  });
  const removeCommand = client.addCommandCenterItem({
    id: "manage",
    title: "Manage Claude Code mods",
    icon: "Blocks",
    context: "global",
    onSelect({ openSettings }) {
      openSettings("mods");
    },
  });
  return () => {
    removeCommand();
    removeSettings();
  };
}
