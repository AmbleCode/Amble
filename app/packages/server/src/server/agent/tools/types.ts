// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { z } from "zod";
import type { BuiltInToolGroup, DaemonPermission } from "@amble/protocol/messages";
import type { ProviderAmbleToolsPolicy } from "@amble/protocol/provider-config";

export type AmbleToolGroup = BuiltInToolGroup | "voice" | "plugin" | "amble";
export type AmbleToolScope = "agent" | "top-level" | "both";

export class AmbleToolInputError extends Error {
  readonly status = 400;

  constructor(
    message: string,
    readonly issues?: z.ZodError["issues"],
  ) {
    super(message);
    this.name = "AmbleToolInputError";
  }
}

export interface AmbleToolExecutionContext {
  signal?: AbortSignal;
  sendUpdate?: (update: AmbleToolResult) => void;
  /** Host-only exact result proof. Catalog composition supplies this callback;
   * it is never parsed from tool arguments or included in serialized output. */
  retainOutputGuard?: (result: AmbleToolResult, assertCurrent: () => void) => void;
  /** Tells the caller the tool is still working. Absent when the caller did not ask for progress. */
  notifyProgress?: () => void;
}

export interface AmbleToolResult {
  content: Array<{ type: string; text?: string; [key: string]: unknown }>;
  structuredContent?: unknown;
  isError?: boolean;
}

export interface AmbleToolConfig {
  title?: string;
  description?: string;
  inputSchema?: z.ZodRawShape | z.ZodType;
  outputSchema?: z.ZodRawShape;
}

export interface AmbleToolDefinition extends AmbleToolConfig {
  name: string;
  description: string;
  group: AmbleToolGroup;
  scope: AmbleToolScope;
  permission: DaemonPermission;
  handler: (input: unknown, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>;
}

export interface AmbleToolCatalog {
  tools: ReadonlyMap<string, AmbleToolDefinition>;
  getTool(name: string): AmbleToolDefinition | undefined;
  executeTool(
    name: string,
    input: unknown,
    context?: AmbleToolExecutionContext,
  ): Promise<AmbleToolResult>;
}

export interface AmbleToolRuntimeContext {
  routingEntryOwner?: true | undefined;
  callerAgentId?: string;
  ambleToolPolicy?: ProviderAmbleToolsPolicy;
  enableVoiceTools?: boolean;
  voiceOnly?: boolean;
}

export type AmbleToolCatalogFactory = (
  context: AmbleToolRuntimeContext,
) => AmbleToolCatalog | Promise<AmbleToolCatalog>;
