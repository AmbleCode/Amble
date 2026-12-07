import { z } from "zod";
import type { AgentWorkflowAccess } from "../../agent-session/agent-workflow-discovery/index.js";
import type { PaseoToolDefinition, PaseoToolResult } from "../../../server/agent/tools/types.js";

export interface AgentExtension {
  id: string;
  generation: string;
  actions: Array<{
    method: string;
    title: string;
    description: string;
    inputSchema: Record<string, unknown>;
  }>;
}
export interface AgentExtensionToolPort {
  resolveAccess(agentId: string): Promise<AgentWorkflowAccess | null>;
  list(): AgentExtension[];
  current(id: string, generation: string): boolean;
  invoke(id: string, action: string, generation: string, input: unknown): Promise<unknown>;
  /** Host-side log only. The reason never reaches the agent (it stays a bare denial). */
  diagnose?(info: { agentId?: string; operation: string; reason: string }): void;
}
type DenialReason =
  | "no_caller_agent"
  | "aborted"
  | "access_unresolved"
  | "access_mismatch"
  | "authorize_denied"
  | "revoked_after_run";
class ExtensionToolDenied extends Error {
  constructor(readonly reason: DenialReason) {
    super("EXTENSION_TOOL_DENIED");
  }
}
type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

/**
 * Names only the fields a schema validation rejected (never values, which may be private).
 * Returns null when the failure is not a validation error.
 */
