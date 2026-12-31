// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Redirect, useLocalSearchParams } from "expo-router";
import { HostedChatScreen } from "@/features/providers/hosted/chat";
import { useHostRouteServerId } from "@/navigation/host-route-context";

export default function HostedChatRoute() {
  const serverId = useHostRouteServerId();
  const { botId, chatId } = useLocalSearchParams<{ botId?: string; chatId?: string }>();
  // A link without its Bot and chat has nothing to draw, so it opens the start page.
  if (!serverId || typeof botId !== "string" || typeof chatId !== "string")
    return <Redirect href="/" />;
  return (
    <HostedChatScreen
      key={[serverId, botId, chatId].join(":")}
      serverId={serverId}
      botId={botId}
      chatId={chatId === "earlier" ? null : chatId}
    />
  );
}
