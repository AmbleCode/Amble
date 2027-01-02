import {
  BotHandoffError,
  BotHandoffRequestSchema,
  decodeBotHandoffAttachments,
  evaluateBotHandoff,
  type BotHandoffAttachment,
  type BotHandoffPolicy,
  type BotHandoffRefusalCode,
  type BotHandoffRequest,
  type BotHandoffRunState,
} from "./handoff-policy.js";
import { stripMemoryContext } from "../../../agent-tools/agent-memory/index.js";
import type { BotHandoffChain } from "./handoff-chain.js";

export interface BotHandoffCallerContext extends BotHandoffRunState {
  runId: string;
  /** Host-approved targets for this caller, computed for this call only. */
  allowedTargetAgentIds?: ReadonlySet<string>;
  /** Conversation where the caller's run is visible; failed hops are announced here. */
  originConversationId: string;
  /**
   * The bot that started this exchange: the caller itself for a root bot, otherwise the root of
   * the bot that asked it. Keys the cross-run chain. Defaults to the caller.
   */
  rootAgentId?: string;
}

/** Host-built envelope delivered to the addressed bot. Asker identity is host-stamped. */
export interface BotHandoffEnvelope {
  askerAgentId: string;
  askerName: string | null;
  runId: string;
  depth: number;
  /** Root of the exchange this hop belongs to; carried so the addressed bot's own hops join it. */
  rootAgentId: string;
  task: string;
  constraints?: string;
  expectedAnswerShape?: string;
  /** Files the sender supplied inline; the host stores them in the target conversation. */
  attachments?: readonly BotHandoffAttachment[];
}

export interface BotHandoffDelivery {
  assignmentId: string;
  /** The addressed bot's own conversation; the reply lands here, not in the asker's. */
  replyConversationId: string;
  reused: boolean;
}

export interface BotHandoffResult {
  outcome: "handed_off";
  delivery: BotHandoffDelivery;
  depth: number;
}

export interface BotHandoffAssignmentRef {
  assignmentId: string;
  conversationId: string;
}

export interface BotHandoffPorts {
  /** Whether the hand-off limits are set aside for this caller. */
  unlimited?(callerAgentId: string): Promise<boolean>;
  policy(callerAgentId: string, context: BotHandoffCallerContext): BotHandoffPolicy;
  authorize(callerAgentId: string, targetAgentId?: string): Promise<boolean>;
  context(callerAgentId: string): Promise<BotHandoffCallerContext | null>;
  askerName(callerAgentId: string): Promise<string | null>;
  /** Existing open assignment from asker to target, for follow-ups. */
  findAssignment(
    askerAgentId: string,
    targetAgentId: string,
  ): Promise<BotHandoffAssignmentRef | null>;
  /** Creates a new assignment, or sends a follow-up when `reuse` is given. */
  deliver(
    targetAgentId: string,
    envelope: BotHandoffEnvelope,
    reuse: BotHandoffAssignmentRef | null,
  ): Promise<BotHandoffAssignmentRef>;
  /** Counts the hop against the run only after delivery succeeds. */
  recordHop(runId: string): Promise<void>;
  /** Posts a visible failure note into the originating conversation. */
  announce(conversationId: string, text: string): Promise<void>;
  /**
   * Cross-run exchange memory. Absent: only the per-run and depth limits apply, as before.
   * An admitted hop is reserved and given back if delivery fails.
   */
  chain?: Pick<BotHandoffChain, "admit">;
}

const REFUSAL_TEXT: Record<BotHandoffRefusalCode, string> = {
  BOT_HANDOFF_DISABLED: "Handoff to another bot is turned off.",
  BOT_HANDOFF_SELF: "A bot cannot hand work to itself.",
  BOT_HANDOFF_TARGET_NOT_ALLOWED: "That bot is not an approved handoff target.",
  BOT_HANDOFF_DEPTH_EXCEEDED: "The handoff chain reached its depth limit.",
  BOT_HANDOFF_RUN_CAP_EXCEEDED: "This run reached its handoff limit.",
  BOT_HANDOFF_REPLY_TO_ASKER:
    "A bot that was asked cannot hand work back to the bot that asked it. Answer in your reply.",
  BOT_HANDOFF_CHAIN_EXCEEDED:
    "This exchange between bots reached its limit. Do not retry: finish, and tell the person where it stands.",
  BOT_HANDOFF_DUPLICATE:
    "This exact request was already sent to that bot in this exchange. Wait for its answer or send something new.",
};

