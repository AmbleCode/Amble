import { z } from "zod";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { botsToolLeaf, unwrapBotsToolResult } from "./model";

export const isBotsInstructionsTool = (name: string) =>
  botsToolLeaf(name) === "suggest_instructions";

const SuggestionSchema = z.object({
  kind: z.literal("instructions_suggestion"),
  instructions: z.string().min(1).max(16_000),
  reason: z.string().max(500),
});

export type BotsInstructionsSuggestion = z.infer<typeof SuggestionSchema>;

/** The new instructions a `suggest_instructions` call put forward. */
export function botsInstructionsSuggestion(call: {
  toolName: string;
  status: string;
  detail?: ToolCallDetail;
}): BotsInstructionsSuggestion | null {
  if (!isBotsInstructionsTool(call.toolName) || call.status !== "completed") return null;
  if (call.detail?.type !== "unknown") return null;
  const parsed = SuggestionSchema.safeParse(unwrapBotsToolResult(call.detail.output));
  return parsed.success ? parsed.data : null;
}
