// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PaseoAgentQueueItem } from "@getpaseo/client";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { TFunction } from "i18next";
import type { AgentQueueSnapshot } from "@/agent-queue";
import { deviceLabel } from "@/features/queueing/host-queue/device-line";

export interface QueueRowView {
  id: string;
  icon: "agent" | "change_request" | "device" | null;
  /** Who or what queued the message. Null for the user's own messages from this device. */
  label: string | null;
  preview: string;
  attachmentLabel: string | null;
  /** Names the provider the chat moves to when this message is sent. */
  switchLabel: string | null;
  /** When the host will try the message again, or why it waits for the person. */
  retryLabel: string | null;
  /** Set while an agent's message or notice waits to join the running turn. It is not queued. */
  steeringLabel?: string;
  canEdit: boolean;
  disabled: boolean;
  /** Its place in the send order can change. */
  movable: boolean;
}

export interface QueueView {
  /** In send order: the first row goes next. */
  rows: QueueRowView[];
  notice: string | null;
  /** The message "Run now" sends, while the agent limit is what holds the queue. */
  runNowId: string | null;
}

interface PresentQueueContext {
  t: TFunction;
  /** The current title of an agent this app knows about. */
  agentTitle: (agentId: string, serverId?: string) => string | null;
  providerLabel: (provider: string) => string;
  /** Accepted message ids already committed to the live timeline (only hides `dispatching` rows). */
  deliveredIds?: ReadonlySet<string>;
}

/**
 * The queued messages still waiting to be seen as queued. A message the host is handing over that
 * is already in the live transcript has left the queue as far as the person can tell, though the
 * host keeps listing it until its next snapshot.
 */
export function visibleQueueItems<T extends { id: string; state: string }>(
  items: readonly T[],
  deliveredIds: ReadonlySet<string> | undefined,
): T[] {
  if (!deliveredIds?.size) return [...items];
  return items.filter((item) => !(item.state === "dispatching" && deliveredIds.has(item.id)));
}

export function presentQueue(queue: AgentQueueSnapshot, context: PresentQueueContext): QueueView {
  const visibleItems = visibleQueueItems(queue.items, context.deliveredIds);
  const anyDelivered = visibleItems.length !== queue.items.length;
  const next = visibleItems.find((item) => item.state === "queued");
  const waiting = Boolean(queue.waiting) && !queue.held && next !== undefined;
  return {
    runNowId: waiting && next ? next.id : null,
    rows: visibleItems.map((item) => ({
      id: item.id,
      ...presentSender(item, context),
      attachmentLabel: item.attachments?.length
        ? context.t("composer.queue.attachmentCount", { count: item.attachments.length })
        : null,
      switchLabel: item.providerSwitch
        ? context.t("composer.queue.switchesTo", {
            provider: context.providerLabel(item.providerSwitch.provider),
          })
        : null,
      retryLabel: presentRetry(item, context.t),
      ...(item.steering ? { steeringLabel: context.t("agentReplyDelivery.steering") } : {}),
      canEdit: item.sender.kind === "user",
      disabled: item.state === "dispatching" || queue.busy.has(item.id),
      movable: item.state !== "dispatching",
    })),
    notice: queueNotice(
      queue,
      { waiting, visible: visibleItems.length > 0 && !anyDelivered },
      context.t,
    ),
  };
}

function queueNotice(
  queue: AgentQueueSnapshot,
  state: { waiting: boolean; visible: boolean },
  t: TFunction,
): string | null {
  if (queue.held) return state.visible ? t("composer.queue.paused") : null;
  return state.waiting ? t("agentLimit.waiting") : null;
}
function presentSender(
  item: PaseoAgentQueueItem,
  { t, agentTitle }: PresentQueueContext,
): Pick<QueueRowView, "icon" | "label" | "preview"> {
  const { sender } = item;
  if (sender.kind === "user") {
    // A task mode travels as framing in the text; the row shows what the person wrote.
    const preview = parseTaskModePrompt(item.text).text;
    const label = deviceLabel(item, t);
    return { icon: label ? "device" : null, label, preview };
  }
  if (sender.kind === "change_request_update") {
    const isMergeRequest = sender.url.includes("/merge_requests/");
    return {
      icon: "change_request",
      label: t("composer.queue.changeRequestUpdate", { context: isMergeRequest ? "mr" : "" }),
      preview: sender.url,
    };
  }
  const title = agentTitle(sender.agentId, sender.serverId) || sender.title || sender.agentId;
  // Messages written for agents open with blank lines and markup. Run them together so the
  // two preview lines carry text.
  const preview = item.text.replace(/\s+/g, " ").trim();
  if (sender.kind === "agent_message") {
    return { icon: "agent", label: t("composer.queue.sentBy", { title }), preview };
  }
  return { icon: "agent", label: t(NOTIFICATION_KEYS[sender.event], { title }), preview };
}

function presentRetry(item: PaseoAgentQueueItem, t: TFunction): string | null {
  const retry = item.retry;
  if (!retry) return null;
  if (retry.needsReview === "attempts_exhausted") return t("composer.queue.retryExhausted");
  if (retry.needsReview === "acceptance_unclear") return t("composer.queue.retryUnclear");
  if (retry.needsReview === "approval_needed") return t("composer.queue.retryApproval");
  if (!retry.nextAt) return null;
  const at = new Date(retry.nextAt);
  if (Number.isNaN(at.getTime())) return null;
  return t("composer.queue.retryAt", {
    time: at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
  });
}

const NOTIFICATION_KEYS = {
  finished: "composer.queue.agentFinished",
  errored: "composer.queue.agentErrored",
  "permission-required": "composer.queue.agentNeedsPermission",
  closed: "composer.queue.agentClosed",
} as const;
