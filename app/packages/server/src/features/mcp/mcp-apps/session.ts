import { createHash } from "node:crypto";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { createMcpAppsService, McpAppsError } from "./service.js";

export function createMcpAppsSessionHandler(deps: {
  sessionId: string;
  allowed(): boolean;
  server(name: string): McpServerConfig | undefined;
  emit(message: SessionOutboundMessage): void;
}) {
  let retired = false;
  const makeService = () =>
    createMcpAppsService({
      authorize: (scope) =>
        !retired &&
        scope.kind === "host-registry" &&
        scope.sessionId === deps.sessionId &&
        deps.allowed(),
      resolveServer: (_scope, name) => {
        const config = deps.server(name);
        if (!config) return undefined;
        const revision = createHash("sha256").update(JSON.stringify(config)).digest("hex");
        return config.type === "stdio" ? { type: config.type, revision } : { ...config, revision };
      },
    });
  let service = makeService();
  const operations = new Map<string, { controller: AbortController; source?: object }>();
  function assertAllowed(signal?: AbortSignal) {
    if (retired || !deps.allowed() || signal?.aborted) throw new McpAppsError("MCP_APPS_DENIED");
  }
  async function handle(msg: SessionInboundMessage, source?: object, signal?: AbortSignal) {
    if (
      msg.type !== "mcp.apps.list.request" &&
      msg.type !== "mcp.apps.read.request" &&
      msg.type !== "mcp.apps.cancel.request"
    )
      return;
    try {
      assertAllowed(signal);
      if (msg.type === "mcp.apps.cancel.request") {
        const operation = operations.get(msg.operationId);
        if (operation && operation.source !== source) throw new McpAppsError("MCP_APPS_DENIED");
        operation?.controller.abort();
        deps.emit({ type: "mcp.apps.cancel.response", payload: { requestId: msg.requestId } });
        return;
      }
      if (operations.size >= 4 || operations.has(msg.operationId))
        throw new McpAppsError("MCP_APPS_LIMIT");
      const controller = new AbortController();
      operations.set(msg.operationId, { controller, source });
      const combined = AbortSignal.any([controller.signal, ...(signal ? [signal] : [])]);
      const scope = { kind: "host-registry" as const, sessionId: deps.sessionId };
      try {
        const message: SessionOutboundMessage =
          msg.type === "mcp.apps.list.request"
            ? {
                type: "mcp.apps.list.response",
                payload: {
                  requestId: msg.requestId,
                  declarations: await service.list(scope, msg.serverName, combined),
                },
              }
            : {
                type: "mcp.apps.read.response",
                payload: {
                  requestId: msg.requestId,
                  document: await service.read(
                    scope,
                    msg.serverName,
                    msg.toolName,
                    msg.resourceUri,
                    combined,
                  ),
                },
              };
        assertAllowed(combined);
        deps.emit(message);
      } finally {
        operations.delete(msg.operationId);
      }
    } catch (error) {
      ((globalThis as any).__mcpDiag ??= []).push({ t: Date.now(), type: msg.type, retired, allowed: deps.allowed(), aborted: signal?.aborted, stack: error instanceof Error ? error.stack : String(error) });
      const code = error instanceof McpAppsError ? error.code : "MCP_APPS_CONNECTION";
      deps.emit({
        type: "rpc_error",
        payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
      });
    }
  }
  const invalidate = () => {
    service.dispose();
    for (const operation of operations.values()) operation.controller.abort();
    if (!retired) {
      service = makeService();
      if (deps.allowed())
        deps.emit({ type: "mcp.apps.invalidated", payload: { reason: "scope-changed" } });
    }
  };
  return {
    handle(msg: SessionInboundMessage, source?: object, signal?: AbortSignal) {
      return msg.type.startsWith("mcp.apps.") ? handle(msg, source, signal) : undefined;
    },
    invalidate,
    dispose() {
      retired = true;
      invalidate();
    },
  };
}
