import type { ServiceConnectionAgentTool } from "@getpaseo/protocol/messages";
import {
  INTEGRATIONS_GET_CONTEXT_DEFINITION,
  INTEGRATIONS_GET_CONTEXT_TOOL,
  LINKED_CONTEXT_PROVIDER_IDS,
} from "../integration-context/index.js";
import { GITHUB_WRITE_TOOLS } from "./actions/github.js";
import { findContentAdapter } from "./oauth/adapters.js";

function toolsFor(providerId: string): ServiceConnectionAgentTool[] {
  // Read operations carry no description of their own, so none is sent for them.
  const operations = findContentAdapter(providerId)?.operationsFor(providerId) ?? {};
  const tools: ServiceConnectionAgentTool[] = Object.keys(operations).map((name) => ({
    name,
    source: "account",
  }));
  if (LINKED_CONTEXT_PROVIDER_IDS.includes(providerId)) {
    tools.push({
      name: INTEGRATIONS_GET_CONTEXT_TOOL,
      ...INTEGRATIONS_GET_CONTEXT_DEFINITION,
      source: "link",
    });
  }
  if (providerId === "github") {
    for (const { name, title, description } of GITHUB_WRITE_TOOLS) {
      tools.push({ name, title, description, source: "bot" });
    }
  }
  return tools;
}

/**
 * What each connection gives agents, read from the definitions the tools are registered from.
 * A connection with nothing to list has no entry. It says nothing about who may run a tool.
 */
export function listServiceConnectionAgentTools(
  providerIds: readonly string[],
): Record<string, ServiceConnectionAgentTool[]> {
  const result: Record<string, ServiceConnectionAgentTool[]> = {};
  for (const providerId of providerIds) {
    const tools = toolsFor(providerId);
    if (tools.length > 0) result[providerId] = tools;
  }
  return result;
}
