// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PaseoApi } from "@getpaseo/client";
import type { z } from "zod";
import type { PluginHookAgent } from "./lifecycle.js";

export interface AgentToolContext {
  agent: PluginHookAgent;
  paseo: PaseoApi;
  /** The same Amble API as `paseo`, under the product's current name; the host passes one object for both. */
  amble: PaseoApi;
  signal: AbortSignal;
  /**
   * Who sent the message this turn is working on. `owner` is the person who owns this computer,
   * from their own Amble app or CLI. `other` is anyone else, such as a shared-chat guest.
   * `unknown` covers schedules, wake-ups, other agents and anything from before the computer
   * started. A subagent follows its parent. Absent on hosts older than 0.2.6.
   */
  requestedBy?: AgentToolRequester;
}

export type AgentToolRequester = "owner" | "other" | "unknown";

export interface AgentToolImage {
  /** Base64, without a `data:` prefix. */
  data: string;
  mimeType: "image/png" | "image/jpeg";
}

export interface AgentToolResult {
  text?: string;
  structuredContent?: unknown;
  isError?: boolean;
  /** Pictures for the model to look at. A host keeps at most 4, each up to 2,000,000 characters. */
  images?: AgentToolImage[];
}

export interface AgentToolDefinition {
  name: string;
  title?: string;
  description: string;
  input: z.ZodType;
  execute(input: unknown, context: AgentToolContext): AgentToolResult | Promise<AgentToolResult>;
}

export function defineAgentTool<Input extends z.ZodType>(tool: {
  name: string;
  title?: string;
  description: string;
  input: Input;
  execute(
    input: z.output<Input>,
    context: AgentToolContext,
  ): AgentToolResult | Promise<AgentToolResult>;
}): AgentToolDefinition {
  if (!/^[a-z][a-z0-9_]*$/.test(tool.name) || tool.name.length > 64) {
    throw new Error(`Invalid agent tool name: ${tool.name}`);
  }
  return tool;
}
