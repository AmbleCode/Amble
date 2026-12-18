import { useMemo } from "react";
import { useBotsStrings } from "../kit/strings";
import { PendingInputAnswerInPlace } from "@/features/navigation/pending-input";
import type { DotChat } from "../model";
import type { HubItem } from "./hub-model";
import { waitingChats } from "./waiting-model";

/**
 * Answer a waiting Bot from its Needs you row. Draws nothing for a conversation with nothing
 * pending. The row already names the Bot and its latest conversation, so only another conversation
 * gets a heading.
 */
export function WaitingAnswers({ item, chats }: { item: HubItem; chats: readonly DotChat[] }) {
  const { t } = useBotsStrings();
  const waiting = useMemo(() => waitingChats(item, chats), [item, chats]);
  return (
    <>
      {waiting.map((entry) => (
        <PendingInputAnswerInPlace
          key={`${entry.serverId}:${entry.agentId}`}
          serverId={entry.serverId}
          agentId={entry.agentId}
          heading={entry.chatTitle === null ? undefined : entry.chatTitle || t("Untitled chat")}
        />
      ))}
    </>
  );
}
