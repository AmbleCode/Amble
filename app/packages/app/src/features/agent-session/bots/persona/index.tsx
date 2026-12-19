import { useEffect, useMemo, useSyncExternalStore } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DotsData, Dot } from "../model";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import { dotsRepository } from "../device-store";
import { useDotsAccess } from "../access";
import { MascotChoiceProvider } from "../mascot-choice";
import { HostBotLookProvider } from "../pets/look-store";
import { BotsStyleScope } from "../style-scope";
import { BotsPersonaStatus } from "../runtime/index";

export function BotsDotPersona({
  data,
  dot,
  active = true,
  compact = false,
  showStatus = true,
  mascotSize,
}: {
  data: DotsData;
  dot: Dot;
  active?: boolean;
  compact?: boolean;
  showStatus?: boolean;
  mascotSize?: number;
}) {
  const targets = useMemo(() => {
    const hosts = new Map<string, Set<string>>();
    for (const chat of data.chats) {
      if (chat.dotId !== dot.id || !chat.serverId || !chat.workspaceId || !chat.agentId) continue;
      const ids = hosts.get(chat.serverId) ?? new Set<string>();
      ids.add(chat.agentId);
      hosts.set(chat.serverId, ids);
    }
    return [...hosts].map(([hostId, agentIds]) => ({ hostId, agentIds: [...agentIds] }));
  }, [data.chats, dot.id]);
  const host = resolveDotComputerServerId(dot, data.chats) ?? dot.profileBinding?.serverId ?? null;
  return (
    <BotsStyleScope serverId={host}>
      <HostBotLookProvider host={host} active={active}>
        <MascotChoiceProvider dots={data.dots}>
          <BotsPersonaStatus
            dotId={dot.id}
            name={dot.name}
            targets={targets}
            active={active}
            compact={compact}
            showName={false}
            showStatus={showStatus}
            mascotSize={mascotSize}
          />
        </MascotChoiceProvider>
      </HostBotLookProvider>
    </BotsStyleScope>
  );
}
export function BotsConversationPersona(props: {
  serverId: string;
  workspaceId?: string | null;
  agentId: string;
  active: boolean;
  readOnly: boolean;
}) {
  const access = useDotsAccess();
  const compactForm = useIsCompactFormFactor();
  // Compact layouts show the mascot beside the title in the Bots header instead, so the chat
  // keeps its vertical space.
  if (compactForm) return null;
  return access === "allowed" && !props.readOnly ? <AllowedConversationPersona {...props} /> : null;
}
function AllowedConversationPersona({
  serverId,
  workspaceId,
  agentId,
  active,
}: {
  serverId: string;
  workspaceId?: string | null;
  agentId: string;
  active: boolean;
}) {
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  useEffect(() => {
    void dotsRepository.load();
  }, []);
  const chat = snapshot.data.chats.find(
    (row) =>
      row.serverId === serverId && row.workspaceId === workspaceId && row.agentId === agentId,
  );
  const dot = snapshot.data.dots.find((row) => row.id === chat?.dotId);
  const targets = useMemo(() => [{ hostId: serverId, agentIds: [agentId] }], [serverId, agentId]);
  return snapshot.ready && dot ? (
    <BotsStyleScope serverId={serverId}>
      <HostBotLookProvider host={serverId} active={active}>
        <MascotChoiceProvider dots={snapshot.data.dots}>
          <View style={styles.conversation} testID="bot-conversation-persona">
            <BotsPersonaStatus
              dotId={dot.id}
              name={dot.name}
              targets={targets}
              active={active}
              compact
            />
          </View>
        </MascotChoiceProvider>
      </HostBotLookProvider>
    </BotsStyleScope>
  ) : null;
}

const styles = StyleSheet.create((theme) => ({
  conversation: {
    alignItems: "center",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    flexShrink: 0,
  },
}));
