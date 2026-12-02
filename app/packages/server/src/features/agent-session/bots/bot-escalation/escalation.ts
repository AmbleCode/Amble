import { z } from "zod";
import { stripMemoryContext } from "../../../agent-tools/agent-memory/index.js";

export type EscalationFailureCode =
  | "ESCALATION_DENIED"
  | "ESCALATION_NO_CONVERSATION"
  | "ESCALATION_NOT_OWNER_VISIBLE"
  | "ESCALATION_RAISE_FAILED";

/**
 * The schema deliberately has no destination field: a bot can only ask the owner in the
 * owner's own visible conversation. Unknown keys are rejected rather than ignored.
 */
export const AskPersonInputSchema = z.strictObject({
  question: z.string().trim().min(1).max(2000).describe("What you need the person to decide."),
  context: z.string().trim().max(4000).optional().describe("What you tried and why you are stuck."),
  choices: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
  urgency: z.enum(["normal", "urgent"]).default("normal"),
});
export type AskPersonInput = z.infer<typeof AskPersonInputSchema>;

export interface EscalationTarget {
  /** The owner's own conversation for this bot; host-resolved, never model-supplied. */
  conversationId: string;
  ownerVisible: boolean;
}

export interface NeedsInputRequest {
  agentId: string;
  conversationId: string;
  question: string;
  context?: string;
  choices?: string[];
  urgency: "normal" | "urgent";
}

export type EscalationOutcome =
  | { outcome: "escalated"; escalationId: string; conversationId: string }
  | { outcome: "escalation_failed"; code: EscalationFailureCode };

export interface EscalationPorts {
  /** Current full-owner authorization for this bot. */
  authorize(callerAgentId: string): Promise<boolean>;
  /** Resolves the bot's own owner-visible conversation, or null. */
  resolveTarget(callerAgentId: string): Promise<EscalationTarget | null>;
  /**
   * Marks the conversation as needing input through the existing notification/Activity
   * owners and returns an escalation id. Must not create new UI or contact external parties.
   */
  raiseNeedsInput(request: NeedsInputRequest): Promise<{ escalationId: string }>;
  /** Durable outcome record (escalated / escalation_failed). Failures here are swallowed. */
  record(entry: { agentId: string; at: number; outcome: EscalationOutcome }): Promise<void>;
  now(): number;
}

/**
 * The question, context and choices reach the owner as a visible notice. A model that echoes its
 * recalled memory block into them would show memory as if it were the bot's own words, so the
 * fence is removed first. Text that was only memory becomes no text: an empty question cannot be
 * raised and the context is dropped, with no fallback to another copy of the same content.
 */
function fenceFreeInput(input: AskPersonInput): AskPersonInput {
  const question = stripMemoryContext(input.question);
  const context = input.context === undefined ? undefined : stripMemoryContext(input.context);
  const choices = input.choices
    ?.map((choice) => stripMemoryContext(choice))
    .filter((choice) => choice.length > 0);
  return {
    ...input,
    question,
    context: context ? context : undefined,
    choices: choices && choices.length > 0 ? choices : undefined,
  };
}

export class BotEscalationService {
  constructor(private readonly ports: EscalationPorts) {}

  /** Invalid input throws (schema); every runtime failure returns `escalation_failed`. */
  async askPerson(callerAgentId: string, raw: unknown): Promise<EscalationOutcome> {
    const input = fenceFreeInput(AskPersonInputSchema.parse(raw));
    const outcome = await this.attempt(callerAgentId, input);
    try {
      await this.ports.record({ agentId: callerAgentId, at: this.ports.now(), outcome });
    } catch {
      // The outcome still reaches the bot; a record failure must not hide a raised escalation.
    }
    return outcome;
  }

  private async attempt(callerAgentId: string, input: AskPersonInput): Promise<EscalationOutcome> {
    const fail = (code: EscalationFailureCode): EscalationOutcome => ({
      outcome: "escalation_failed",
      code,
    });
    try {
      if (!(await this.ports.authorize(callerAgentId))) return fail("ESCALATION_DENIED");
      if (input.question.length === 0) return fail("ESCALATION_RAISE_FAILED");
      const target = await this.ports.resolveTarget(callerAgentId);
      if (!target) return fail("ESCALATION_NO_CONVERSATION");
      if (!target.ownerVisible) return fail("ESCALATION_NOT_OWNER_VISIBLE");
      const { escalationId } = await this.ports.raiseNeedsInput({
        agentId: callerAgentId,
        conversationId: target.conversationId,
        question: input.question,
        context: input.context,
        choices: input.choices,
        urgency: input.urgency,
      });
      return { outcome: "escalated", escalationId, conversationId: target.conversationId };
    } catch {
      return fail("ESCALATION_RAISE_FAILED");
    }
  }
}
