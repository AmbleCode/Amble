import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  ToolDiagnosticsReviewRequestSchema,
  ToolDiagnosticsProbeRequestSchema,
  ToolDiagnosticsSchemaRequestSchema,
  ToolDiagnosticsCancelRequestSchema,
  ToolDiagnosticsNativeRequestSchema,
} from "@getpaseo/protocol/tool-connection-diagnostics";
import type { ToolDiagnosticsDependencies } from "./types.js";
import { createToolDiagnosticsService, ToolDiagnosticsError } from "./service.js";
import { createNativeMcpHealth } from "./native.js";

export function createToolDiagnosticsSessionHandler(
  deps: ToolDiagnosticsDependencies & { emit(message: SessionOutboundMessage): void },
) {
  let retired = false;
  let native = createNativeMcpHealth(deps);
  let service = createToolDiagnosticsService({
    ...deps,
    allowed: () => !retired && deps.allowed(),
  });
  const operations = new Map<string, { controller: AbortController; source?: object }>();
  const allowed = (signal?: AbortSignal) => {
    if (retired || signal?.aborted || !deps.allowed())
      throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_DENIED");
  };
  async function handle(msg: SessionInboundMessage, source?: object, signal?: AbortSignal) {
    if (!msg.type.startsWith("tool.diagnostics.")) return;
    try {
      // Owner authority before feature parsing, registry lookup and network.
      allowed(signal);
      if (msg.type === "tool.diagnostics.cancel.request") {
        const parsed = ToolDiagnosticsCancelRequestSchema.parse(msg);
        const operation = operations.get(parsed.operationId);
        if (operation && operation.source !== source)
          throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_DENIED");
        operation?.controller.abort();
        deps.emit({
          type: "tool.diagnostics.cancel.response",
          payload: { requestId: parsed.requestId },
        });
        return;
      }
      if (
        msg.type !== "tool.diagnostics.review.request" &&
        msg.type !== "tool.diagnostics.probe.request" &&
        msg.type !== "tool.diagnostics.schema.request" &&
        msg.type !== "tool.diagnostics.native.request"
      )
        return;
      if (operations.size >= 4 || operations.has(msg.operationId))
        throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_LIMIT");
      const controller = new AbortController();
      const combined = AbortSignal.any([controller.signal, ...(signal ? [signal] : [])]);
      operations.set(msg.operationId, { controller, source });
      try {
        const reply =
          msg.type === "tool.diagnostics.native.request"
            ? {
                type: "tool.diagnostics.native.response" as const,
                payload: {
                  requestId: msg.requestId,
                  report: await native.execute(
                    ToolDiagnosticsNativeRequestSchema.parse(msg),
                    source,
                    combined,
                  ),
                },
              }
            : await response(msg, combined);
        allowed(combined);
        deps.emit(reply);
      } finally {
        operations.delete(msg.operationId);
      }
    } catch (error) {
      const code = error instanceof ToolDiagnosticsError ? error.code : "TOOL_DIAGNOSTICS_UNKNOWN";
      if ("requestId" in msg && typeof msg.requestId === "string")
        deps.emit({
          type: "rpc_error",
          payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
        });
    }
  }
  async function response(
    msg: Extract<
      SessionInboundMessage,
      {
        type:
          | "tool.diagnostics.review.request"
          | "tool.diagnostics.probe.request"
          | "tool.diagnostics.schema.request";
      }
    >,
    signal: AbortSignal,
  ): Promise<SessionOutboundMessage> {
    if (msg.type === "tool.diagnostics.review.request") {
      const input = ToolDiagnosticsReviewRequestSchema.parse(msg);
      return {
        type: "tool.diagnostics.review.response",
        payload: {
          requestId: input.requestId,
          review: service.review(input.serverName, input.agentId),
        },
      };
    }
    if (msg.type === "tool.diagnostics.probe.request") {
      const input = ToolDiagnosticsProbeRequestSchema.parse(msg);
      return {
        type: "tool.diagnostics.probe.response",
        payload: {
          requestId: input.requestId,
          report: await service.probe(input.serverName, input.revision, input.reviewed, signal),
        },
      };
    }
    const input = ToolDiagnosticsSchemaRequestSchema.parse(msg);
    return {
      type: "tool.diagnostics.schema.response",
      payload: {
        requestId: input.requestId,
        document: service.schema(input.serverName, input.revision, input.probeId, input.toolName),
      },
    };
  }
  function invalidate() {
    native.dispose();
    service.dispose();
    for (const operation of operations.values()) operation.controller.abort();
    if (!retired) {
      native = createNativeMcpHealth(deps);
      service = createToolDiagnosticsService({
        ...deps,
        allowed: () => !retired && deps.allowed(),
      });
      if (deps.allowed())
        deps.emit({ type: "tool.diagnostics.invalidated", payload: { reason: "scope-changed" } });
    }
  }
  function allowsOutput(message: SessionOutboundMessage) {
    if (!deps.allowed() || retired) return false;
    if (message.type === "tool.diagnostics.native.response")
      return native.current(message.payload.report);
    if (message.type === "tool.diagnostics.review.response") {
      const review = message.payload.review;
      if (!service.current(review.serverName, review.revision)) return false;
      try {
        return (
          JSON.stringify(service.review(review.serverName, review.launch?.agentId)) ===
          JSON.stringify(review)
        );
      } catch {
        return false;
      }
    }
    if (message.type === "tool.diagnostics.probe.response")
      return service.current(message.payload.report.serverName, message.payload.report.revision);
    if (message.type === "tool.diagnostics.schema.response") {
      const document = message.payload.document;
      try {
        return (
          JSON.stringify(
            service.schema(
              document.serverName,
              document.revision,
              document.probeId,
              document.toolName,
            ),
          ) === JSON.stringify(document)
        );
      } catch {
        return false;
      }
    }
    return true;
  }
  return {
    /** Explicit read of the already selected native connection; no reconnect or probe. */
    async inspectNative(input: { agentId: string; serverName: string }, signal: AbortSignal) {
      allowed(signal);
      const report = await native.execute({ ...input, action: "status" }, undefined, signal);
      const assertCurrent = () => {
        allowed(signal);
        if (!native.current(report)) throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_CHANGED");
      };
      assertCurrent();
      return { report, assertCurrent };
    },
    handle,
    invalidate,
    allowsOutput,
    consumeNativeReply(message: SessionOutboundMessage) {
      return (
        message.type !== "tool.diagnostics.native.response" ||
        native.current(message.payload.report, true)
      );
    },
    dispose() {
      retired = true;
      invalidate();
    },
  };
}
