import { setTimeout as sleep } from "node:timers/promises";
import { APPROVAL_TEXT, type ApprovalText } from "./approval-text.js";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import type {
  ChannelDelivery,
  ChannelTransport,
  ChannelTransportFactory,
} from "../../features/chat-agents/channel-agent/index.js";
import {
  approvalNotice,
  settledCardText,
} from "../../features/chat-agents/channel-prompts/index.js";
import type {
  ApprovalScope,
  SubmitOutcome,
  ChannelPromptPlatform,
  ChannelPromptSurface,
} from "../../features/chat-agents/channel-prompts/index.js";
import { evaluateAccess, type ChatKind } from "../../features/chat-agents/channel-agent/index.js";
import { readPlatformText } from "./body.js";
import type { MailSocketFactory, MailTlsUpgrader } from "./email-wire.js";

/** Test seams only; production uses the platform globals. */
export interface ExtraPlatformDependencies {
  fetch?: typeof fetch;
  WebSocket?: new (url: string) => MinimalWebSocket;
  sleep?: (signal: AbortSignal, milliseconds: number) => Promise<void>;
  now?: () => number;
  randomId?: () => string;
  /** Email only: the TLS socket factory and the poll interval. */
  email?: { connectTls?: MailSocketFactory; upgradeTls?: MailTlsUpgrader; pollMs?: number };
  /** IRC only: the TLS socket factory. */
  irc?: { connectTls?: MailSocketFactory };
}
export interface MinimalWebSocket {
  addEventListener(type: "open" | "close" | "error", listener: (event: unknown) => void): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  send(data: string | Uint8Array): void;
  close(): void;
}
export type ExtraTransportOptions = Parameters<ChannelTransportFactory>[0];
export type ExtraPlatformFactory = (
  options: ExtraTransportOptions,
  deps: ExtraPlatformDependencies,
) => ChannelTransport;

export const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export const text = (value: unknown, max = 512): string | undefined =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : undefined;
export const defaultDelay = (signal: AbortSignal, milliseconds: number) =>
  sleep(milliseconds, undefined, { signal }).catch(() => undefined);

/** Fixed, credential-free failure. Raw provider text and URLs never reach status or logs. */
export class PlatformFailure extends Error {
  constructor(
    readonly code: string,
    readonly status?: number,
  ) {
    super(code);
  }
}

/** One bounded JSON request: https only, no redirects (a redirect would forward the token). */
export async function requestJson(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  failureCode: string,
  timeoutMs = 20_000,
  maxBytes = 65_536,
  /** Only for a server whose schema limits http to this computer and private networks. */
  allowHttp = false,
): Promise<Record<string, unknown>> {
  const protocol = new URL(url).protocol;
  if (protocol !== "https:" && !(allowHttp && protocol === "http:"))
    throw new PlatformFailure(failureCode);
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, redirect: "error", signal: requestSignal });
  } catch {
    throw new PlatformFailure(failureCode);
  }
  let body = "";
  try {
    body = await readPlatformText(response, requestSignal, maxBytes);
  } catch {
    throw new PlatformFailure(failureCode, response.status);
  }
  if (!response.ok) throw new PlatformFailure(failureCode, response.status);
  if (!body) return {};
  try {
    return record(JSON.parse(body));
  } catch {
    throw new PlatformFailure(failureCode, response.status);
  }
}

const APPROVAL_REPLY = /^\/?(approve|deny)(?:\s+(session|always))?\s+([A-Za-z0-9_-]{8})\s*$/iu;
export const TEXT_APPROVAL_STALE_NOTICE =
  "That request has ended, or it is from before Amble restarted. Nothing was used.";

function approvalReplyText(outcome: SubmitOutcome, scope: ApprovalScope | undefined): string {
  if (outcome === "accepted") return approvalNotice(scope);
  if (outcome === "wrong_author" || outcome === "not_allowed") return "This request is not yours.";
  if (outcome === "scope_unavailable") return "That choice is not offered for this request.";
  return TEXT_APPROVAL_STALE_NOTICE;
}

/** One approval card as a platform adapter presents it. */
export interface ApprovalCard {
  token: string;
  /** Short reference a typed or synthesised answer carries (`approve <reference>`). */
  reference: string;
  title: string;
  detail: string;
  scopes: readonly ApprovalScope[];
  /** The command could not be shown in full: only deny is offered. */
  denyOnly: boolean;
}
/**
 * Presents a card natively (buttons, reactions). Resolves with an optional settle function that
 * rewrites the card into a resolved line. A throw falls back to the typed-reply card, so a platform
 * that cannot show buttons right now still gets a card that works.
 */
export type ApprovalCardPresenter = (
  card: ApprovalCard,
) => Promise<((text: string) => Promise<void>) | void>;

