import { getPaseoToolLeafName } from "@getpaseo/protocol/tool-name-normalization";
import type { StreamItem } from "@/types/stream";

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function json(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function result(value: unknown): Record<string, unknown> | null {
  const output = record(json(value));
  if (!output || output.isError === true) return null;
  if (output.structuredContent !== undefined) return record(json(output.structuredContent));
  if (Array.isArray(output.content) && output.content.length === 1) {
    const content = record(output.content[0]);
    return content?.type === "text" ? record(json(content.text)) : null;
  }
  return output;
}

/** Creation receipts belong to this conversation; discovery and collaboration do not. */
export function createdCrossHostAgents(
  items: readonly StreamItem[],
  labels: Record<string, string> = {},
): Map<string, Set<string>> {
  const children = new Map<string, Set<string>>();
  for (const [key, value] of Object.entries(labels)) {
    if (!key.startsWith("amble.cross-host.child.")) continue;
    const link = record(json(value));
    if (
      typeof link?.serverId !== "string" ||
      !link.serverId ||
      typeof link.agentId !== "string" ||
      !link.agentId
    )
      continue;
    const ids = children.get(link.serverId) ?? new Set<string>();
    ids.add(link.agentId);
    children.set(link.serverId, ids);
  }
  for (const item of items) {
    if (item.kind !== "tool_call") continue;
    const { payload } = item;
    let name: string;
    let input: unknown;
    let output: unknown;
    if (payload.source === "agent") {
      const { data } = payload;
      if (data.status !== "completed" || data.detail.type !== "unknown") continue;
      name = data.name;
      input = data.detail.input;
      output = data.detail.output;
    } else {
      if (payload.data.status !== "completed") continue;
      name = payload.data.toolName;
      input = payload.data.arguments;
      output = payload.data.result;
    }
    if (name !== "cross_host_agent" && getPaseoToolLeafName(name) !== "cross_host_agent") continue;
    const request = record(json(input));
    const receipt = result(output);
    if (
      request?.operation !== "create" ||
      typeof request.serverId !== "string" ||
      receipt?.status !== "ok" ||
      receipt.serverId !== request.serverId ||
      receipt.workspaceId !== request.workspaceId ||
      receipt.projectId !== request.projectId ||
      (request.requestId !== undefined && receipt.requestId !== request.requestId) ||
      typeof receipt.agentId !== "string" ||
      !receipt.agentId
    )
      continue;
    const ids = children.get(request.serverId) ?? new Set<string>();
    ids.add(receipt.agentId);
    children.set(request.serverId, ids);
  }
  return children;
}