function invalidArgumentFields(error: unknown): string[] | null {
  let issues: unknown;
  if (error instanceof z.ZodError) issues = error.issues;
  else if (error instanceof Error && /^\s*\[\s*\{/u.test(error.message)) {
    try {
      issues = JSON.parse(error.message);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const fields = new Set<string>();
  for (const issue of issues) {
    const path = (issue as { path?: unknown } | null)?.path;
    if (!Array.isArray(path)) return null;
    const name = path
      .filter((part) => typeof part === "string" || typeof part === "number")
      .join(".");
    const keys = (issue as { keys?: unknown }).keys;
    const named = Array.isArray(keys)
      ? keys.map((key) => [name, String(key)].filter(Boolean).join("."))
      : [name];
    for (const field of named) if (/^[\w.$-]{1,80}$/u.test(field)) fields.add(field);
  }
  return [...fields].slice(0, 8);
}

/** Always-present generic tools discover the live plugin runtime on each call. */
export function registerAgentExtensionToolsInScope(
  scope: { callerAgentId?: string; agentSchemas: boolean; voiceOnly?: boolean },
  port: AgentExtensionToolPort | undefined,
  register: Register,
): void {
  if ((!scope.callerAgentId && !scope.agentSchemas) || scope.voiceOnly || !port) return;
  const listSchema = z.strictObject({
    query: z.string().max(200).optional(),
    extensionId: z.string().min(1).max(200).optional(),
    offset: z.number().int().min(0).max(100_000).default(0),
    limit: z.number().int().min(1).max(10).default(10),
  });
  const callSchema = z.strictObject({
    extensionId: z.string().min(1).max(200),
    action: z.string().min(1).max(128),
    generation: z.string().min(1).max(200),
    arguments: z.record(z.string(), z.unknown()),
  });
  for (const operation of ["list_extensions", "call_extension"] as const) {
    register(
      operation,
      {
        title:
          operation === "list_extensions"
            ? "Discover installed extension tools"
            : "Call an extension tool",
        description:
          operation === "list_extensions"
            ? "Discover enabled Amble extensions in your current workspace. Use this for video editing and other installed app tools before choosing another service. Lists summaries; supply extensionId to page its full action schemas and generation token. offset/limit page extensions or that extension's actions. The UI uses the same handlers; no separate AI editor or MCP setup is needed."
            : "Call an explicitly advertised operation from list_extensions in your current workspace. Pass its latest generation and exact arguments. Amble binds project/workspace and keeps existing owner authorization. Inspect state after an uncertain mutation before retrying. Disabled, removed or reloaded extensions cannot use an old generation.",
        inputSchema: operation === "list_extensions" ? listSchema : callSchema,
      },
      async (input, context) => {
        try {
          const agentId = scope.callerAgentId;
          if (!agentId) throw new ExtensionToolDenied("no_caller_agent");
          if (context.signal?.aborted) throw new ExtensionToolDenied("aborted");
          const access = await port.resolveAccess(agentId);
          if (!access) throw new ExtensionToolDenied("access_unresolved");
          if (access.agentId !== agentId || !access.current)
            throw new ExtensionToolDenied("access_mismatch");
          const current = () => !context.signal?.aborted && access.current?.("extension") === true;
          const authorize = async () =>
            current() && (await access.authorize("extension")) && current();
          if (!(await authorize())) throw new ExtensionToolDenied("authorize_denied");
          let output: unknown;
          let extensionCurrent = () => true;
          if (operation === "list_extensions") {
            const { query, extensionId, offset, limit } = listSchema.parse(input);
            const needle = query?.trim().toLowerCase();
            const extensions = port
              .list()
              .filter(
                (extension) =>
                  (!extensionId || extension.id === extensionId) &&
                  (!needle ||
                    extension.id.toLowerCase().includes(needle) ||
                    extension.actions.some((action) =>
                      `${action.method} ${action.title} ${action.description}`
                        .toLowerCase()
                        .includes(needle),
                    )),
              );
            const selected = extensionId ? extensions : extensions.slice(offset, offset + limit);
            extensionCurrent = () =>
              selected.every((extension) => port.current(extension.id, extension.generation));
            const actionsFor = (extension: AgentExtension) =>
              extensionId && needle
                ? extension.actions.filter((action) =>
                    `${action.method} ${action.title} ${action.description}`
                      .toLowerCase()
                      .includes(needle),
                  )
                : extension.actions;
            const total =
              extensionId && selected[0] ? actionsFor(selected[0]).length : extensions.length;
            output = {
              extensions: selected.map((extension) => ({
                id: extension.id,
                generation: extension.generation,
                actionCount: extension.actions.length,
                actions: extensionId
                  ? actionsFor(extension).slice(offset, offset + limit)
                  : extension.actions
                      .slice(0, 5)
                      .map(({ method, title, description }) => ({ method, title, description })),
              })),
              paging: extensionId ? "actions" : "extensions",
              total,
              nextOffset: offset + limit < total ? offset + limit : null,
            };
          } else {
            const call = callSchema.parse(input);
            if (
              Object.hasOwn(call.arguments, "projectId") ||
              Object.hasOwn(call.arguments, "workspaceId")
            )
              throw new Error("EXTENSION_TOOL_SCOPE_DENIED");
            extensionCurrent = () => port.current(call.extensionId, call.generation);
            if (!extensionCurrent() || !(await authorize()))
              throw new Error("EXTENSION_TOOL_UNAVAILABLE");
            const value = await port.invoke(call.extensionId, call.action, call.generation, {
              ...call.arguments,
              projectId: access.projectId,
              workspaceId: access.workspaceId,
            });
            output = { extensionId: call.extensionId, action: call.action, result: value };
          }
          if (!extensionCurrent() || !(await authorize()))
            throw new ExtensionToolDenied("revoked_after_run");
          const text = JSON.stringify(output);
          if (text === undefined || Buffer.byteLength(text, "utf8") > 1_048_576)
            throw new Error("EXTENSION_TOOL_OUTPUT_LIMIT");
          const result: PaseoToolResult = {
            content: [{ type: "text", text }],
            structuredContent: output,
          };
          context.retainOutputGuard?.(result, () => {
            if (!current() || !extensionCurrent()) throw new Error("EXTENSION_TOOL_DENIED");
          });
          return result;
        } catch (error) {
          if (error instanceof ExtensionToolDenied) {
            try {
              port.diagnose?.({ agentId: scope.callerAgentId, operation, reason: error.reason });
            } catch {
              // Diagnostics must never change the agent-visible result.
            }
          }
          // Extension failures may contain source paths or service credentials. Only a bare
          // leading CODE_LIKE_TOKEN is surfaced (e.g. a revision conflict), never message text.
          const code =
            error instanceof Error
              ? /^(?:EXTENSION_TOOL|[A-Z][A-Z0-9]{1,15})(?:_[A-Z0-9]{1,24}){1,5}(?=$|[:\s])/.exec(
                  error.message,
                )?.[0]
              : undefined;
          const invalid = invalidArgumentFields(error);
          if (invalid) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: `EXTENSION_TOOL_INVALID_ARGUMENTS: ${invalid.length ? `check ${invalid.join(", ")}` : "check the arguments"} against the action's schema from list_extensions, then retry.`,
                },
              ],
            };
          }
          const prefix =
            code && code !== "EXTENSION_TOOL_UNAVAILABLE"
              ? `EXTENSION_TOOL_UNAVAILABLE (${code}): `
              : "EXTENSION_TOOL_UNAVAILABLE: ";
          const advice =
            "Check current owner access and enabled extension tools. Discover current actions and inspect state before retrying an uncertain edit.";
          return { isError: true, content: [{ type: "text", text: `${prefix}${advice}` }] };
        }
      },
    );
  }
}
