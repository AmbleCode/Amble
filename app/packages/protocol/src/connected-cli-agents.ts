import { z } from "zod";
import { CONNECTED_CLI_TERMINAL_ORIGINS } from "./amble-wire-names.js";

const requestId = z.string().min(1);
const scopeId = z.string().min(1).max(200);
const provider = z.string().min(1).max(80);
const discoverableProvider = z.enum(["claude", "codex", "opencode", "pi"]);

/** One executable name or absolute path, never a shell command with arguments. */
export const CliToolCommandSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  // oxlint-disable-next-line no-control-regex -- Reject controls explicitly; outbound AOT does not preserve Unicode regex flags.
  .regex(/^(?!-)(?:[^\s\x00-\x1f\x7f|;&<>"`\\/]+|(?:[A-Za-z]:[\\/]|\/)[^\x00-\x1f\x7f|;&<>"`]+)$/);
export const FindCliToolsRequestSchema = z.object({
  type: z.literal("cli-agents.find-tools.request"),
  requestId,
  command: CliToolCommandSchema.optional(),
});
export const FindCliToolsResponseSchema = z.object({
  type: z.literal("cli-agents.find-tools.response"),
  payload: z.object({
    requestId,
    tools: z
      .array(
        z.object({
          name: z.string().max(80),
          command: CliToolCommandSchema,
          status: z.enum(["found", "not-found", "unknown"]),
        }),
      )
      .max(100),
  }),
});
export type FoundCliTool = z.infer<typeof FindCliToolsResponseSchema>["payload"]["tools"][number];

export const ConnectedCliAgentSchema = z.object({
  id: scopeId,
  origin: z.enum(["discovered-session", ...CONNECTED_CLI_TERMINAL_ORIGINS, "existing-terminal"]),
  provider,
  workspaceId: scopeId,
  projectId: scopeId,
  taskSummary: z.string().max(240),
  connectedAt: z.string().datetime(),
  lastActivityAt: z.string().datetime().nullable(),
  status: z.enum([
    "recent",
    "stale",
    "missing",
    "unavailable",
    "terminal-open",
    "terminal-exited",
    "terminal-missing",
  ]),
  terminalId: scopeId.nullable(),
});
export type ConnectedCliAgent = z.infer<typeof ConnectedCliAgentSchema>;

export const DiscoverCliAgentsRequestSchema = z.object({
  type: z.literal("cli-agents.discover.request"),
  requestId,
  workspaceId: scopeId,
});
export const ConnectCliAgentRequestSchema = z.object({
  type: z.literal("cli-agents.connect.request"),
  requestId,
  workspaceId: scopeId,
  provider: discoverableProvider,
  providerHandleId: scopeId,
  taskSummary: z.string().trim().min(1).max(240),
});
export const StartCliAgentRequestSchema = z.object({
  type: z.literal("cli-agents.start.request"),
  requestId,
  workspaceId: scopeId,
  profileId: scopeId,
  taskSummary: z.string().trim().min(1).max(240),
});
export const AttachCliTerminalRequestSchema = z.object({
  type: z.literal("cli-agents.attach-terminal.request"),
  requestId,
  workspaceId: scopeId,
  terminalId: scopeId,
  taskSummary: z.string().trim().min(1).max(240),
});
export const ListConnectedCliAgentsRequestSchema = z.object({
  type: z.literal("cli-agents.list.request"),
  requestId,
});
export const DisconnectCliAgentRequestSchema = z.object({
  type: z.literal("cli-agents.disconnect.request"),
  requestId,
  id: scopeId,
});

export const DiscoverCliAgentsResponseSchema = z.object({
  type: z.literal("cli-agents.discover.response"),
  payload: z.object({
    requestId,
    sessions: z
      .array(
        z.object({
          provider: discoverableProvider,
          providerHandleId: scopeId,
          title: z.string().nullable(),
          lastActivityAt: z.string().datetime(),
          connected: z.boolean(),
        }),
      )
      .max(200),
    terminals: z
      .array(z.object({ id: scopeId, name: z.string().max(200), connected: z.boolean() }))
      .max(200)
      .optional(),
    providerErrors: z.array(z.object({ provider: z.string(), message: z.string() })),
  }),
});
function entriesResponse<const Type extends string>(type: Type) {
  return z.object({
    type: z.literal(type),
    payload: z.object({ requestId, entries: z.array(ConnectedCliAgentSchema).max(1000) }),
  });
}
export const ListConnectedCliAgentsResponseSchema = entriesResponse("cli-agents.list.response");
export const ConnectCliAgentResponseSchema = entriesResponse("cli-agents.connect.response");
export const StartCliAgentResponseSchema = entriesResponse("cli-agents.start.response");
export const AttachCliTerminalResponseSchema = entriesResponse(
  "cli-agents.attach-terminal.response",
);
export const DisconnectCliAgentResponseSchema = entriesResponse("cli-agents.disconnect.response");
