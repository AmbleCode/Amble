import { MESSAGE_REACTION_DIAGNOSTIC_CODES as CODES } from "@getpaseo/protocol/errors";
import type { MessageReaction } from "@getpaseo/protocol/message-reactions";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { MessageReactionError, type MessageReactionsService } from "./service.js";

/** A session hears changes for the chats it last asked about, this many at most. */
const MAX_FOLLOWED_AGENTS = 32;

type ReactionsMessage = Extract<
  SessionInboundMessage,
  { type: "agent.reactions.get.request" | "agent.reactions.set.request" }
>;

export interface MessageReactionsSessionOptions {
  /** Absent on a host composed without reactions. */
  service: MessageReactionsService | undefined;
  canRead(): boolean;
  canWrite(): boolean;
  agentExists(agentId: string): Promise<boolean>;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
}

/** `agent.reactions.*`, and the change notice for chats this session asked about. */
export class MessageReactionsSession {
  private readonly followed = new Map<string, object | undefined>();
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly options: MessageReactionsSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (msg.type !== "agent.reactions.get.request" && msg.type !== "agent.reactions.set.request")
      return undefined;
    return this.run(msg, source);
  }

  dispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.followed.clear();
  }

  private async run(msg: ReactionsMessage, source?: object): Promise<void> {
    const { service } = this.options;
    const reading = msg.type === "agent.reactions.get.request";
    let reactions: MessageReaction[] = [];
    let error: string | null = null;
    try {
      const allowed = () => (reading ? this.options.canRead() : this.options.canWrite());
      if (!allowed()) throw new MessageReactionError(CODES.DENIED);
      if (!service || !(await this.options.agentExists(msg.agentId)))
        throw new MessageReactionError(CODES.UNAVAILABLE);
      if (!allowed()) throw new MessageReactionError(CODES.DENIED);
      if (reading) {
        this.follow(service, msg.agentId, source);
        reactions = await service.list(msg.agentId);
      } else {
        reactions = await service.setByPerson(msg.agentId, msg.messageId, msg.emoji);
      }
      if (!allowed()) {
        reactions = [];
        throw new MessageReactionError(CODES.DENIED);
      }
    } catch (caught) {
      error = caught instanceof MessageReactionError ? caught.code : CODES.UNAVAILABLE;
    }
    this.options.emitForSource(
      {
        type: reading ? "agent.reactions.get.response" : "agent.reactions.set.response",
        payload: { requestId: msg.requestId, agentId: msg.agentId, reactions, error },
      },
      source,
    );
  }

  private follow(service: MessageReactionsService, agentId: string, source?: object): void {
    this.followed.delete(agentId);
    this.followed.set(agentId, source);
    if (this.followed.size > MAX_FOLLOWED_AGENTS) {
      const oldest = this.followed.keys().next();
      if (!oldest.done) this.followed.delete(oldest.value);
    }
    this.unsubscribe ??= service.subscribe((changed, reactions) => {
      if (!this.followed.has(changed) || !this.options.canRead()) return;
      this.options.emitForSource(
        { type: "agent.reactions.changed", payload: { agentId: changed, reactions } },
        this.followed.get(changed),
      );
    });
  }
}
