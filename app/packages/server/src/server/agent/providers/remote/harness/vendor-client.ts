/**
 * Provider-neutral chat types shared by the remote-model adapters and the tool loop in
 * `agent-session.ts`. This was the transport seam of the removed hosted Amble AI provider;
 * only the types and the reasoning replay helper survive. There is no hosted transport here:
 * every adapter supplies its own `complete` callback over a user-owned route.
 */
export interface HarnessToolCall {
  id: string;
  /** Original provider ID; host IDs remain unique in timeline/history. */
  vendorId?: string;
  name: string;
  /** Raw JSON arguments string as returned by the vendor; parse at the call site. */
  arguments: string;
}

export interface HarnessChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  /** Assistant tool calls to echo back before their results. */
  toolCalls?: HarnessToolCall[];
  /** Tool result correlation for `role: "tool"`. */
  toolCallId?: string;
  vendorToolCallId?: string;
  reasoning?: string;
  reasoningDetails?: Record<string, unknown>[];
}

export interface HarnessToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface HarnessReasoning {
  /** OpenRouter reasoning effort. Omitted when the user selected the default. */
  effort?: "low" | "high" | "max";
}


export interface HarnessChatUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface HarnessChatResult {
  text: string;
  toolCalls?: HarnessToolCall[];
  reasoning?: string;
  reasoningDetails?: Record<string, unknown>[];
  finishReason?: string;
  usage?: HarnessChatUsage;
  /** Exact vendor-billed cost in USD for this generation, when reported. */
  costUsd?: number;
}

/** Preserve opaque or signed reasoning blocks intact when replaying conversation history. */
export function reasoningReplay(value: {
  reasoning?: string;
  reasoningDetails?: Record<string, unknown>[];
}): Record<string, unknown> {
  return {
    ...(value.reasoning !== undefined ? { reasoning: value.reasoning } : {}),
    ...(value.reasoningDetails !== undefined ? { reasoning_details: value.reasoningDetails } : {}),
  };
}

