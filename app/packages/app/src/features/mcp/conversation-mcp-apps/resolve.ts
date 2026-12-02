import type { AgentToolCallData } from "@/types/stream";
import type { McpAppDocument } from "@getpaseo/protocol/mcp-apps";
import type { ToolDiagnosticReview } from "@getpaseo/protocol/tool-connection-diagnostics";

export interface ConversationMcpResult {
  provider: string;
  server: string;
  tool: string;
  callId: string;
  resourceUri?: string;
  result: { content: { type: "text"; text: string }[]; structuredContent?: unknown };
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
export function hasNativeCodexMcpOrigin(data: AgentToolCallData): boolean {
  return record(data.metadata?.nativeMcp)?.origin === "codex-mcpToolCall";
}

/** Unsupported connections show UI guidance only when the result actually advertises a UI. */
export function hasConversationMcpUi(data: AgentToolCallData): boolean {
  if (data.detail.type !== "unknown") return false;
  const output = record(data.detail.output);
  const uri = record(record(output?._meta)?.ui)?.resourceUri;
  return (
    output?.isError !== true &&
    typeof uri === "string" &&
    uri.startsWith("ui://") &&
    uri.length <= 2048
  );
}

/** Identity is supplied only by the native Codex MCP item mapper, never tool HTML/name parsing. */
function nativeIdentity(data: AgentToolCallData): { server: string; tool: string } | null {
  const source = record(data.metadata?.nativeMcp);
  if (
    typeof data.provider !== "string" ||
    !data.provider ||
    data.provider.length > 100 ||
    data.status !== "completed" ||
    data.error ||
    data.detail.type !== "unknown" ||
    source?.origin !== "codex-mcpToolCall" ||
    typeof source.server !== "string" ||
    !source.server ||
    source.server.length > 256 ||
    typeof source.tool !== "string" ||
    !source.tool ||
    source.tool.length > 256 ||
    source.callId !== data.callId
  )
    return null;
  return { server: source.server, tool: source.tool };
}
export function conversationMcpResult(data: AgentToolCallData): ConversationMcpResult | null {
  const source = nativeIdentity(data);
  if (!source || data.detail.type !== "unknown") return null;
  const output = record(data.detail.output);
  if (!output || output.isError === true) return null;
  const ui = record(record(output._meta)?.ui);
  if (
    ui?.resourceUri !== undefined &&
    (typeof ui.resourceUri !== "string" ||
      !ui.resourceUri.startsWith("ui://") ||
      ui.resourceUri.length > 2048)
  )
    return null;
  if (Array.isArray(output.content) && output.content.length > 32) return null;
  const content = Array.isArray(output.content)
    ? output.content.flatMap((item) => {
        const block = record(item);
        return block?.type === "text" && typeof block.text === "string"
          ? [{ type: "text" as const, text: block.text }]
          : [];
      })
    : [];
  const result = {
    content,
    ...(record(output.structuredContent) ? { structuredContent: output.structuredContent } : {}),
  };
  try {
    if (new TextEncoder().encode(JSON.stringify(result)).length > 32768) return null;
  } catch {
    return null;
  }
  return {
    provider: data.provider,
    server: source.server,
    tool: source.tool,
    callId: data.callId,
    ...(typeof ui?.resourceUri === "string" ? { resourceUri: ui.resourceUri } : {}),
    result,
  };
}

export function verifyConversationDocument(
  document: McpAppDocument,
  source: ConversationMcpResult,
  resourceUri: string,
): boolean {
  return (
    document.serverName === source.server &&
    document.toolName === source.tool &&
    document.resourceUri === resourceUri &&
    document.mimeType === "text/html;profile=mcp-app" &&
    document.provenance === "tools/list → resources/read"
  );
}

/** The host launch owner compares captured private config; SDK reachability is not native auth. */
export function verifyConversationLaunch(
  review: ToolDiagnosticReview,
  source: ConversationMcpResult,
  agentId: string,
  revision?: string,
): boolean {
  return (
    review.serverName === source.server &&
    review.transport === "http" &&
    review.provenance === "saved-host-registry" &&
    !!review.revision &&
    (revision === undefined || revision === review.revision) &&
    review.launch?.agentId === agentId &&
    review.launch.provider === source.provider &&
    (review.launch.nativeMcpAdapter === "codex" ||
      (source.provider === "codex" && review.launch.nativeMcpAdapter === undefined)) &&
    review.launch.status === "matches" &&
    review.launch.authentication === "not-established-by-sdk-probe"
  );
}
