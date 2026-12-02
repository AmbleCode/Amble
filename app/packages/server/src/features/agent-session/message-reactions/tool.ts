import { z } from "zod";
import { MESSAGE_REACTION_EMOJI } from "@getpaseo/protocol/message-reactions";
import type { PaseoToolConfig, PaseoToolResult } from "../../../server/agent/tools/types.js";
import { MessageReactionError, type MessageReactionsService } from "./service.js";

export const REACT_TO_MESSAGE_TOOL = "react_to_message";

export interface MessageReactionToolBinding {
  name: typeof REACT_TO_MESSAGE_TOOL;
  config: PaseoToolConfig;
  handler: (input: unknown) => Promise<PaseoToolResult>;
}

const INPUT = z.object({
  emoji: z.enum(MESSAGE_REACTION_EMOJI).optional().describe("The reaction to show."),
  remove: z.boolean().optional().describe("Take your reaction back instead."),
});

/** The agent reacting back. It can only reach the caller's own conversation. */
export function createMessageReactionToolBinding(params: {
  service: Pick<MessageReactionsService, "setByAgent">;
  callerAgentId: string;
}): MessageReactionToolBinding {
  return {
    name: REACT_TO_MESSAGE_TOOL,
    config: {
      title: "React to the person's message",
      description:
        "Adds one emoji reaction to the latest message the person sent you in this conversation, shown on that message. Use it rarely, when a reaction says enough. It is not a reply and sends nothing else. `remove: true` takes your reaction back.",
      inputSchema: INPUT,
    },
    handler: async (input: unknown) => {
      const parsed = INPUT.safeParse(input);
      if (!parsed.success || (!parsed.data.remove && !parsed.data.emoji)) {
        return refused(
          "MESSAGE_REACTION_INVALID",
          `Give one of ${MESSAGE_REACTION_EMOJI.join(" ")}, or remove: true.`,
        );
      }
      try {
        await params.service.setByAgent(
          params.callerAgentId,
          parsed.data.remove ? null : (parsed.data.emoji ?? null),
        );
      } catch (error) {
        if (!(error instanceof MessageReactionError)) throw error;
        return refused(error.code, "There is no message from the person to react to.");
      }
      return {
        content: [
          { type: "text", text: parsed.data.remove ? "Reaction removed." : "Reaction added." },
        ],
        structuredContent: { ok: true },
      };
    },
  };
}

function refused(code: string, message: string): PaseoToolResult {
  return { content: [{ type: "text", text: message }], isError: true, structuredContent: { code } };
}
