import type { StandingIntentStore, StandingIntentTurn } from "./store.js";

/** The connection fields the host needs; `ChannelConnection` satisfies it. */
export interface StandingIntentConnection {
  connectionId: string;
  bot?: { dotId: string } | undefined;
}
export interface StandingIntentMessage {
  platform: string;
  channelId: string;
  userId: string;
  text: string;
}

/** Who a running chat turn belongs to. Held only while that turn runs. */
export interface StandingIntentCaller {
  ownerKey: string;
  provider: string;
  accountId: string;
  channelId: string;
  senderId: string;
}

/** One Bot's intents, or the connection's own when no Bot answers it. */
export const ownerKeyFor = (connection: StandingIntentConnection): string =>
  connection.bot ? `bot:${connection.bot.dotId}` : `connection:${connection.connectionId}`;

const MAX_ACTIVE_TURNS = 2048;

/** The chat identity of a person writing in Amble itself: one sender, one "connection". */
const APP_CONNECTION_ID = "app";
const APP_PLATFORM = "amble";
const APP_SENDER_ID = "owner";

/**
 * Joins the store to the chat turn. Matching happens for an admitted person's message, before the
 * agent replies; the same turn's identity is what the agent tool may create intents for. Nothing
 * here calls a model.
 */
export function createStandingIntentHost(deps: {
  store: StandingIntentStore;
  onDiagnostic?: (code: string) => void;
}) {
  const callers = new Map<string, StandingIntentCaller>();
  const host = {
    store: deps.store,
    /** The chat turn an agent is answering right now, or undefined (an in-app prompt, a schedule). */
    callerFor: (agentId: string | undefined): StandingIntentCaller | undefined =>
      agentId ? callers.get(agentId) : undefined,
    /**
     * Start of an admitted turn. Returns the bounded context to place before the message (never
     * for another bot, which may not create or fire intents) and an `end` that releases the turn's
     * identity. A store failure returns no context and never blocks the reply.
     */
    async beginTurn(input: {
      agentId: string;
      connection: StandingIntentConnection;
      message: StandingIntentMessage;
      botSender: boolean;
    }): Promise<{ context: string | undefined; end(): void }> {
      if (input.botSender) return { context: undefined, end: () => undefined };
      const caller: StandingIntentCaller = {
        ownerKey: ownerKeyFor(input.connection),
        provider: input.message.platform,
        accountId: input.connection.connectionId,
        channelId: input.message.channelId,
        senderId: input.message.userId,
      };
      if (callers.size >= MAX_ACTIVE_TURNS && !callers.has(input.agentId))
        callers.delete(callers.keys().next().value!);
      callers.set(input.agentId, caller);
      const end = () => {
        if (callers.get(input.agentId) === caller) callers.delete(input.agentId);
      };
      try {
        const turn: StandingIntentTurn = {
          ownerKey: caller.ownerKey,
          provider: caller.provider,
          accountId: caller.accountId,
          channelId: caller.channelId,
          senderId: caller.senderId,
          prompt: input.message.text,
        };
        return { context: (await deps.store.match(turn)).context, end };
      } catch {
        deps.onDiagnostic?.("STANDING_INTENT_MATCH_FAILED");
        return { context: undefined, end };
      }
    },
  };
  return {
    ...host,
    /**
     * Start of a person's turn in an in-app Bot chat. The identity is held until `settled`.
     * Resolves to the reminder to place with the message, or undefined.
     */
    async beginAppTurn(input: {
      agentId: string;
      dotId: string;
      text: string;
      settled: Promise<unknown>;
    }): Promise<string | undefined> {
      const turn = await host.beginTurn({
        agentId: input.agentId,
        connection: { connectionId: APP_CONNECTION_ID, bot: { dotId: input.dotId } },
        message: {
          platform: APP_PLATFORM,
          channelId: input.agentId,
          userId: APP_SENDER_ID,
          text: input.text,
        },
        botSender: false,
      });
      void input.settled.then(turn.end, turn.end);
      return turn.context;
    },
  };
}
export type StandingIntentHost = ReturnType<typeof createStandingIntentHost>;
