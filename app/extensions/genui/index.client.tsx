import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import React from "react";
import { CARDS_OFF_MESSAGE } from "./shared/card-sets";
import { buildFullInstructions } from "./shared/instructions";
import { genuiSettings, parseFolders } from "./shared/settings";
import {
  appendDemoRpc,
  genuiBlockDataSchema,
  genuiTextDataSchema,
} from "./shared/rpc";
import {
  GENUI_BLOCK_KIND,
  GENUI_TEXT_KIND,
  splitTimelineMessage,
} from "./shared/segment";
import { TimelineBlockItem, TimelineTextItem } from "./client/live-ui";
import type { WorkspaceLayout } from "./client/web";
import { registerQueuePills } from "./client/queue-pill";
import { GenUiSettingsScreen } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  const playAudio = async (dataUrl: string) => {
    const comma = dataUrl.indexOf(",");
    if (comma === -1) return;
    const header = dataUrl.slice(0, comma);
    const mimeMatch = /^data:([^;]+);base64$/i.exec(header);
    const mimeType = mimeMatch?.[1] ?? "audio/wav";
    const base64 = dataUrl.slice(comma + 1);
    await client.playAudio({ base64, mimeType });
  };

  const host = client as PluginClientContext & { workspaceLayout?: WorkspaceLayout };
  const workspaceLayout = host.workspaceLayout?.bind(host);
  // The setting needs a host that adds instructions when a session opens (Paseo 0.18 and later; 0.17 would work, but only 0.18 is detectable on both sides).
  // Hosts that old have no onNotificationOpen, which arrived with 0.18, so its absence hides the switch.
  const canSkipSpawnedAgents = typeof (client as { onNotificationOpen?: unknown }).onNotificationOpen === "function";
  const removeQueuePills = registerQueuePills(client);

  client.addTimelineTransformer({
    id: "genui-assistant",
    query: { itemType: "assistant_message" },
    transform({ item, phase }) {
      return splitTimelineMessage(item.text, phase, item.messageId);
    },
  });

  client.addTimelineRenderer({
    kind: GENUI_BLOCK_KIND,
    version: 1,
    schema: genuiBlockDataSchema,
    Component: (props) => <TimelineBlockItem {...props} playAudio={playAudio} workspaceLayout={workspaceLayout} />,
  });

  client.addTimelineRenderer({
    kind: GENUI_TEXT_KIND,
    version: 1,
    schema: genuiTextDataSchema,
    Component: TimelineTextItem,
  });

  client.addSettingsScreen({
    id: "preferences",
    title: "Generative UI",
    icon: "LayoutGrid",
    Component: (props) => <GenUiSettingsScreen {...props} canSkipSpawnedAgents={canSkipSpawnedAgents} />,
  });

  client.addSlashCommand({
    name: "genui",
    description: "Enable Generative UI inline components for this agent",
    argumentHint: "[prompt]",
    context: "agent",
    async onSubmit({ args, paseo, agent, rpc }) {
      const read = await rpc(settingsRpc(genuiSettings.id).read, {});
      const values = read.status === "ready" ? genuiSettings.schema.parse(read.values) : genuiSettings.schema.parse({});
      const instructions = buildFullInstructions(values.webLookups, parseFolders(values.extraFolders), values);
      if (instructions === "") throw new Error(CARDS_OFF_MESSAGE);
      const prompt = args.trim()
        ? `${instructions}\n\n${args.trim()}`
        : `${instructions}\n\nAcknowledge briefly and use \`\`\`ui blocks in your replies from now on.`;
      await paseo.agents.ref(agent.id).send(prompt);
    },
  });

  client.addSlashCommand({
    name: "genui-demo",
    description: "Insert a live interactive Gen-UI block into this chat",
    argumentHint: "[ComponentName]",
    context: "agent",
    async onSubmit({ args, rpc, agent }) {
      await rpc(appendDemoRpc, {
        agentId: agent.id,
        ...(args.trim() ? { component: args.trim() } : {}),
      });
    },
  });

  client.addCommandCenterItem({
    id: "insert-demo",
    title: "Gen-UI: Insert Interactive Demo Block",
    icon: "Sparkles",
    keywords: ["genui", "demo", "ui"],
    context: "agent",
    async onSelect({ rpc, agent }) {
      await rpc(appendDemoRpc, { agentId: agent.id });
    },
  });

  client.addCommandCenterItem({
    id: "open-settings",
    title: "Gen-UI: Open Settings",
    icon: "Settings",
    keywords: ["genui", "settings", "web lookups"],
    context: "global",
    onSelect({ openSettings }) {
      openSettings("preferences");
    },
  });

  return () => {
    removeQueuePills();
  };
}