export class BotHandoffService {
  constructor(private readonly ports: BotHandoffPorts) {}

  /** Refusals and delivery failures throw `BotHandoffError` with a typed code. */
  async handoff(callerAgentId: string, raw: unknown): Promise<BotHandoffResult> {
    const parsed: BotHandoffRequest = BotHandoffRequestSchema.parse(raw);
    // Another bot's recalled memory must not travel in a task as if it were the asker's words.
    const request: BotHandoffRequest = {
      ...parsed,
      task: stripMemoryContext(parsed.task),
      constraints: (parsed.constraints && stripMemoryContext(parsed.constraints)) || undefined,
      expectedAnswerShape:
        (parsed.expectedAnswerShape && stripMemoryContext(parsed.expectedAnswerShape)) || undefined,
    };
    if (!(await this.ports.authorize(callerAgentId, request.targetAgentId))) {
      throw new BotHandoffError("BOT_HANDOFF_DENIED");
    }
    if (request.task.length === 0) throw new BotHandoffError("BOT_HANDOFF_DELIVERY_FAILED");
    const context = await this.ports.context(callerAgentId);
    if (!context) throw new BotHandoffError("BOT_HANDOFF_DENIED");

    const { unlimited, decision } = await this.decide(
      callerAgentId,
      context,
      request.targetAgentId,
    );
    if (decision.type === "refuse") {
      await this.announceSafely(
        context.originConversationId,
        `Handoff refused: ${REFUSAL_TEXT[decision.code]}`,
      );
      throw new BotHandoffError(decision.code);
    }

    let attachments: BotHandoffAttachment[];
    try {
      attachments = decodeBotHandoffAttachments(request.attachments);
    } catch (error) {
      await this.announceSafely(
        context.originConversationId,
        "Handoff refused: attachments must be up to 8 supported files, 8 MB each and 16 MB total. Nothing was sent.",
      );
      throw error;
    }

    const rootAgentId = context.rootAgentId ?? callerAgentId;
    const admission = unlimited
      ? undefined
      : this.ports.chain?.admit(rootAgentId, request.targetAgentId, request.task);
    if (admission?.type === "refuse") {
      await this.announceSafely(
        context.originConversationId,
        `Handoff refused: ${REFUSAL_TEXT[admission.code]}`,
      );
      throw new BotHandoffError(admission.code);
    }

    try {
      const envelope: BotHandoffEnvelope = {
        askerAgentId: callerAgentId,
        askerName: await this.ports.askerName(callerAgentId),
        runId: context.runId,
        depth: decision.depth,
        rootAgentId,
        task: request.task,
        constraints: request.constraints,
        expectedAnswerShape: request.expectedAnswerShape,
        ...(attachments.length > 0 ? { attachments } : {}),
      };
      const existing = await this.ports.findAssignment(callerAgentId, request.targetAgentId);
      const delivered = await this.ports.deliver(request.targetAgentId, envelope, existing);
      await this.ports.recordHop(context.runId);
      return {
        outcome: "handed_off",
        depth: decision.depth,
        delivery: {
          assignmentId: delivered.assignmentId,
          replyConversationId: delivered.conversationId,
          reused: existing !== null && existing.assignmentId === delivered.assignmentId,
        },
      };
    } catch {
      // Nothing was delivered, so a retry is neither a duplicate nor another hop.
      admission?.release();
      await this.announceSafely(
        context.originConversationId,
        "Handoff failed: the other bot could not be reached. Nothing was started.",
      );
      throw new BotHandoffError("BOT_HANDOFF_DELIVERY_FAILED");
    }
  }

  /** Lifted: no depth, per-run, per-exchange, repeat or reply-to-asker limit. */
  private async decide(
    callerAgentId: string,
    context: NonNullable<Awaited<ReturnType<BotHandoffPorts["context"]>>>,
    targetAgentId: string,
  ) {
    const unlimited = (await this.ports.unlimited?.(callerAgentId)) === true;
    const policy = this.ports.policy(callerAgentId, context);
    const decision = evaluateBotHandoff(
      unlimited && policy.maxDepth > 0
        ? { ...policy, maxDepth: Infinity, maxPerRun: Infinity }
        : policy,
      unlimited ? { ...context, askedByAgentId: undefined } : context,
      callerAgentId,
      targetAgentId,
    );
    return { unlimited, decision };
  }

  private async announceSafely(conversationId: string, text: string): Promise<void> {
    try {
      await this.ports.announce(conversationId, text);
    } catch {
      // The typed error still reaches the calling bot.
    }
  }
}
