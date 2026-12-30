import type { ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import { CONNECTOR_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { ToolDiagnosticCode } from "@getpaseo/protocol/tool-connection-diagnostics";
import {
  McpDiagnosticTransportError,
  readHttpToolCatalog,
} from "../../../integrations/mcp-diagnostics/index.js";

const codes = CONNECTOR_DIAGNOSTIC_CODES;
const TOOL_NAME = /^[a-zA-Z0-9_.-]{1,100}$/;
const MAX_TOOLS = 128;
const MAX_DESCRIPTION = 300;
const MAX_TITLE = 120;

/** A tool as an MCP `tools/list` page reports it; only these fields are read. */
export interface RawConnectorTool {
  name: string;
  title?: string;
  description?: string;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
  };
}

/**
 * Reads one app server's tool list (ADR-0334). The default is the host's existing reviewed
 * reader (`integrations/mcp-diagnostics`): initialize and bounded `tools/list` pages only, no
 * redirects, SSE, processes, tool calls or sign-in flow, through the MCP network admission.
 */
export type ConnectorToolLister = (
  config: { url: string; headers?: Record<string, string> },
  signal: AbortSignal,
) => Promise<{ tools: readonly RawConnectorTool[]; partial: boolean }>;

export const readConnectorTools: ConnectorToolLister = (config, signal) =>
  readHttpToolCatalog(
    config,
    () => {
      if (signal.aborted) throw new McpDiagnosticTransportError("TOOL_DIAGNOSTICS_LIMIT");
    },
    signal,
  );

export class ConnectorToolsError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ConnectorToolsError";
  }
}

/** The reader's own codes, as connector diagnostics. */
export function connectorToolsCode(error: unknown): string {
  if (error instanceof ConnectorToolsError) return error.code;
  if (!(error instanceof McpDiagnosticTransportError)) return codes.TOOLS_FAILED;
  const mapped: Partial<Record<ToolDiagnosticCode, string>> = {
    TOOL_DIAGNOSTICS_AUTHENTICATION: codes.TOOLS_AUTHENTICATION,
    TOOL_DIAGNOSTICS_TRANSPORT: codes.TOOLS_UNREACHABLE,
    TOOL_DIAGNOSTICS_UNSUPPORTED: codes.TOOLS_UNSUPPORTED,
    TOOL_DIAGNOSTICS_LIMIT: codes.TOOLS_LIMIT,
  };
  return mapped[error.code] ?? codes.TOOLS_FAILED;
}

function oneLine(value: string | undefined, limit: number): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

function containsSecret(value: string, secrets: readonly string[]): boolean {
  return secrets.some((secret) => {
    const token = secret.replace(/^Bearer\s+/i, "");
    return (
      token.length > 0 &&
      [secret, token, encodeURIComponent(token), Buffer.from(token).toString("base64")].some(
        (part) => value.includes(part),
      )
    );
  });
}

/**
 * Names, titles and one-line descriptions only, at most 128. A name that is not a plain tool
 * name, a duplicate, or any text that repeats a credential is left out and marks the list
 * partial; input schemas are never kept.
 */
export function summarizeConnectorTools(input: {
  tools: readonly RawConnectorTool[];
  partial: boolean;
  secrets: readonly string[];
}): { tools: ConnectorToolSummary[]; partial: boolean } {
  let partial = input.partial;
  const seen = new Set<string>();
  const tools: ConnectorToolSummary[] = [];
  for (const tool of input.tools) {
    if (tools.length >= MAX_TOOLS) {
      partial = true;
      break;
    }
    if (!TOOL_NAME.test(tool.name) || seen.has(tool.name)) {
      partial = true;
      continue;
    }
    if (containsSecret(tool.name, input.secrets)) {
      partial = true;
      continue;
    }
    seen.add(tool.name);
    const title = oneLine(tool.title ?? tool.annotations?.title, MAX_TITLE);
    const description = oneLine(tool.description, MAX_DESCRIPTION);
    const readOnlyHint =
      typeof tool.annotations?.readOnlyHint === "boolean"
        ? tool.annotations.readOnlyHint
        : undefined;
    const destructiveHint =
      typeof tool.annotations?.destructiveHint === "boolean"
        ? tool.annotations.destructiveHint
        : undefined;
    tools.push({
      name: tool.name,
      ...(title && !containsSecret(title, input.secrets) ? { title } : {}),
      ...(description && !containsSecret(description, input.secrets) ? { description } : {}),
      ...(readOnlyHint !== undefined ? { readOnlyHint } : {}),
      ...(destructiveHint !== undefined ? { destructiveHint } : {}),
    });
  }
  return { tools, partial };
}
