// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { AgentQueueModel } from "@/agent-queue";
import { AgentQueueHostDisconnectedError } from "@/agent-queue/model";
import { i18n } from "@/i18n/i18next";
import type { AttachmentMetadata, UserComposerAttachment } from "@/attachments/types";
import type { SendBehavior } from "@/composer/input/state";
import { toStagedProviderSwitch, type StagedProviderSwitch } from "@/composer/provider-switch";

export interface RestoredQueuedMessage {
  text: string;
  attachments: UserComposerAttachment[];
  /** The switch the message was queued with, to stage again. */
  providerSwitch: StagedProviderSwitch | null;
}

interface WithdrawInput {
  model: Pick<AgentQueueModel, "withdraw">;
  messageId: string;
  /** The message left the queue before the host got the request. */
  alreadySending: () => void;
}

/**
 * The queue keeps an image as an uploaded file. The device that queued it still has the picture,
 * so it comes back as an image in the composer. Elsewhere it stays the host's file.
 */
function restoreAttachments(
  queued: readonly AgentAttachment[],
  localImages: readonly AttachmentMetadata[],
): UserComposerAttachment[] {
  const isImage = (attachment: AgentAttachment) =>
    attachment.type === "uploaded_file" && attachment.role === "image";
  const complete = queued.filter(isImage).length === localImages.length;
  let next = 0;
  return queued.map((attachment) =>
    complete && isImage(attachment)
      ? { kind: "image", metadata: localImages[next++]! }
      : { kind: "agent_attachment", attachment },
  );
}

/** Moves a queued message back into the composer. Only the host can say it is still queued. */
export async function editQueuedMessage(
  input: WithdrawInput & {
    restore: (message: RestoredQueuedMessage) => void;
    /** The images this device queued with the message, in order. */
    localImages?: readonly AttachmentMetadata[] | undefined;
  },
): Promise<void> {
  const result = await input.model.withdraw(input.messageId);
  if (!result) return;
  if (!result.withdrawn) {
    input.alreadySending();
    return;
  }
  input.restore({
    text: result.item.text,
    attachments: restoreAttachments(result.item.attachments ?? [], input.localImages ?? []),
    providerSwitch: result.item.providerSwitch
      ? toStagedProviderSwitch(result.item.providerSwitch)
      : null,
  });
}

export async function cancelQueuedMessage(input: WithdrawInput): Promise<void> {
  const result = await input.model.withdraw(input.messageId, { optimistic: true });
  if (result && !result.withdrawn) input.alreadySending();
}

/** How long a lost Send now reads the host's queue before it gives up on an answer. */
const PROMOTE_RECEIPT_WAIT_MS = 4000;

/**
 * What the host's queue shows about a Send now whose answer was lost: `landed` (the row left the
 * queue or is being sent), `still_queued` (the host answered and the row is waiting) or
 * `unconfirmed` (the queue cannot be read, or did not settle in time).
 */
export type LostPromoteOutcome = "landed" | "still_queued" | "unconfirmed";

/** The error shown when the host's queue could not say whether Send now arrived. */
export class QueuedSendUnconfirmedError extends Error {
  constructor() {
    super(i18n.t("queueReceipt.unconfirmed"));
    this.name = "QueuedSendUnconfirmedError";
  }
}

/**
 * Based on hermes-agent apps/desktop/src/app/chat/composer/discard-lost-prompt.ts (reconcile a lost
 * Steer acknowledgement from the owner's receipt), MIT. Amble's owner of the receipt is the host's
 * queue: the row is `dispatching` or gone once Send now has run. Only reads, never sends again.
 */
export async function reconcileLostPromote(input: {
  model: Pick<AgentQueueModel, "getSnapshot" | "subscribe">;
  messageId: string;
  waitMs?: number;
}): Promise<LostPromoteOutcome> {
  const read = (): LostPromoteOutcome | "waiting" => {
    const snapshot = input.model.getSnapshot();
    const row = snapshot.items.find((entry) => entry.id === input.messageId);
    if (!row || row.state === "dispatching") return "landed";
    return snapshot.status === "ready" ? "waiting" : "unconfirmed";
  };
  // The host answers a request it received within moments; wait for the queue to say so.
  const deadline = Date.now() + (input.waitMs ?? PROMOTE_RECEIPT_WAIT_MS);
  for (;;) {
    const outcome = read();
    if (outcome !== "waiting") return outcome;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return "still_queued";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = () => {};
    await new Promise<void>((resolve) => {
      stop = input.model.subscribe(resolve);
      timer = setTimeout(resolve, remaining);
    });
    clearTimeout(timer);
    stop();
  }
}

export async function sendQueuedMessageNow(input: {
  model: Pick<AgentQueueModel, "promote" | "getSnapshot" | "subscribe">;
  messageId: string;
  sendBehavior: SendBehavior;
  /** Subscribes to newly delivered live queue IDs so scroll pins on the exact commit they land. */
  subscribeDelivered?: (onDelivered: () => void) => () => void;
  onMessageSent?: () => void;
  receiptWaitMs?: number;
}): Promise<void> {
  let notifiedSent = false;
  const notifySent = () => {
    if (notifiedSent) return;
    notifiedSent = true;
    input.onMessageSent?.();
  };
  const unsubscribe =
    input.onMessageSent && input.subscribeDelivered ? input.subscribeDelivered(notifySent) : null;
  try {
    const result = await input.model.promote(
      input.messageId,
      input.sendBehavior === "interrupt" ? "interrupt" : "steer",
    );
    if (!result?.promoted) return;
    // COMPAT(agentQueuePromoteDispatchedIds): added in v0.20.2, remove after 2027-06-01.
    // Hosts that return `dispatchedIds` report exact admission: empty means stopped/failed before
    // admission, so do not jump the scroll position; older hosts omit the field.
    if (result.dispatchedIds !== undefined && result.dispatchedIds.length === 0) return;
    notifySent();
  } catch (error) {
    // Nothing was sent: the failure stands.
    if (error instanceof AgentQueueHostDisconnectedError) throw error;
    // The request may have reached the host although its answer was lost. Ask the queue.
    const outcome = await reconcileLostPromote({
      model: input.model,
      messageId: input.messageId,
      waitMs: input.receiptWaitMs,
    });
    if (outcome === "landed") {
      notifySent();
      return;
    }
    if (outcome === "unconfirmed") throw new QueuedSendUnconfirmedError();
    throw error;
  } finally {
    unsubscribe?.();
  }
}
