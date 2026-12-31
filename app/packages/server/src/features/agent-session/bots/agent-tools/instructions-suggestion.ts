import { z } from "zod";

/**
 * `suggest_instructions`. A Bot may suggest new standing instructions for itself; the person reads
 * them on a card and decides. Like the check-in offer it only draws a card: the host keeps nothing
 * and changes nothing, and the Bot's instructions live on the person's device.
 *
 * The idea follows paseo-bots' proposal cards (MIT, Copyright (c) 2026 Ondrej Rehacek; full
 * notice: legal/licenses/paseo-bots-MIT.txt). Amble never applies one on its own.
 */
export const INSTRUCTIONS_SUGGESTION_TOOL = "suggest_instructions";

export const InstructionsSuggestionInputSchema = z.strictObject({
  instructions: z
    .string()
    .trim()
    .min(1)
    .max(16_000)
    .describe("The whole new instructions, replacing the current ones."),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe("One or two sentences on what changes and why."),
});

export function suggestInstructions(raw: unknown) {
  const input = InstructionsSuggestionInputSchema.parse(raw);
  return { kind: "instructions_suggestion" as const, ...input };
}
