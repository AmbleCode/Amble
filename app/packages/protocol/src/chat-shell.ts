import { z } from "zod";

// COMPAT(chatShell): added in Amble 0.2.7. A host without the flag is never sent the request, so
// `!command` stays an ordinary message there. Retain the gate until the host floor includes it.

export const CHAT_SHELL_MAX_COMMAND_CHARS = 8_000;

export const ChatShellRunRequestSchema = z.object({
  type: z.literal("agent.shell.run.request"),
  requestId: z.string(),
  /** The chat whose folder the command runs in. The host picks the folder, never the client. */
  agentId: z.string().min(1),
  command: z.string().min(1).max(CHAT_SHELL_MAX_COMMAND_CHARS),
});

const responsePayload = z.object({
  requestId: z.string(),
  agentId: z.string(),
  /** stdout and stderr together; the end of it when `truncated`. */
  output: z.string(),
  /** Null when the command was ended or never started. */
  exitCode: z.number().int().nullable(),
  truncated: z.boolean(),
  timedOut: z.boolean(),
  error: z.string().nullable(),
});

// A named schema type keeps the host's outbound message union serializable (TS7056).
export interface ChatShellRunResponseSchemaType extends z.ZodObject<
  { type: z.ZodLiteral<"agent.shell.run.response">; payload: typeof responsePayload },
  z.core.$strip
> {}
export const ChatShellRunResponseSchema: ChatShellRunResponseSchemaType = z.object({
  type: z.literal("agent.shell.run.response"),
  payload: responsePayload,
});

export type ChatShellRunResult = Omit<z.infer<typeof responsePayload>, "requestId" | "agentId">;