/** The typed-reply wording of a card; also the fallback of a native presentation. */
export function typedApprovalText(card: ApprovalCard): string {
  if (card.denyOnly)
    return `${card.title}
${card.detail || "The agent is asking to continue."}
This request can only be denied here. Open Amble to review it. To deny, reply "deny ${card.reference}".`;
  const choices = [
    `approve ${card.reference}`,
    ...(card.scopes.includes("session") ? [`approve session ${card.reference}`] : []),
    ...(card.scopes.includes("always") ? [`approve always ${card.reference}`] : []),
    `deny ${card.reference}`,
  ];
  return `${card.title}
${card.detail || "The agent is asking to continue."}
Reply with one of: ${choices.map((entry) => `"${entry}"`).join(", ")}.`;
}

/**
 * Approval cards for platforms without a Tier 1 control we can safely receive. A card is a message
 * naming a short reference; the author (or a configured approver) answers by typed reply
 * (`approve <ref>`, `approve session <ref>`, `approve always <ref>`, `deny <ref>`) or, where the
 * platform has one, a native button or reaction that the adapter turns into the same typed answer
 * (`strict`: an unknown reference from a native control is a stale tap, never chat text). The sender
 * has already passed the allow-list; the broker then binds the answer to the turn's author or
 * approvers. A one-time code is never taken this way: typing it into the chat would put it in the
 * conversation, so these platforms offer approvals only (ADR-0195, ADR-0200, ADR-0201).
 */
export function createTextApprovals(
  options: ExtraTransportOptions,
  signal: AbortSignal,
  rule?: ApprovalText,
) {
  const prompts = options.prompts;
  const platform = options.connection.platform as ChannelPromptPlatform;
  const { shows, literal } = rule ?? APPROVAL_TEXT[options.connection.platform];
  const references = new Map<string, string>();
  return {
    /** Returns true when the message was an approval answer and must not reach the agent. */
    async intercept(delivery: ChannelDelivery, strict = false): Promise<boolean> {
      if (!prompts) return false;
      const match = APPROVAL_REPLY.exec(delivery.message.text);
      if (!match) return false;
      const token = references.get(match[3]!);
      const approve = match[1]!.toLowerCase() === "approve";
      const scope = (match[2]?.toLowerCase() ?? "once") as ApprovalScope;
      if (!token) {
        // A typed unknown reference is ordinary chat text; a native control's is a stale tap.
        if (!strict) return false;
        await delivery.reply(TEXT_APPROVAL_STALE_NOTICE, signal).catch(() => undefined);
        return true;
      }
      const outcome = prompts.decide({
        token,
        platform,
        userId: delivery.message.userId,
        approve,
        ...(approve ? { scope } : {}),
      });
      const answer = approvalReplyText(outcome, approve ? scope : undefined);
      await delivery.reply(answer, signal).catch(() => undefined);
      return true;
    },
    surfaceFor(
      delivery: ChannelDelivery,
      present?: ApprovalCardPresenter,
    ): ChannelPromptSurface | undefined {
      if (!prompts) return undefined;
      const settlers = new Map<string, (text: string) => Promise<void>>();
      return {
        capabilities: { code: false, approval: true },
        ...(shows ? { showsWhole: shows } : {}),
        async sendText(value) {
          const safe = defuseMentions(value);
          await delivery.reply(literal ? literal(safe) : safe, signal);
        },
        async sendApprovalPrompt({ token, title, detail, scopes, denyOnly }) {
          const reference = token.slice(0, 8);
          references.set(reference, token);
          if (references.size > 200) references.delete(references.keys().next().value!);
          const card: ApprovalCard = {
            token,
            reference,
            title,
            detail: detail && literal ? literal(detail) : detail,
            scopes,
            denyOnly: denyOnly === true,
          };
          if (present) {
            try {
              const settle = await present(card);
              if (settle) settlers.set(token, settle);
              return;
            } catch {
              // Fall back to the typed card below.
            }
          }
          await delivery.reply(typedApprovalText(card), signal);
        },
        async withdraw(token, _reason, outcome) {
          references.delete(token.slice(0, 8));
          const settle = settlers.get(token);
          settlers.delete(token);
          const line = outcome ? settledCardText(outcome.kind, outcome.status) : undefined;
          if (!line) return;
          // A native card is rewritten; a typed card has no controls to remove, so only a prompt
          // that ended unanswered gets a closing line (an answer already got its own reply).
          if (settle) await settle(line);
          else if (
            outcome!.status !== "approved" &&
            outcome!.status !== "approved_session" &&
            outcome!.status !== "approved_always" &&
            outcome!.status !== "denied"
          )
            await delivery.reply(line, signal);
        },
      };
    },
  };
}

