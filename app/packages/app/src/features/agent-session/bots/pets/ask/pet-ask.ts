// Ask a question from the pet: a single click on the desktop pet opens Quick Ask aimed at that
// Bot, sends the question into its existing conversation, and shows the next reply in the pet's
// bubble. The click-to-ask and answer-by-pet behaviour follows Hermes Conduit's PetWindow
// (MIT, Copyright (c) 2026 Hermes Conduit; see legal/third-party-notices.txt).
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { getAssistantReply, type StreamItem } from "@/types/stream";
import { dotsRepository } from "../../device-store";
import type { DotsData } from "../../model";

export const PET_ASK_TEXT_MAX = 32_000;
export const PET_ASK_LINE_MAX = 180;
const ANSWER_MS = 30_000;
const FAILURE_MS = 12_000;

export interface PetAskEntry {
  status: "waiting" | "answered" | "failed";
  /** The reply shown in the pet's bubble while answered. */
  text?: string;
  serverId?: string;
  agentId?: string;
  baselineId: string | null;
  baselineText: string;
  at: number;
}

interface PetAskStore {
  byBot: Readonly<Record<string, PetAskEntry>>;
  set(botId: string, entry: PetAskEntry): void;
  dismiss(botId: string, at?: number): void;
}

export const usePetAskStore = create<PetAskStore>()((set) => ({
  byBot: {},
  set: (botId, entry) => set((current) => ({ byBot: { ...current.byBot, [botId]: entry } })),
  dismiss: (botId, at) =>
    set((current) => {
      const entry = current.byBot[botId];
      if (!entry || (at !== undefined && entry.at !== at)) return current;
      const { [botId]: _removed, ...rest } = current.byBot;
      return { byBot: rest };
    }),
}));

function later(ms: number, run: () => void): void {
  const timer = setTimeout(run, ms);
  (timer as unknown as { unref?: () => void }).unref?.();
}

export interface PetAskChat {
  serverId: string;
  agentId: string;
  draftId: string;
}

/** The Bot's newest non-archived conversation that is attached to an agent. */
export function resolvePetAskChat(data: Pick<DotsData, "chats">, botId: string): PetAskChat | null {
  const chat = data.chats
    .toReversed()
    .find((entry) => entry.dotId === botId && entry.serverId && entry.agentId && !entry.archivedAt);
  if (!chat?.serverId || !chat.agentId) return null;
  return { serverId: chat.serverId, agentId: chat.agentId, draftId: chat.draftId };
}

/** The newest assistant reply in an agent's stream, if it has one. */
export function latestAssistantReply(
  tail: readonly StreamItem[] | undefined,
  head: readonly StreamItem[] | undefined,
): { id: string; text: string } | null {
  const items = [...(tail ?? []), ...(head ?? [])];
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const reply = getAssistantReply(items[index]);
    if (reply && reply.text.trim()) return { id: reply.id, text: reply.text.trim() };
  }
  return null;
}

/** A short one-line answer that fits the pet's bubble. */
export function petAskSnippet(text: string, max = PET_ASK_LINE_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export interface PetAskClient {
  connected: boolean;
  send(
    agentId: string,
    text: string,
    options: { messageId: string; activeTurnBehavior: "queue" },
  ): Promise<unknown>;
}

export interface PetAskDeps {
  data?: Pick<DotsData, "chats">;
  client?: PetAskClient | null;
  latestReply?: (serverId: string, agentId: string) => { id: string; text: string } | null;
  now?: () => number;
  messageId?: () => string;
}

function realLatestReply(serverId: string, agentId: string) {
  const session = useSessionStore.getState().sessions[serverId];
  if (!session) return null;
  return latestAssistantReply(
    session.agentStreamTail.get(agentId),
    session.agentStreamHead.get(agentId),
  );
}

function realClient(serverId: string): PetAskClient | null {
  const snapshot = getHostRuntimeStore().getSnapshot(serverId);
  const client = snapshot?.client;
  if (!client || !isHostRuntimeConnected(snapshot)) return null;
  return {
    connected: true,
    send: (agentId, text, options) => client.sendAgentMessage(agentId, text, options),
  };
}

export async function sendPetQuestion(
  input: { botId: string; text: string },
  deps: PetAskDeps = {},
): Promise<boolean> {
  const now = deps.now ?? Date.now;
  const botId = input.botId;
  const text = input.text.trim();
  if (!botId || !text || text.length > PET_ASK_TEXT_MAX) return false;
  const at = now();
  const fail = () => {
    usePetAskStore.getState().set(botId, {
      status: "failed",
      baselineId: null,
      baselineText: "",
      at,
    });
    later(FAILURE_MS, () => usePetAskStore.getState().dismiss(botId, at));
    return false;
  };
  const data = deps.data ?? dotsRepository.getSnapshot().data;
  const chat = resolvePetAskChat(data, botId);
  if (!chat) return fail();
  const client = deps.client === undefined ? realClient(chat.serverId) : deps.client;
  if (!client?.connected) return fail();
  const latest = (deps.latestReply ?? realLatestReply)(chat.serverId, chat.agentId);
  usePetAskStore.getState().set(botId, {
    status: "waiting",
    serverId: chat.serverId,
    agentId: chat.agentId,
    baselineId: latest?.id ?? null,
    baselineText: latest?.text ?? "",
    at,
  });
  try {
    await client.send(chat.agentId, text, {
      messageId: deps.messageId?.() ?? crypto.randomUUID(),
      activeTurnBehavior: "queue",
    });
    return true;
  } catch {
    return fail();
  }
}

export function markPetAskAnswered(botId: string, text: string): void {
  const current = usePetAskStore.getState();
  const entry = current.byBot[botId];
  if (!entry || entry.status !== "waiting") return;
  const snippet = petAskSnippet(text);
  if (!snippet) return;
  usePetAskStore.getState().set(botId, { ...entry, status: "answered", text: snippet });
  later(ANSWER_MS, () => usePetAskStore.getState().dismiss(botId, entry.at));
}

/**
 * The line the pet's bubble should show for this Bot's ask: the reply once it lands, a short
 * failure line when it could not be sent, and null while waiting or when there is no ask.
 */
export function usePetAskLine(botId: string): string | null {
  const { t } = useTranslation();
  const entry = usePetAskStore((state) => state.byBot[botId]);
  const latestKey = useSessionStore((state) => {
    if (!entry || entry.status !== "waiting" || !entry.serverId || !entry.agentId) return "";
    const session = state.sessions[entry.serverId];
    if (!session) return "";
    const reply = latestAssistantReply(
      session.agentStreamTail.get(entry.agentId),
      session.agentStreamHead.get(entry.agentId),
    );
    return reply ? `${reply.id}\u0000${reply.text}` : "";
  });
  useEffect(() => {
    if (!entry || entry.status !== "waiting" || !latestKey) return;
    const separator = latestKey.indexOf("\u0000");
    if (separator < 0) return;
    const id = latestKey.slice(0, separator);
    const text = latestKey.slice(separator + 1);
    if (id === entry.baselineId && text === entry.baselineText) return;
    markPetAskAnswered(botId, text);
  }, [botId, entry, latestKey]);
  if (!entry) return null;
  if (entry.status === "answered") return entry.text ?? null;
  if (entry.status === "failed") return t("desktopBackground.quickAsk.failed");
  return null;
}
