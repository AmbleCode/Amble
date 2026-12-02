import type { PluginClientContext } from "@amble/plugin/client";
import { DictationPanel, DictationSettings } from "./client/dictation";

export default function contribute(client: PluginClientContext) {
  const remove = client.addScreen({
    id: "dictation",
    title: "Whisper dictation",
    Component: DictationPanel,
  });
  const command = client.addCommandCenterItem({
    id: "dictation",
    title: "Open Whisper dictation",
    icon: "Mic",
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "dictation" });
    },
  });
  const settings = client.addSettingsScreen({
    id: "dictation",
    title: "Whisper dictation",
    icon: "Mic",
    Component: DictationSettings,
  });
  return () => {
    remove();
    command();
    settings();
  };
}
