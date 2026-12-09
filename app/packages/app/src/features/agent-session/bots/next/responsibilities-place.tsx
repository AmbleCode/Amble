// Responsibilities and tracked pages, in the new Bots layout: setting up a responsibility, its
// source rules, and a page the Bot watches. They are Amble's own panels (the ones the current
// layout mounts), over the same host requests and confirmations: a responsibility keeps its durable
// request journal and a tracked page its own controls, so nothing here writes for them. Both belong
// to a conversation, so the Bot's newest conversation on a computer is the one they open on.
import { useCallback, useEffect, useRef } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { router } from "expo-router";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import type { DotChat, DotsData } from "../model";
import { BotsResponsibilityManagement } from "../responsibility-composition";
import { TrackingSection } from "../tracking";
import { newestLinkedChat } from "./tool-review";

export interface ResponsibilitiesPlaceProps {
  data: DotsData;
  botId: string | null;
  /** Shows a conversation in its Bot's place. */
  openChat(chat: DotChat): void;
  /** Leaves the place before another opens. */
  close(): void;
}

export function ResponsibilitiesPlace({
  data,
  botId,
  openChat,
  close,
}: ResponsibilitiesPlaceProps) {
  const { t } = useBotsStrings();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const chat = botId ? newestLinkedChat(data, botId) : null;
  const current = useCallback(() => alive.current, []);
  const openConversation = useCallback(
    async (selected: DotChat, isCurrent: () => boolean) => {
      if (!isCurrent() || !alive.current) return;
      close();
      openChat(selected);
    },
    [close, openChat],
  );
  const openConnections = useCallback(
    (selected: DotChat) => {
      if (!selected.serverId) return;
      close();
      // The computer's Connections page owns the one app list.
      router.push(buildSettingsHostSectionRoute(selected.serverId, "integrations"));
    },
    [close],
  );
  if (!chat?.serverId || !chat.agentId) {
    return (
      <View style={styles.empty} testID="bots-next-responsibilities-empty">
        <Text style={styles.muted}>
          {t(
            "Responsibilities and tracked pages belong to a conversation. Start a chat with this Bot on a computer first.",
          )}
        </Text>
      </View>
    );
  }
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <View style={styles.column} testID="bots-next-responsibilities">
        <BotsResponsibilityManagement
          chat={chat}
          visible
          current={current}
          onClose={close}
          openConversation={openConversation}
          openConnections={openConnections}
          openSchedules={close}
        />
        <Text accessibilityRole="header" style={styles.title}>
          {t("Tracked pages")}
        </Text>
        <TrackingSection serverId={chat.serverId} botId={chat.agentId} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  fill: { flex: 1, minHeight: 0 },
  content: { padding: theme.spacing[3] },
  column: { width: "100%", gap: theme.spacing[4] },
  empty: { padding: theme.spacing[4] },
  muted: { color: botsColor(theme, "muted-foreground"), fontSize: theme.fontSize.sm },
  title: {
    color: botsColor(theme, "foreground"),
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
}));
