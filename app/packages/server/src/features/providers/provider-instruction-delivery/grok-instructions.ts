// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  PrepareProviderInstructions,
  PreparedProviderInstructions,
} from "./copilot-instructions.js";
import { providerInstructionDelivery } from "./report.js";

/**
 * Grok Build's documented ACP session `_meta.rules` field appends text to its
 * own system prompt. Only a known native `grok agent ... stdio` launch is
 * eligible: arbitrary wrappers keep their existing unsupported behavior.
 * The rules travel in the session/new, session/load and session/resume ACP
 * request, never as a user prompt or a workspace file.
 */
export function prepareGrokInstructions(options: {
  commandIsNative: boolean;
}): PrepareProviderInstructions {
  return async (input): Promise<PreparedProviderInstructions> => {
    if (!options.commandIsNative) {
      return {
        env: {},
        report: providerInstructionDelivery(
          "unsupported",
          "PROVIDER_INSTRUCTIONS_COMMAND_UNQUALIFIED",
        ),
        async dispose() {},
      };
    }
    const content = [input.systemPrompt, input.daemonAppendSystemPrompt]
      .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
      .join("\n\n");
    if (!content) {
      return {
        env: {},
        report: providerInstructionDelivery("unsupported", "PROVIDER_INSTRUCTIONS_UNSUPPORTED"),
        async dispose() {},
      };
    }
    return {
      env: {},
      sessionMeta: { rules: content },
      report: providerInstructionDelivery("native-session-meta"),
      async dispose() {},
    };
  };
}
