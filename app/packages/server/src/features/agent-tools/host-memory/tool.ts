import { z } from "zod";
import type { AgentMemoryOperation } from "@getpaseo/protocol/agent-memory";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import { HostMemoryError, type HostMemory } from "./store.js";

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

const operation = {
  action: z.enum(["add", "patch", "remove"]),
  content: z.string().max(4000).optional().describe("New text for add, replacement for patch."),
  old_text: z
    .string()
    .max(4000)
    .optional()
    .describe("Text identifying exactly one entry, for patch and remove."),
};

const InputSchema = z.object({
  target: z.enum(["memory", "user"]).describe('"user" is about the person; "memory" the rest.'),
  action: operation.action.optional(),
  content: operation.content,
  old_text: operation.old_text,
  operations: z
    .array(z.object(operation))
    .max(20)
    .optional()
    .describe("Several changes applied together; the size limit is checked on the result."),
});

export function registerHostMemoryTool(
  register: Register,
  /** The memory the caller may write, or null when this chat has none. */
  memoryFor: () => Promise<HostMemory | null>,
): void {
  register(
    "memory",
    {
      title: "Memory",
      description:
        "Save, change or remove an entry in this computer's persistent memory, read by later chats. Entries are already in your instructions, so there is no read action.",
      inputSchema: InputSchema,
    },
    async (raw) => {
      try {
        const memory = await memoryFor();
        if (!memory) throw new HostMemoryError("Memory is not available in this chat.");
        const input = InputSchema.parse(raw);
        const requested =
          input.operations ?? (input.action ? [{ ...input, action: input.action }] : []);
        const operations: AgentMemoryOperation[] = requested.map((row) => ({
          action: row.action,
          content: row.content,
          oldText: row.old_text,
        }));
        const result = await memory.agentWrite(input.target, operations);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        };
      } catch (error) {
        const text = error instanceof HostMemoryError ? error.message : "Memory is unavailable.";
        return {
          content: [{ type: "text", text }],
          structuredContent: { error: text },
          isError: true,
        };
      }
    },
  );
}
