// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useLocalSearchParams } from "expo-router";
import { HostedChatScreen } from "@/features/providers/hosted/chat";
import { useHostRouteServerId } from "@/navigation/host-route-context";

export default function HostedChatRoute() {
  const serverId = useHostRouteServerId();
  const { botId, chatId } = useLocalSearchParams<{ botId?: string; chatId?: string }>();
  if (!serverId || typeof botId !== "string" || typeof chatId !== "string") return null;
  return (
    <HostedChatScreen
      key={[serverId, botId, chatId].join(":")}
      serverId={serverId}
      botId={botId}
      chatId={chatId === "earlier" ? null : chatId}
    />
  );
}
