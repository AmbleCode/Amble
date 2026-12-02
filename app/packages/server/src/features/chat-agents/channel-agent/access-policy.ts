import { senderListed } from "./identity.js";
import type { ChannelConnection } from "./contracts.js";
/**
 * Chat access policy (ADR-0202). Portions Copyright (c) 2025 Nous Research (MIT):
 * a per-platform DM policy and group policy, and
 * "unknown chat type needs both to admit". The TypeScript is original. Amble departs on purpose:
 * there is no `open` policy, because only listed or paired people may ever reach the host's agent
 * (owner-only authority), and every decision uses transport metadata only, before any text is read.
 */
export type ChatKind = "dm" | "group" | "unknown";

export interface AccessContext {
  userId: string;
  channelId: string;
  /** From event metadata only. Absent means the adapter cannot tell. */
  chatKind?: ChatKind | undefined;
  /** Telegram forum topic, when the message arrived in one. */
  topicId?: number | string | undefined;
  /**
   * Host-side rechecks cannot see the topic, so they skip sender rules (the adapter applied them with
   * the topic in hand). Admission itself is never widened by skipping.
   */
  skipSenderRules?: boolean;
}

export type AccessDecision =
  | { kind: "admit" }
  /** An unknown sender in a direct message under `pairing`: offer a one-time code, nothing else. */
  | { kind: "pair" }
  | { kind: "deny"; reason: "disabled" | "not_listed" | "rule" };

type PolicyConfig = Pick<
  ChannelConnection,
  "platform" | "allowedUserIds" | "allowedChannelIds" | "senderRules" | "dmPolicy" | "groupPolicy"
>;

/**
 * Per-chat and per-topic sender narrowing on any platform. The most specific rule wins (chat and
 * topic, then the chat alone). A rule never widens admission.
 */
export function senderRuleAllows(
  config: Pick<PolicyConfig, "platform" | "senderRules">,
  channelId: string,
  topicId: number | string | undefined,
  userId: string,
): boolean {
  const rules = config.senderRules ?? [];
  const topic = topicId === undefined ? undefined : String(topicId);
  const rule =
    (topic !== undefined
      ? rules.find((entry) => entry.channelId === channelId && entry.topicId === topic)
      : undefined) ??
    rules.find((entry) => entry.channelId === channelId && entry.topicId === undefined);
  return rule === undefined || senderListed(config.platform, rule.userIds, userId);
}

/**
 * The one admission rule. `dm`: policy `disabled` ignores it; `allowlist` (default) needs the sender
 * and the chat listed; `pairing` needs the sender listed (the chat need not be) and offers a code to
 * anyone else. `group`: `disabled` ignores it, otherwise sender and chat must be listed. `unknown`:
 * both policies must allow it and the sender and chat must be listed, which is what every connection
 * did before policies existed. Sender rules narrow all of these.
 */
export function evaluateAccess(config: PolicyConfig, context: AccessContext): AccessDecision {
  const dmPolicy = config.dmPolicy ?? "allowlist";
  const groupPolicy = config.groupPolicy ?? "allowlist";
  const kind = context.chatKind ?? "unknown";
  if (kind === "dm" && dmPolicy === "disabled") return { kind: "deny", reason: "disabled" };
  if (kind === "group" && groupPolicy === "disabled") return { kind: "deny", reason: "disabled" };
  if (kind === "unknown" && (dmPolicy === "disabled" || groupPolicy === "disabled"))
    return { kind: "deny", reason: "disabled" };
  const userListed = senderListed(config.platform, config.allowedUserIds, context.userId);
  const channelListed = config.allowedChannelIds.includes(context.channelId);
  if (kind === "dm" && dmPolicy === "pairing") {
    if (!userListed) return { kind: "pair" };
  } else if (!userListed || !channelListed) return { kind: "deny", reason: "not_listed" };
  return context.skipSenderRules ||
    senderRuleAllows(config, context.channelId, context.topicId, context.userId)
    ? { kind: "admit" }
    : { kind: "deny", reason: "rule" };
}

export const accessAdmits = (config: PolicyConfig, context: AccessContext): boolean =>
  evaluateAccess(config, context).kind === "admit";
