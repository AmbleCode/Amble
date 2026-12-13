import { randomUUID } from "node:crypto";
import { z } from "zod";
import { stripMemoryContext } from "../../../agent-tools/agent-memory/index.js";

/**
 * `request_call`: a Bot asks to call the Owner. The host writes a short-lived label on the Bot's own
 * conversation; an Amble phone that is open, signed in as the Owner and set to take calls from this
 * Bot rings. Nothing is pushed, no device is woken and no call starts here. The phone applies its
 * own access, consent and voice checks before ringing or answering.
 *
 * Portions Copyright (c) 2026 kaishi00 (MIT; see legal/third-party-notices.txt).
 * Amble rings only an open app and never uses VoIP push.
 */
export const REQUEST_CALL_TOOL = "request_call";
/** Agent label the phone reads. Value: `1:<requestId>:<expiresAtMs>`. */
export const BOT_CALL_REQUEST_LABEL = "amble.botCall.request";
export const CALL_REQUEST_RING_MS = 45_000;
/** One request per Bot in this window, so a Bot cannot ring repeatedly. */
export const CALL_REQUEST_MIN_GAP_MS = 10 * 60_000;
export const CALL_REQUEST_DAILY_MAX = 6;
const DAY_MS = 24 * 60 * 60_000;

export const RequestCallInputSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("Why you want to talk, in one short sentence the person reads in your chat."),
});

export type CallRequestRefusalCode =
  | "CALL_REQUEST_DENIED"
  | "CALL_REQUEST_NO_CONVERSATION"
  | "CALL_REQUEST_TOO_SOON"
  | "CALL_REQUEST_DAILY_LIMIT"
  | "CALL_REQUEST_FAILED";

export type CallRequestOutcome =
  | { outcome: "ringing"; requestId: string; expiresAt: string; note: string }
  | { outcome: "call_refused"; code: CallRequestRefusalCode };

export interface CallRequestPorts {
  /** Current full-owner authorization for this Bot. */
  authorize(callerAgentId: string): Promise<boolean>;
  /** The Bot's own owner-visible conversation, or null. */
  resolveConversation(
    agentId: string,
  ): Promise<{ conversationId: string; ownerVisible: boolean } | null>;
  /** Writes the request label on the conversation. Only the host may write a request. */
  writeLabel(conversationId: string, value: string): Promise<void>;
  /**
   * Also ring a closed phone. Absent (or no token): the request waits for an open app. Never
   * fails the request.
   */
  ring?(input: {
    requestId: string;
    expiresAt: number;
    conversationId: string;
    agentId: string;
  }): Promise<void>;
  /** A visible notice in the Bot's own conversation. */
  notice(conversationId: string, text: string): Promise<void>;
  now(): number;
}

const NOTE =
  "The person's phone rings only if Amble is open there and they allow calls from you. Nothing tells you whether they answered; if they do, you will hear them in a voice call. Otherwise carry on in chat and do not ask again soon.";

export function formatCallRequestLabel(requestId: string, expiresAt: number): string {
  return `1:${requestId}:${Math.trunc(expiresAt)}`;
}

export class BotCallRequestService {
  /** Accepted request times per conversation, newest last. Resets with the host process. */
  private readonly history = new Map<string, number[]>();

  constructor(private readonly ports: CallRequestPorts) {}

  async requestCall(callerAgentId: string, raw: unknown): Promise<CallRequestOutcome> {
    const input = RequestCallInputSchema.parse(raw);
    const refuse = (code: CallRequestRefusalCode): CallRequestOutcome => ({
      outcome: "call_refused",
      code,
    });
    try {
      if (!(await this.ports.authorize(callerAgentId))) return refuse("CALL_REQUEST_DENIED");
      const target = await this.ports.resolveConversation(callerAgentId);
      if (!target?.ownerVisible) return refuse("CALL_REQUEST_NO_CONVERSATION");
      const now = this.ports.now();
      const recent = (this.history.get(target.conversationId) ?? []).filter(
        (at) => now - at < DAY_MS,
      );
      const last = recent.at(-1);
      if (last !== undefined && now - last < CALL_REQUEST_MIN_GAP_MS)
        return refuse("CALL_REQUEST_TOO_SOON");
      if (recent.length >= CALL_REQUEST_DAILY_MAX) return refuse("CALL_REQUEST_DAILY_LIMIT");
      const requestId = randomUUID();
      const expiresAt = now + CALL_REQUEST_RING_MS;
      // Counted before the write, so two requests at once cannot both pass the checks above.
      this.history.set(target.conversationId, [...recent, now]);
      try {
        await this.ports.writeLabel(
          target.conversationId,
          formatCallRequestLabel(requestId, expiresAt),
        );
      } catch (error) {
        this.history.set(target.conversationId, recent);
        throw error;
      }
      const reason = stripMemoryContext(input.reason);
      // A token from a closed phone gets the push; a failure only means an open app must ring.
      void this.ports
        .ring?.({
          requestId,
          expiresAt,
          conversationId: target.conversationId,
          agentId: callerAgentId,
        })
        .catch(() => {});
      await this.ports
        .notice(target.conversationId, `Asked to call you${reason ? `: ${reason}` : "."}`)
        .catch(() => {});
      return {
        outcome: "ringing",
        requestId,
        expiresAt: new Date(expiresAt).toISOString(),
        note: NOTE,
      };
    } catch {
      return refuse("CALL_REQUEST_FAILED");
    }
  }
}
