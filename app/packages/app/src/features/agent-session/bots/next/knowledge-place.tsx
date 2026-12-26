// Memories and research for one Bot, in the new Bots layout: what it remembers and what it has
// researched, what it learned from its chats and the proposals waiting on the person, teaching,
// skill publication and clean-up. It is Amble's own panel (the one Bots has always mounted),
// fed by the same host requests, so a memory, a research source or a learned skill is reviewed and
// kept exactly as it is everywhere else in Amble.
import { useEffect, useMemo, useRef } from "react";
import { stageIntoUnsentMessage } from "../connections/host-ports";
import { dotsRepository } from "../device-store";
import { requestBotsPages } from "../host-pages";
import { BotsKnowledgeModal } from "../knowledge";
import { useKnowledgeHost } from "../knowledge/host-ports";
import { createBotsSpaceAccess } from "../knowledge/space-access";
import { useBotsKnowledgeReviews } from "../knowledge-reviews";
import type { Dot, DotChat, DotsData } from "../model";
import { framePageActions } from "./bot-removal";

export type KnowledgeTab = "research" | "memories" | "learning";

export interface KnowledgePlaceProps {
  data: DotsData;
  bot: Dot;
  /** The chat the panel opens on; absent, the Bot's newest linked chat. */
  chat?: DotChat;
  tab: KnowledgeTab;
  /** Back to where the place was opened from. */
  close(): void;
  notify(message: string): void;
  /** Shows the Bot's empty start composer in its chat place. Sends nothing. */
  startChat(botId: string): void;
}

/** The Bot's newest chat a computer has linked: the one the panel opens on. */
function newestLinkedChat(data: DotsData, botId: string): DotChat | null {
  return (
    data.chats
      .toReversed()
      .find((chat) => chat.dotId === botId && chat.serverId && chat.workspaceId && chat.agentId) ??
    null
  );
}

async function saveBots(): Promise<void> {
  await dotsRepository.flush();
  if (dotsRepository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
}

export function KnowledgePlace({
  data,
  bot,
  chat,
  tab,
  close,
  notify,
  startChat,
}: KnowledgePlaceProps) {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const addContext = useMemo(() => stageIntoUnsentMessage(() => alive.current), []);
  const reviewOptions = useMemo(
    () => ({
      addContext: async (target: Parameters<typeof addContext>[0], text: string) => {
        await addContext(target, text);
      },
    }),
    [addContext],
  );
  const knowledgeReviews = useBotsKnowledgeReviews(reviewOptions);
  const isCurrent = useMemo(() => () => alive.current, []);
  const knowledge = useKnowledgeHost({
    data,
    close,
    current: isCurrent,
    isOpen: isCurrent,
    addContext,
    saveBots,
    say: notify,
    knowledgeReviews,
    startNewConversation: startChat,
  });
  const ports = useMemo(
    () => ({
      ...knowledge.ports,
      spaceAccess: createBotsSpaceAccess({
        getData: () => dotsRepository.getSnapshot().data,
        request: requestBotsPages,
        actions: framePageActions(notify),
      }),
    }),
    [knowledge.ports, notify],
  );
  return (
    <>
      <BotsKnowledgeModal
        data={data}
        dot={bot}
        chat={chat ?? newestLinkedChat(data, bot.id)}
        ports={ports}
        onClose={close}
        initialTab={tab}
      />
      {knowledge.learningSheet}
      {knowledgeReviews.sheets}
    </>
  );
}
