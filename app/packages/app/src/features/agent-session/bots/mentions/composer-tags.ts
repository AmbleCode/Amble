/**
 * The one owner of `@Name` tagging and hand-offs in chat composers. Only the composer's own Send
 * and Queue call it, so text written by an agent or a tool can never tag anyone, and neither
 * tagging nor a hand-off grants anything: the message goes out as the person's own, under the
 * permissions they already have.
 */
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/shallow";
import { useTranslation } from "react-i18next";
import { generateMessageId } from "@/types/stream";
import type { ComposerAttachment } from "@/attachments/types";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { dotsRepository } from "../device-store";
import { tx } from "../review-delegate";
import { useBotMentions } from "./context";
import { handoffMessage, handoffRefusal } from "./delegate";
import { clearDelegateTarget, readDelegateTarget } from "./delegate-store";
import { deliverTags, taggedMessage, type TagClient, type TagDelivery } from "./deliver";
import { botOfSource, tagTargets, type TagAgent, type TagSource } from "./targets";
import { extractTags, type TagTarget } from "./tags";

const RECEIPT_LIMIT = 5;

export interface TagReceipt {
  id: string;
  name: string;
  kind: TagTarget["kind"];
  /** How the message got there: a name in the text, or a hand-off target chosen in the composer. */
  via: "tag" | "delegate";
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

function keepReceipts(
  source: TagSource,
  sent: TagDelivery[],
  text: string,
  via: TagReceipt["via"],
): void {
  const key = sourceKey(source);
  const added = sent.map(({ target, busy, messageId }) => ({
    id: messageId,
    name: target.name,
    kind: target.kind,
    via,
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
  /** Attachments chosen in this composer, sent with the handoff under the person's own host authority. */
  attachments: readonly ComposerAttachment[];
  /** Clears exactly the submitted draft, once every tagged chat has it. */
  acceptDraft(): void;
  setError(message: string | null): void;
  setSending(sending: boolean): void;
}

/** A short line for a receipt or a message with no text but with attachments. */
function attachmentSummary(attachments: readonly ComposerAttachment[]): string {
  const nameOf = (attachment: ComposerAttachment): string | null => {
    if (attachment.kind === "image") return attachment.metadata.fileName ?? null;
    if (attachment.kind === "file") return attachment.attachment.fileName;
    if (attachment.kind === "workspace_file") return attachment.path.split(/[\\/]/).pop() ?? null;
    if (attachment.kind === "agent_attachment" && attachment.attachment.type === "uploaded_file")
      return attachment.attachment.fileName;
    return null;
  };
  const names = attachments.map(nameOf).filter((name): name is string => Boolean(name));
  return names.length === 1 ? names[0]! : `${attachments.length} attachments`;
}

/**
 * `intercept` returns true when the message was meant for another Bot: a hand-off target chosen in
 * the composer, or Bots named in the text. The composer's own chat must then not receive it,
 * whether or not delivery worked.
 */
export function useComposerTags(input: TagSource & { enabled: boolean }) {
  const { serverId, agentId, enabled } = input;
  const { t } = useTranslation();
  const router = useBotMentions();
  const inFlight = useRef(false);
  const messageIds = useRef(new Map<string, string>());
  const deliver = useCallback(
    (
      source: TagSource,
      targets: readonly (TagTarget & { serverId: string; agentId: string })[],
      text: string,
      shown: string,
      via: TagReceipt["via"],
      submit: TaggedSubmit,
      attachments: readonly ComposerAttachment[],
      onSent?: () => void,
    ) => {
      if (inFlight.current) return;
      inFlight.current = true;
      submit.setError(null);
      submit.setSending(true);
      void deliverTags({
        targets,
        text,
        attachments,
        sourceServerId: source.serverId,
        getClient: (id) => getHostRuntimeStore().getClient(id) as TagClient | null | undefined,
        messageId: (target) => {
          const key = `${target.serverId}:${target.agentId}\n${text}`;
          const id = messageIds.current.get(key) ?? generateMessageId();
          messageIds.current.set(key, id);
          return id;
        },
      })
        .then(({ sent, failed }) => {
          keepReceipts(source, sent, shown, via);
          if (!failed.length) {
            messageIds.current.clear();
            submit.acceptDraft();
            onSent?.();
            return undefined;
          }
          const reasons = failed
            .map((row) => `Not sent to ${row.target.name}: ${row.reason}.`)
            .join(" ");
          submit.setError(`${reasons} Your message is kept; send it again to retry.`);
          return undefined;
        })
        .finally(() => {
          inFlight.current = false;
          submit.setSending(false);
        });
    },
    [],
  );
  const interceptDelegate = useCallback(
    (
      source: TagSource,
      delegate: NonNullable<ReturnType<typeof readDelegateTarget>>,
      submit: TaggedSubmit,
      attachments: readonly ComposerAttachment[],
    ): boolean => {
      const hasAttachments = attachments.length > 0;
      const refusal = handoffRefusal({
        text: submit.text,
        hasAttachments,
        targetName: delegate.name,
      });
      if (refusal) {
        submit.setError(tx(t, refusal.key, refusal.name ? { name: refusal.name } : undefined));
        return true;
      }
      if (delegate.serverId && delegate.agentId) {
        deliver(
          source,
          [{ ...delegate, serverId: delegate.serverId, agentId: delegate.agentId }],
          handoffMessage(submit.text.trim(), chatTitle(source)),
          submit.text.trim() || attachmentSummary(attachments),
          "delegate",
          submit,
          attachments,
          () => clearDelegateTarget(source),
        );
        return true;
      }
      // In Bots, a Bot without a chat opens its own composer with the message ready.
      if (router && delegate.botId && !hasAttachments) {
        submit.setError(null);
        submit.acceptDraft();
        router.route(delegate.botId, submit.text.trim());
        return true;
      }
      submit.setError(
        hasAttachments
          ? `${delegate.name} has no chat yet. Open ${delegate.name} in Bots, send a first message, then hand off with attachments.`
          : tx(t, "delegateNoChat", { name: delegate.name }),
      );
      return true;
    },
    [deliver, router, t],
  );

  const interceptTags = useCallback(
    (
      source: TagSource,
      submit: TaggedSubmit,
      attachments: readonly ComposerAttachment[],
    ): boolean => {
      if (!submit.text.includes("@")) return false;
      const found = extractTags(submit.text, readTagTargets(source));
      if (found.ambiguous) {
        submit.setError(
          `More than one Bot or worker is named "${found.ambiguous}". Rename one, then send again. Nothing was sent.`,
        );
        return true;
      }
      if (!found.tags.length) return false;
      const names = found.tags.map((tag) => tag.name).join(", ");
      if (!found.body && attachments.length === 0) {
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
        if (router && found.tags.length === 1 && waiting.botId && attachments.length === 0) {
          submit.setError(null);
          submit.acceptDraft();
          router.route(waiting.botId, found.body);
          return true;
        }
        submit.setError(
          `${waiting.name} has no chat yet. Open ${waiting.name} in Bots and send a first message, then tag it. Nothing was sent.`,
        );
        return true;
      }
      deliver(
        source,
        ready,
        taggedMessage(found.body, chatTitle(source)),
        found.body || attachmentSummary(attachments),
        "tag",
        submit,
        attachments,
      );
      return true;
    },
    [deliver, router],
  );

  const intercept = useCallback(
    (submit: TaggedSubmit): boolean => {
      if (!enabled) return false;
      const source = { serverId, agentId };
      // A chosen hand-off target sends this exactly once, to that Bot, as the person's message.
      const delegate = readDelegateTarget(source);
      if (delegate) return interceptDelegate(source, delegate, submit, submit.attachments);
      return interceptTags(source, submit, submit.attachments);
    },
    [enabled, serverId, agentId, interceptDelegate, interceptTags],
  );
  return { intercept };
}
