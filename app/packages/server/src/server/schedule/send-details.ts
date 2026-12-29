import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";
import type { AgentPromptInput } from "../agent/agent-sdk-types.js";
import { formatSystemNotificationPrompt } from "../agent/agent-messages/index.js";
import { buildAgentPrompt, renderPromptAttachmentAsText } from "../agent/prompt-attachments.js";

/** What caused a scheduled send to be delivered. */
export type ScheduleSendTrigger = "schedule" | "usage-reset" | "manual" | "event";

export interface ScheduleSendFacts {
  scheduleId: string;
  scheduleName: string | null;
  runId: string;
  /** Stable id the delivered user message carries; see scheduleRunClientMessageId. */
  messageId: string;
  /** When the run was due. Null when the provider gave no scheduled instant. */
  scheduledFor: string | null;
  /** When the run actually started. */
  sentAt: string;
  trigger: ScheduleSendTrigger;
  cadence: ScheduleCadence;
}

export interface ScheduleSendDetails {
  version: 1;
  scheduleId: string;
  scheduleName: string | null;
  runId: string;
  messageId: string;
  scheduledFor: string | null;
  sentAt: string;
  lateByMs: number | null;
  trigger: ScheduleSendTrigger;
  /** The window end an `atReset` send waited on; null for every other cadence. */
  usageWindowResetsAt: string | null;
}

/**
 * The facts a delivered schedule send records for itself: which schedule and run produced it,
 * its stable message id, when it was due, when it went, how late that was, and the usage anchor
 * it waited on. Times are ISO instants; a late value is clamped at zero.
 */
export function buildScheduleSendDetails(facts: ScheduleSendFacts): ScheduleSendDetails {
  const due = facts.scheduledFor === null ? Number.NaN : Date.parse(facts.scheduledFor);
  const sent = Date.parse(facts.sentAt);
  const lateByMs = Number.isFinite(due) && Number.isFinite(sent) ? Math.max(0, sent - due) : null;
  return {
    version: 1,
    scheduleId: facts.scheduleId,
    scheduleName: facts.scheduleName,
    runId: facts.runId,
    messageId: facts.messageId,
    scheduledFor: facts.scheduledFor,
    sentAt: facts.sentAt,
    lateByMs,
    trigger: facts.trigger,
    usageWindowResetsAt: facts.cadence.type === "atReset" ? facts.cadence.anchorResetsAt : null,
  };
}

const DETAILS =
  /\{"version":1,"scheduleId":"(?:[^"\\]|\\.)*".*?"usageWindowResetsAt":(?:null|"[^"]*")\}/;

/**
 * What a scheduled or triggered send asked for, without its details record; null for a message no
 * schedule sent.
 */
export function scheduledSendBody(promptText: string): string | null {
  return DETAILS.test(promptText) ? promptText.replace(DETAILS, "") : null;
}

/** The small context attachment that travels with a scheduled send. */
export function buildScheduleDeferralAttachment(details: ScheduleSendDetails): AgentAttachment {
  return {
    type: "text",
    mimeType: "text/plain",
    title: "Deferral details",
    text: JSON.stringify(details),
  };
}

/** A new chat's schedule message followed by its deferral and any extra attachments. */
export function buildScheduledPrompt(
  text: string,
  details: ScheduleSendDetails,
  extra: readonly AgentAttachment[] = [],
): AgentPromptInput {
  return buildAgentPrompt(text, undefined, [buildScheduleDeferralAttachment(details), ...extra]);
}

/**
 * An existing chat receives one marked schedule message. Its attachments are rendered inside the
 * mark, so a provider echo or replayed history still reads as that message and not as a user row.
 */
export function buildScheduledNotification(
  body: string,
  details: ScheduleSendDetails,
  extra: readonly AgentAttachment[] = [],
): string {
  const attachments = [buildScheduleDeferralAttachment(details), ...extra];
  return formatSystemNotificationPrompt(
    [body, ...attachments.map(renderPromptAttachmentAsText)].join("\n\n"),
  );
}
