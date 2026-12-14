/**
 * The one owner of `@Name` tagging in chat composers. Only the composer's own Send and Queue call
 * it, so text written by an agent or a tool can never tag anyone, and tagging grants nothing: the
 * message goes out as the person's own, under the permissions they already have.
 */
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/shallow";
import { generateMessageId } from "@/types/stream";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { dotsRepository } from "../device-store";
import { useBotMentions } from "./context";
import { deliverTags, taggedMessage, type TagDelivery } from "./deliver";
import { botOfSource, tagTargets, type TagAgent, type TagSource } from "./targets";
import { extractTags, type TagTarget } from "./tags";

const RECEIPT_LIMIT = 5;

export interface TagReceipt {
  id: string;
  name: string;
  kind: TagTarget["kind"];
  serverId: string;
  agentId: string;
  text: string;
  busy: boolean;
}

/** What was sent from each open chat. Kept for this app session only. */
const useTagReceiptStore = create<{ receipts: Record<string, TagReceipt[]> }>(() => ({
  receipts: {},
}));

const sourceKey = (source: TagSource) => `${source.serverId}:${source.agentId}`;

export function useTagReceipts(source: TagSource): readonly TagReceipt[] | undefined {
  const key = sourceKey(source);
  return useTagReceiptStore((state) => state.receipts[key]);
}

export function dismissTagReceipt(source: TagSource, id: string): void {
  const key = sourceKey(source);
  useTagReceiptStore.setState(({ receipts }) => ({
    receipts: { ...receipts, [key]: (receipts[key] ?? []).filter((row) => row.id !== id) },
  }));
}

function keepReceipts(source: TagSource, sent: TagDelivery[], text: string): void {
  const key = sourceKey(source);
  const added = sent.map(({ target, busy, messageId }) => ({
    id: messageId,
    name: target.name,
    kind: target.kind,
    serverId: target.serverId,
    agentId: target.agentId,
    text,
    busy,
  }));
  useTagReceiptStore.setState(({ receipts }) => ({
    receipts: {
      ...receipts,
      [key]: [
        ...(receipts[key] ?? []).filter((row) => !added.some(({ id }) => id === row.id)),
        ...added,
      ].slice(-Math.max(RECEIPT_LIMIT, added.length)),
    },
  }));
}

function sessionAgents(serverId: string) {
  return useSessionStore.getState().sessions[serverId]?.agents;
}

function botsData() {
  const snapshot = dotsRepository.getSnapshot();
  return snapshot.ready ? snapshot.data : null;
}

export function readTagTargets(source: TagSource): TagTarget[] {
  return tagTargets(botsData(), sessionAgents(source.serverId)?.values() ?? [], source);
}

const getDots = () => botsData()?.dots;
const getChats = () => botsData()?.chats;

/** The same list as `readTagTargets`, kept current for the suggestion menu. */
export function useTagTargets(source: TagSource, enabled: boolean): TagTarget[] {
  const { serverId, agentId } = source;
  const dots = useSyncExternalStore(dotsRepository.subscribe, getDots, getDots);
  const chats = useSyncExternalStore(dotsRepository.subscribe, getChats, getChats);
  const workers = useSessionStore(
    useShallow((state) => {
      const rows: string[] = [];
      if (!enabled) return rows;
      for (const agent of state.sessions[serverId]?.agents?.values() ?? []) {
        if (agent.parentAgentId === agentId && !agent.archivedAt)
          rows.push(`${agent.id}\n${agent.title ?? ""}`);
      }
      return rows;
    }),
  );
  return useMemo(() => {
    if (!enabled) return [];
    const agents: TagAgent[] = workers.map((row) => {
      const [id, ...title] = row.split("\n");
      return { id: id!, title: title.join(" "), parentAgentId: agentId };
    });
    const data = botsData();
    return tagTargets(data && dots && chats ? data : null, agents, { serverId, agentId });
  }, [enabled, workers, dots, chats, serverId, agentId]);
}

/** What to call the chat a message was tagged from. */
function chatTitle(source: TagSource): string | null {
  const data = botsData();
  const bot = data ? botOfSource(data, source) : undefined;
  const title = sessionAgents(source.serverId)?.get(source.agentId)?.title?.trim();
  return title || bot?.name.trim() || null;
}

export interface TaggedSubmit {
  text: string;
  hasAttachments: boolean;
  /** Takes the message out of the composer as it is sent. */
  takeDraft(): void;
  /** Puts the message back when it could not be delivered. */
  restoreDraft(): void;
  setError(message: string | null): void;
  setSending(sending: boolean): void;
}

/**
 * `intercept` returns true when the message was meant for tagged Bots or workers: the composer's
 * own chat must then not receive it, whether or not delivery worked.
 */
export function useComposerTags(input: TagSource & { enabled: boolean }) {
  const { serverId, agentId, enabled } = input;
  const router = useBotMentions();
  const inFlight = useRef(false);
  const messageIds = useRef(new Map<string, string>());
  const intercept = useCallback(
    (submit: TaggedSubmit): boolean => {
      if (!enabled || !submit.text.includes("@")) return false;
      const source = { serverId, agentId };
      const found = extractTags(submit.text, readTagTargets(source));
      if (found.ambiguous) {
        submit.setError(
          `More than one Bot or worker is named "${found.ambiguous}". Rename one, then send again. Nothing was sent.`,
        );
        return true;
      }
      if (!found.tags.length) return false;
      const names = found.tags.map((tag) => tag.name).join(", ");
      if (submit.hasAttachments) {
        submit.setError(
          `Tagged messages are text only. Remove the attachments to send to ${names}. Nothing was sent.`,
        );
        return true;
      }
      if (!found.body) {
        submit.setError(`Add a message for ${names}. Nothing was sent.`);
        return true;
      }
      const ready = found.tags.flatMap((tag) =>
        tag.serverId && tag.agentId
          ? [{ ...tag, serverId: tag.serverId, agentId: tag.agentId }]
          : [],
      );
      if (ready.length !== found.tags.length) {
        const waiting = found.tags.find((tag) => !tag.agentId)!;
        // In Bots, one Bot without a chat opens its own composer with the message ready.
        if (router && found.tags.length === 1 && waiting.botId) {
          submit.setError(null);
          submit.takeDraft();
          router.route(waiting.botId, found.body);
          return true;
        }
        submit.setError(
          `${waiting.name} has no chat yet. Open ${waiting.name} in Bots and send a first message, then tag it. Nothing was sent.`,
        );
        return true;
      }
      if (inFlight.current) return true;
      inFlight.current = true;
      submit.setError(null);
      submit.setSending(true);
      submit.takeDraft();
      const text = taggedMessage(found.body, chatTitle(source));
      void deliverTags({
        targets: ready,
        text,
        getClient: (id) => getHostRuntimeStore().getClient(id),
        messageId: (target) => {
          const key = `${target.serverId}:${target.agentId}\n${text}`;
          const id = messageIds.current.get(key) ?? generateMessageId();
          messageIds.current.set(key, id);
          return id;
        },
      })
        .then(({ sent, failed }) => {
          keepReceipts(source, sent, found.body);
          if (!failed.length) {
            messageIds.current.clear();
            return undefined;
          }
          const reasons = failed
            .map((row) => `Not sent to ${row.target.name}: ${row.reason}.`)
            .join(" ");
          submit.restoreDraft();
          submit.setError(`${reasons} Your message is kept; send it again to retry.`);
          return undefined;
        })
        .finally(() => {
          inFlight.current = false;
          submit.setSending(false);
        });
      return true;
    },
    [enabled, serverId, agentId, router],
  );
  return { intercept };
}
