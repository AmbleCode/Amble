// Work on this computer (#16): the laptop's desktop app offers itself to a paired computer's
// host over the connection it already holds. The host routes an agent's typed file or command
// request to that connection; the laptop decides and runs it. Every message is additive and
// gated by features.crossHostComputer.
import { z } from "zod";

const id = z.string().min(1).max(500);
const computerId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Use a plain computer identifier");
const label = z.string().trim().min(1).max(120);
const pathValue = z.string().min(1).max(4096);

function withinJsonBound(value: unknown, limit: number): boolean {
  try {
    return JSON.stringify(value).length <= limit;
  } catch {
    return false;
  }
}

export const CROSS_HOST_COMPUTER_CLASSES = ["read", "change", "command"] as const;
export const CrossHostComputerClassSchema = z.enum(CROSS_HOST_COMPUTER_CLASSES);
export type CrossHostComputerClass = z.infer<typeof CrossHostComputerClassSchema>;

export const CROSS_HOST_COMPUTER_MAX_BYTES = 2 * 1024 * 1024;

export const CrossHostComputerOperationSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("read_file"), path: pathValue }),
    z.object({
      kind: z.literal("write_file"),
      path: pathValue,
      content: z.string().max(1_000_000),
    }),
    z.object({
      kind: z.literal("edit_file"),
      path: pathValue,
      oldText: z.string().min(1).max(500_000),
      newText: z.string().max(1_000_000),
    }),
    z.object({ kind: z.literal("list_files"), path: pathValue }),
    z.object({
      kind: z.literal("search_files"),
      path: pathValue,
      query: z.string().min(1).max(500),
      caseSensitive: z.boolean().optional(),
    }),
    z.object({
      kind: z.literal("run_command"),
      command: z.string().min(1).max(100_000),
      cwd: pathValue.optional(),
      timeoutMs: z.number().int().min(1).max(600_000).optional(),
    }),
  ])
  .refine((value) => withinJsonBound(value, CROSS_HOST_COMPUTER_MAX_BYTES), "Operation too large");
export type CrossHostComputerOperation = z.infer<typeof CrossHostComputerOperationSchema>;
export type CrossHostComputerOperationKind = CrossHostComputerOperation["kind"];

export function crossHostComputerClassFor(
  operation: CrossHostComputerOperation,
): CrossHostComputerClass {
  switch (operation.kind) {
    case "read_file":
    case "list_files":
    case "search_files":
      return "read";
    case "write_file":
    case "edit_file":
      return "change";
    case "run_command":
      return "command";
  }
}

export const CrossHostComputerResultStatusSchema = z.enum([
  "ok",
  "denied",
  "unavailable",
  "outcome_unknown",
  "failed",
]);
export type CrossHostComputerResultStatus = z.infer<typeof CrossHostComputerResultStatusSchema>;

export const CrossHostComputerResultSchema = z
  .object({
    status: CrossHostComputerResultStatusSchema,
    output: z.unknown().optional(),
    message: z.string().max(4000).optional(),
  })
  .refine((value) => withinJsonBound(value, CROSS_HOST_COMPUTER_MAX_BYTES), "Result too large");
export type CrossHostComputerResult = z.infer<typeof CrossHostComputerResultSchema>;

export const CrossHostComputerRegisterRequestSchema = z.object({
  type: z.literal("cross.host.computer.register.request"),
  requestId: id,
  computerId,
  label,
  /** This desktop app asks every time when `ownerAgent` is false. */
  asksForOthers: z.boolean().optional(),
});
export const CrossHostComputerRegisterResponseSchema = z.object({
  type: z.literal("cross.host.computer.register.response"),
  payload: z.object({ requestId: id, subscriptionId: id }),
});
export const CrossHostComputerExecuteSchema = z.object({
  type: z.literal("cross.host.computer.execute"),
  payload: z.object({
    subscriptionId: id,
    operationId: id,
    computerId,
    request: CrossHostComputerOperationSchema,
    class: CrossHostComputerClassSchema,
    agentId: id.optional(),
    /**
     * Whether the owner's own agent asks. False for one driven by a shared-chat guest or a limited
     * device. Absent from older hosts, which cannot say.
     */
    ownerAgent: z.boolean().optional(),
  }),
});
export const CrossHostComputerCancelSchema = z.object({
  type: z.literal("cross.host.computer.cancel"),
  payload: z.object({ subscriptionId: id, operationId: id }),
});
export const CrossHostComputerReplySchema = z.object({
  type: z.literal("cross.host.computer.reply"),
  subscriptionId: id,
  operationId: id,
  result: CrossHostComputerResultSchema,
});
export type CrossHostComputerExecute = z.infer<typeof CrossHostComputerExecuteSchema>;
export type CrossHostComputerReply = z.infer<typeof CrossHostComputerReplySchema>;