/** Shared transport bookkeeping: state, abort lifetime, tracked background deliveries. */
export function createLifecycle(options: ExtraTransportOptions, rule?: ApprovalText) {
  const lifetime = new AbortController();
  const signal = AbortSignal.any([options.signal, lifetime.signal]);
  let closed = false;
  let state: ReturnType<ChannelTransport["status"]>["state"] = "starting";
  let diagnosticCode: string | undefined;
  const background = new Set<Promise<unknown>>();
  const approvals = createTextApprovals(options, signal, rule);
  const api = {
    signal,
    get closed() {
      return closed || signal.aborted;
    },
    setState(value: typeof state, code?: string) {
      if (!closed) {
        state = value;
        diagnosticCode = code;
      }
    },
    status: () => ({
      state: closed ? ("disabled" as const) : state,
      ...(diagnosticCode ? { diagnosticCode } : {}),
    }),
    /**
     * An unknown sender wrote a direct message under `pairing`. Metadata only: the text was never
     * read. The host may answer with a one-time code, sent back to that same sender, nowhere else.
     */
    pair(sender: { userId: string; channelId: string }, send: (text: string) => Promise<unknown>) {
      if (!options.pairing) return;
      const task = options.pairing
        .request(sender)
        .then((reply) => (reply && !closed && !signal.aborted ? send(reply) : undefined))
        .catch(() => options.onDiagnostic?.("CHANNEL_PAIRING_REPLY_FAILED"));
      background.add(task);
      void task.finally(() => background.delete(task));
    },
    /**
     * A refused direct message, metadata only. The host may warn the owner (ignored-DM
     * notice); nothing is ever sent to the sender. Group chats are never reported.
     */
    ignored(sender: { userId: unknown; channelId: unknown }, chatKind: ChatKind | undefined) {
      if (
        chatKind !== "dm" ||
        typeof sender.userId !== "string" ||
        typeof sender.channelId !== "string"
      )
        return;
      options.pairing?.ignored?.({ userId: sender.userId, channelId: sender.channelId });
    },
    /** Deliver without blocking the provider loop; host receipts own retry and dedupe. */
    deliver(
      delivery: ChannelDelivery,
      native?: { present?: ApprovalCardPresenter; strict?: boolean },
    ) {
      const task = approvals
        .intercept(delivery, native?.strict === true)
        .then((answered) => {
          if (answered) return;
          const surface = approvals.surfaceFor(delivery, native?.present);
          return options.onMessage(surface ? { ...delivery, prompts: surface } : delivery);
        })
        .catch(() => api.setState("failed", "CHANNEL_PLATFORM_UNAVAILABLE"));
      background.add(task);
      void task.finally(() => background.delete(task));
    },
    async close() {
      if (closed) return;
      closed = true;
      lifetime.abort();
      await Promise.allSettled(background);
    },
  };
  return api;
}

/**
 * The access policy (ADR-0202) applied to transport metadata before any text is read. `pair` means
 * an unknown sender in a direct message under `pairing`; callers answer with a code or nothing.
 */
export function checkAccess(
  config: ChannelAgentConnectionConfig,
  userId: unknown,
  channelId: unknown,
  chatKind?: ChatKind,
): "admit" | "pair" | "deny" {
  if (typeof userId !== "string" || typeof channelId !== "string") return "deny";
  const decision = evaluateAccess(config, { userId, channelId, chatKind });
  return decision.kind === "deny" ? "deny" : decision.kind;
}
export function allowed(
  config: ChannelAgentConnectionConfig,
  userId: unknown,
  channelId: unknown,
  chatKind?: ChatKind,
) {
  return checkAccess(config, userId, channelId, chatKind) === "admit";
}

/** Keep one chunk well under every platform's cap and neutralise mass-mention syntax. */
export function splitPlain(value: string, limit = 3_500): string[] {
  const parts: string[] = [];
  let part = "";
  for (const character of value) {
    if (part.length + character.length > limit) {
      parts.push(part);
      part = "";
    }
    part += character;
  }
  if (part) parts.push(part);
  return parts.length
    ? parts
    : ["Amble completed the request. Open the conversation in Amble to inspect the result."];
}
export const defuseMentions = (value: string) => value.replaceAll("@", "@\u200b");

/** Markdown shown literally by SMS, IRC and LINE: drop the markers, keep the words and link targets. */
export function stripMarkdown(value: string): string {
  return value
    .replaceAll(/```[A-Za-z0-9_-]*\n?/gu, "")
    .replaceAll(/!\[([^\]]*)\]\(([^)]+)\)/gu, "$2")
    .replaceAll(/\[([^\]]+)\]\(([^)]+)\)/gu, "$1 ($2)")
    .replaceAll(/\*\*(.+?)\*\*/gsu, "$1")
    .replaceAll(/__(.+?)__/gsu, "$1")
    .replaceAll(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/gsu, "$1")
    .replaceAll(/(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/gsu, "$1")
    .replaceAll(/`([^`\n]+)`/gu, "$1")
    .replaceAll(/^#{1,6}\s+/gmu, "")
    .replaceAll(/\n{3,}/gu, "\n\n")
    .trim();
}
/** True when {@link stripMarkdown} would take no characters out of this text. */
export const survivesStripMarkdown = (value: string) => stripMarkdown(value) === value.trim();
