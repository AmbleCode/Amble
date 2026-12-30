// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PromptDispatchDisposition } from "../agent-prompt.js";

/**
 * What an agent sender chooses for a recipient with a running turn.
 * queue: wait until the turn ends. steer: enter the running turn. interrupt: replace it.
 */
export type AgentMessageBehavior = "queue" | "steer" | "interrupt";

/**
 * The host's "Subagent replies" setting. "always-steer", the default, steers like "steer" and
 * also keeps the steer pending when a running turn cannot take it yet.
 */
export type AgentReplySetting = AgentMessageBehavior | "always-steer";

export type QueuedMessageReason =
  | "queued"
  | "steer_refused"
  | "blocked"
  | "held"
  | "restoring"
  | "dispatch_pending"
  | "steer_pending"
  | "waiting_for_slot";

export type AgentMessageOutcome =
  | {
      status: "dispatched";
      disposition: PromptDispatchDisposition;
      activeTurnBehavior: AgentMessageBehavior;
      /** True when a running turn was active when this dispatch ran. */
      interruptedRunningTurn: boolean;
    }
  | {
      status: "queued";
      reason: QueuedMessageReason;
      activeTurnBehavior: AgentMessageBehavior;
      /** The recipient has a turn running or starting. */
      running: boolean;
      /** The recipient's provider can take a message into a running turn. */
      canSteer: boolean;
      /** True when a queued message skips the coalescing quiet window on an idle recipient. */
      immediateWhenIdle?: boolean;
    };

export const TOP_LEVEL_QUEUED_PROMPT_GUIDANCE =
  "Accepted into the queue. Ordinary prompts wait for an active turn to end. Some provider commands can run alongside an active turn. A separate steer or interrupt sends its own prompt and leaves this prompt queued.";

const DO_NOT_REPEAT =
  "The follow-up carries this message ahead of it, so do not send this message again.";

/**
 * Tells the sender what happened to its message from the observed delivery outcome.
 */
export function describeAgentMessage(outcome: AgentMessageOutcome): string {
  if (outcome.status === "dispatched") {
    if (outcome.disposition === "steered") {
      return "Steered the running turn. The agent reads your message at its next step and keeps working.";
    }
    if (outcome.disposition === "out_of_band") {
      return "Handled directly by the provider.";
    }
    if (outcome.activeTurnBehavior === "interrupt" && outcome.interruptedRunningTurn) {
      return "Interrupted the running turn and started a new turn with your message.";
    }
    return "Started a new turn with your message.";
  }

  const { reason, activeTurnBehavior, running, canSteer, immediateWhenIdle } = outcome;
  if (reason === "steer_refused") {
    return `Queued, not delivered yet. The agent could not be steered mid-turn, so your message waits until the current turn ends. If the message cannot wait, send a short follow-up with activeTurnBehavior "interrupt" (it stops the turn and starts a new one). ${DO_NOT_REPEAT}`;
  }
  if (reason === "steer_pending") {
    return "Queued as a steer, not delivered yet. The running turn cannot take it yet, so it is offered again until the agent takes it.";
  }
  if (reason === "waiting_for_slot") {
    return "Queued, not delivered yet. The computer is at its limit of running agents, so your message starts a turn when one finishes.";
  }
  if (reason === "blocked") {
    return "Queued, not delivered yet. Your message waits behind earlier queued work and will be delivered in order.";
  }
  if (reason === "held") {
    return "Queued and held, not delivered yet. The agent was stopped or could not start the turn, so your message waits until a new prompt reopens the queue.";
  }
  if (reason === "restoring") {
    return "Queued, not delivered yet. The agent is still restoring, so your message will be dispatched once restore finishes.";
  }
  if (reason === "dispatch_pending") {
    return "Queued, dispatch is still in progress. The message has not been confirmed as delivered yet; wait for updates or check agent status before assuming it was received.";
  }

  if (activeTurnBehavior === "queue") {
    if (!running) {
      return immediateWhenIdle
        ? "The agent is idle, so your message starts a turn now."
        : "Queued. The agent is idle, so your message starts a turn in about 2 seconds.";
    }
    const waiting =
      "Queued, not delivered yet. The agent is working and reads your message when its current turn ends.";
    const followUp = canSteer
      ? 'If the message cannot wait, send a short follow-up with activeTurnBehavior "steer" (it joins the running turn) or "interrupt" (it stops the turn and starts a new one).'
      : 'If the message cannot wait, send a short follow-up with activeTurnBehavior "interrupt" (it stops the turn and starts a new one). This agent\'s provider cannot steer, so "steer" also waits until the current turn ends.';
    return `${waiting} ${followUp} ${DO_NOT_REPEAT}`;
  }
  if (!running) return "The agent is idle, so your message starts a turn now.";
  return "Queued, not delivered yet. Your message is queued for dispatch.";
}

/** The delivery a setting asks for. */
export function replySettingBehavior(setting: AgentReplySetting | undefined): AgentMessageBehavior {
  return setting === undefined || setting === "always-steer" ? "steer" : setting;
}

/**
 * What an agent message that names no behavior does: the host's "Subagent replies" setting. An
 * interrupt waits while the recipient has a permission request open, so it is never discarded.
 */
export function defaultAgentReplyBehavior(
  setting: AgentReplySetting | undefined,
  hasPendingPermission: boolean,
): AgentMessageBehavior {
  const behavior = replySettingBehavior(setting);
  return behavior === "interrupt" && hasPendingPermission ? "queue" : behavior;
}

/**
 * The behavior a sender's choice leaves in force. A subagent that asks to queue a reply to its
 * parent would override the owner's Steer or Always steer for "Subagent replies", so that choice
 * is dropped and the setting decides. Every other choice stands.
 */
export function honoredAgentReplyBehavior(input: {
  requested: AgentMessageBehavior | undefined;
  setting: AgentReplySetting | undefined;
  /** The recipient is the sender's parent. */
  replyToParent: boolean;
}): AgentMessageBehavior | undefined {
  const { requested, setting, replyToParent } = input;
  const overridden =
    requested === "queue" && replyToParent && replySettingBehavior(setting) === "steer";
  return overridden ? undefined : requested;
}

/**
 * Tells a subscribed caller how to wait for updates. A caller whose provider cannot steer reads
 * an update only when its current turn ends, so it must not be told to wait inside that turn.
 */
export function describeSubscribedUpdates(callerCanSteer: boolean): string {
  return callerCanSteer
    ? "Do not poll for status; continue with other work or end your turn until updates arrive."
    : "Updates reach you when your current turn ends, not before. If you need one sooner, use get_agent_status or get_agent_activity.";
}
