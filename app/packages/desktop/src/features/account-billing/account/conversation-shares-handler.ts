import {
  ConversationShareCommandSchema,
  ConversationShareResultSchema,
  conversationShareFailure,
  type ConversationShareCommand,
  type ConversationShareResult,
} from "@getpaseo/protocol/conversation-shares";
interface Identity {
  userId: string;
  generation: number;
  accessToken: string;
  signal: AbortSignal;
}
export function createConversationSharesHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): Identity | null;
  current(identity: Identity): boolean;
  exchange:
    | ((command: ConversationShareCommand, identity: Identity) => Promise<ConversationShareResult>)
    | null;
}) {
  return async (event: unknown, input: unknown): Promise<ConversationShareResult> => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = deps.identity();
    if (!identity || identity.signal.aborted || !deps.current(identity))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    const command = ConversationShareCommandSchema.safeParse(input);
    if (!command.success) throw new Error("SESSION_LINK_INVALID");
    if (!deps.exchange) throw new Error("SESSION_LINK_SETUP_REQUIRED");
    const current = () => {
      const next = deps.identity();
      return (
        next?.userId === identity.userId &&
        next.generation === identity.generation &&
        !next.signal.aborted &&
        !identity.signal.aborted &&
        deps.current(identity)
      );
    };
    try {
      const result = await deps.exchange(command.data, identity);
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const parsed = ConversationShareResultSchema.safeParse(result);
      if (!parsed.success) throw new Error("SESSION_LINK_UNAVAILABLE");
      return parsed.data;
    } catch (error) {
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED", { cause: error });
      throw conversationShareFailure(error);
    }
  };
}
