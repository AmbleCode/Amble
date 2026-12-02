import type { DotChat } from "./model";

/** Confirm, archive on the host, then hide this chat and close it when it is the open one. */
export interface BotsChatArchivePorts {
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: boolean;
  }): Promise<boolean>;
  client(serverId: string): { archiveAgent?(agentId: string): Promise<unknown> } | null;
  online(serverId: string): boolean;
  markArchived(draftId: string): boolean;
  close?(dotId: string, draftId: string): void;
  say(message: string): void;
}

export async function archiveBotsChat(
  chat: DotChat,
  ports: BotsChatArchivePorts,
): Promise<boolean> {
  const title = chat.title.trim() || "Untitled chat";
  if (!chat.agentId || !chat.serverId) {
    ports.say("This chat has no computer conversation to archive yet.");
    return false;
  }
  if (!ports.online(chat.serverId)) {
    ports.say("That computer is offline, so this chat was not archived.");
    return false;
  }
  const client = ports.client(chat.serverId);
  if (typeof client?.archiveAgent !== "function") {
    ports.say("Could not confirm archive support on this computer. Reconnect or update and retry.");
    return false;
  }
  const confirmed = await ports.confirm({
    title: "Archive this chat?",
    message: `This stops running work in “${title}” and hides it from Bots. The Amble conversation stays in History.`,
    confirmLabel: "Archive",
    destructive: false,
  });
  if (!confirmed) return false;
  try {
    await client.archiveAgent(chat.agentId);
  } catch {
    ports.say("Could not archive this chat. Nothing changed; reconnect and retry.");
    return false;
  }
  if (!ports.markArchived(chat.draftId)) {
    ports.say("Chat archived on the computer, but Bots could not save the local change.");
    return true;
  }
  ports.close?.(chat.dotId, chat.draftId);
  ports.say("Chat archived. The Amble conversation remains in History.");
  return true;
}
