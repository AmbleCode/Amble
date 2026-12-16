// Each tool of a Bot's connections, in the new Bots layout: Enabled, Ask first, the prepared actions
// waiting for an answer, receipts and the Slack tools review. It is Amble's own connections panel
// (the one Bots has always mounted), fed by the same host requests and the same Connections
// settings, so a tool is switched and answered for exactly as it is everywhere else in Amble.
import { router } from "expo-router";
import { useEffect, useMemo, useRef } from "react";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { BotsConnectionsPanel } from "../connections";
import { buildConnectionsPanelPorts, stageIntoUnsentMessage } from "../connections/host-ports";
import type { Dot, DotChat, DotsData } from "../model";

export interface ToolReviewProps {
  data: DotsData;
  bot: Dot;
  /** The computer whose Settings page this is. Nothing on another computer is shown or changed. */
  serverId: string;
  close(): void;
  notify(message: string): void;
}

/** The Bot's newest chat that a computer has linked: the one the panel opens on. */
export function newestLinkedChat(data: DotsData, botId: string): DotChat | null {
  return (
    data.chats
      .toReversed()
      .find((chat) => chat.dotId === botId && chat.serverId && chat.workspaceId && chat.agentId) ??
    null
  );
}

export function ToolReview({ data, bot, serverId, close, notify }: ToolReviewProps) {
  // The panel picks its target from these chats and its Slack association from the Bot's binding.
  const scoped = useMemo(
    () => ({
      data: { ...data, chats: data.chats.filter((chat) => chat.serverId === serverId) },
      bot:
        bot.computerBinding?.serverId === serverId ? bot : { ...bot, computerBinding: undefined },
    }),
    [data, bot, serverId],
  );
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const ports = useMemo(
    () =>
      buildConnectionsPanelPorts({
        manageTools: (hostId) => {
          close();
          // The computer's Connections page owns the one app list.
          router.push(buildSettingsHostSectionRoute(hostId, "integrations"));
        },
        addContext: stageIntoUnsentMessage(() => alive.current),
        say: notify,
      }),
    [close, notify],
  );
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <View testID="bots-next-tool-review">
        <BotsConnectionsPanel
          data={scoped.data}
          dot={scoped.bot}
          chat={newestLinkedChat(scoped.data, bot.id)}
          ports={ports}
          onClose={close}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  fill: { flex: 1, minHeight: 0 },
  content: { padding: theme.spacing[3] },
}));
