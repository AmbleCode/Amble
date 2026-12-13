// A notification's link to a Bot's conversation, in the new layout.
import { useEffect, useRef } from "react";
import { useBotsStrings } from "../kit/strings";
import type { SpecialistSettingsGroup } from "../dot-home";
import type { DotChat, DotsData } from "../model";

/** The chat a link names (`&conversation=`), and `computer` when the Bot's computer comes too. */
export interface LinkedChat {
  draftId: string;
  panel?: string;
}

/**
 * A notification's link names a Bot's conversation (and its computer): the chat opens in the Bot's
 * place once, with the computer beside it when asked. A chat this device does not hold says so.
 * `panel=learning` or `panel=memory`/`skills` (a proposal's Review card) opens the Bot's Memory and
 * skills place after the chat, where the person's decision already lives.
 */
export function useLinkedChat(input: {
  botId: string | null;
  link: LinkedChat | null | undefined;
  dataRef: { current: DotsData };
  openChat(chat: DotChat): void;
  showBotPanel(botId: string, group?: SpecialistSettingsGroup): void;
  /** The Bot's own places, as the frame opens them (memory, skills). */
  openPlace?(place: "memory" | "skills", botId: string): void;
  say(message: string): void;
}) {
  const { botId, link, dataRef, openChat, showBotPanel, openPlace, say } = input;
  const { t } = useBotsStrings();
  const draftId = link?.draftId;
  const panel = link?.panel;
  const opened = useRef("");
  useEffect(() => {
    if (!botId || !draftId) return;
    const key = JSON.stringify([botId, draftId, panel]);
    if (opened.current === key) return;
    opened.current = key;
    const chat = dataRef.current.chats.find(
      (row) => row.dotId === botId && row.draftId === draftId,
    );
    if (!chat?.serverId || !chat.agentId || !chat.workspaceId) {
      say(t("This conversation is not on this device."));
      return;
    }
    openChat(chat);
    if (panel === "computer") showBotPanel(botId, "computer");
    // A proposed skill is decided under Skills; a proposed memory under Memory.
    if (panel === "skills") openPlace?.("skills", botId);
    else if (panel === "learning" || panel === "memory") openPlace?.("memory", botId);
  }, [botId, draftId, panel, dataRef, openChat, showBotPanel, openPlace, say, t]);
}
