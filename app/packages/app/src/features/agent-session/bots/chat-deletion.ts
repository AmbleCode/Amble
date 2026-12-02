import type { DotChat } from "./model";

/** Stop running work, then remove one saved Chords chat link. Amble history stays untouched. */
export interface BotsChatDeletePorts {
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: boolean;
  }): Promise<boolean>;
  client(serverId: string): { cancelAgent?(agentId: string): Promise<void> } | null;
  online(serverId: string): boolean;
  remove(draftId: string): boolean;
  close?(dotId: string, draftId: string): void;
  say(message: string): void;
}

export async function deleteBotsChat(chat: DotChat, ports: BotsChatDeletePorts): Promise<boolean> {
  const title = chat.title.trim() || "Untitled chat";
  const confirmed = await ports.confirm({
    title: "Stop and delete this chat?",
    message: `This stops running work in “${title}” and removes its Bots link. The Amble conversation stays in History.`,
    confirmLabel: "Stop and delete",
    destructive: true,
  });
  if (!confirmed) return false;
  if (chat.agentId && chat.serverId) {
    if (!ports.online(chat.serverId)) {
      ports.say(
        "That computer is offline, so this chat's work could not be stopped. The link was kept.",
      );
      return false;
    }
    const client = ports.client(chat.serverId);
    if (typeof client?.cancelAgent !== "function") {
      ports.say(
        "Could not confirm stop support on this computer. The link was kept; reconnect or update and retry.",
      );
      return false;
    }
    try {
      await client.cancelAgent(chat.agentId);
    } catch {
      ports.say("Could not stop this chat's work. The link was kept; reconnect and retry.");
      return false;
    }
  }
  if (!ports.remove(chat.draftId)) return false;
  ports.close?.(chat.dotId, chat.draftId);
  ports.say("Chat deleted from Bots. The Amble conversation remains in History.");
  return true;
}
