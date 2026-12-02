import type { AgentPromptInput } from "../../../server/agent/agent-sdk-types.js";
import type { BotsTurnAdmission } from "../../../server/agent/agent-manager.js";
import type { MessageReactionsService } from "./service.js";

/**
 * Adds the person's waiting reactions to the prompt the provider receives, after the host's own
 * turn admission. The saved conversation keeps the words the person sent. A slash command is left
 * untouched, so its reactions wait for the next ordinary turn. A failure to read them never fails
 * the turn.
 */
export function withReactionNotes(
  admission: BotsTurnAdmission,
  reactions: Pick<MessageReactionsService, "takeTurnNote">,
  warn: (error: unknown, message: string) => void,
): BotsTurnAdmission {
  return {
    assertRunning: (agentId) => admission.assertRunning(agentId),
    async prepare(agentId, runToken, prompt, settled, isCurrent) {
      const prepared = await admission.prepare(agentId, runToken, prompt, settled, isCurrent);
      if (isCommand(prompt)) return prepared;
      let note: string | null = null;
      try {
        note = await reactions.takeTurnNote(agentId, isCurrent);
      } catch (error) {
        warn(error, "Reactions were not added to this turn");
      }
      return note ? appendText(prepared, note) : prepared;
    },
  };
}

function isCommand(prompt: AgentPromptInput): boolean {
  const first =
    typeof prompt === "string" ? prompt : prompt.find((block) => block.type === "text")?.text;
  return first?.trimStart().startsWith("/") === true;
}

function appendText(prompt: AgentPromptInput, text: string): AgentPromptInput {
  return typeof prompt === "string" ? `${prompt}\n\n${text}` : [...prompt, { type: "text", text }];
}
