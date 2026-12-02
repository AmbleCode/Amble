import { SDK_INITIALIZE_TOOLS_LIST_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type {
  ToolDiagnosticCode,
  ToolDiagnosticReport,
  ToolDiagnosticReview,
  ToolDiagnosticSchemaDocument,
} from "@getpaseo/protocol/tool-connection-diagnostics";
import {
  readHttpToolCatalog,
  McpDiagnosticTransportError,
} from "../../../integrations/mcp-diagnostics/index.js";
import type { ToolDiagnosticsDependencies, ToolConnectionLaunch } from "./types.js";

export class ToolDiagnosticsError extends Error {
  constructor(public readonly code: ToolDiagnosticCode) {
    super(code);
    this.name = "ToolDiagnosticsError";
  }
}
const deny = (code: ToolDiagnosticCode): never => {
  throw new ToolDiagnosticsError(code);
};
function status(code: ToolDiagnosticCode): ToolDiagnosticReport["status"] {
  if (code === "TOOL_DIAGNOSTICS_AUTHENTICATION") return "authentication-failed";
  if (code === "TOOL_DIAGNOSTICS_TRANSPORT") return "transport-failed";
  if (code === "TOOL_DIAGNOSTICS_UNSUPPORTED") return "unsupported";
  if (code === "TOOL_DIAGNOSTICS_LIMIT") return "limited";
  return "unknown";
}
function containsSecret(value: string, config: McpServerConfig) {
  const secrets =
    config.type === "stdio" ? Object.values(config.env ?? {}) : Object.values(config.headers ?? {});
  return secrets.some((secret) => {
    const token = secret.replace(/^Bearer\s+/i, "");
    return (
      !!token &&
      [secret, token, encodeURIComponent(token), Buffer.from(token).toString("base64")].some(
        (part) => value.includes(part),
      )
    );
  });
}
function launchStatus(
  launch: ToolConnectionLaunch,
  current: McpServerConfig,
): NonNullable<ToolDiagnosticReview["launch"]>["status"] {
  if (!launch.active) return "unavailable";
  if (launch.supportsMcpServers === false) return "unsupported";
  if (!launch.known) return "unknown";
  if (!launch.config) return "missing";
  return JSON.stringify(launch.config) === JSON.stringify(current) ? "matches" : "different";
}

export function createToolDiagnosticsService(deps: ToolDiagnosticsDependencies) {
  const salt = randomBytes(32);
  const revision = (config: McpServerConfig) =>
    createHmac("sha256", salt).update(JSON.stringify(config)).digest("hex");
  const active = new Set<AbortController>();
  const catalogs = new Map<
    string,
    { serverName: string; revision: string; schemas: Map<string, string>; at: number }
  >();
  let disposed = false;
  const authorize = (signal?: AbortSignal) => {
    if (disposed || signal?.aborted || !deps.allowed()) deny("TOOL_DIAGNOSTICS_DENIED");
  };
  const selected = (name: string, expected?: string, signal?: AbortSignal) => {
    authorize(signal);
    if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(name)) return deny("TOOL_DIAGNOSTICS_NOT_FOUND");
    const config = deps.server(name);
    if (!config) return deny("TOOL_DIAGNOSTICS_NOT_FOUND");
    const current = revision(config);
    if (expected !== undefined && current !== expected) return deny("TOOL_DIAGNOSTICS_CHANGED");
    return { config, revision: current };
  };
  function review(serverName: string, agentId?: string): ToolDiagnosticReview {
    const current = selected(serverName);
    const launch: ToolConnectionLaunch | undefined = agentId
      ? (deps.launch?.(agentId, serverName) ?? {
          agentId,
          provider: "not-reported",
          active: false,
          known: false,
        })
      : undefined;
    authorize();
    return {
      serverName,
      revision: current.revision,
      transport: current.config.type,
      provenance: "saved-host-registry",
      ...(launch
        ? {
            launch: {
              agentId: launch.agentId,
              provider: launch.provider,
              ...(launch.nativeMcpAdapter ? { nativeMcpAdapter: launch.nativeMcpAdapter } : {}),
              status: launchStatus(launch, current.config),
              authentication: "not-established-by-sdk-probe",
              discovery: "native-discovery-not-reported",
            },
          }
        : {}),
    };
  }
  async function probe(
    serverName: string,
    expected: string,
    reviewed: boolean,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticReport> {
    const initial = selected(serverName, expected, signal);
    if (!reviewed) return deny("TOOL_DIAGNOSTICS_UNREVIEWED");
    if (active.size >= 4) return deny("TOOL_DIAGNOSTICS_LIMIT");
    const controller = new AbortController();
    const combined = AbortSignal.any([controller.signal, ...(signal ? [signal] : [])]);
    const check = () => {
      selected(serverName, expected, signal);
      if (controller.signal.aborted) deny("TOOL_DIAGNOSTICS_LIMIT");
    };
    active.add(controller);
    const timer = setTimeout(() => controller.abort(), 8000);
    const base = {
      serverName,
      revision: expected,
      provenance: SDK_INITIALIZE_TOOLS_LIST_EMIT,
    };
    try {
      if (initial.config.type !== "http")
        throw new McpDiagnosticTransportError("TOOL_DIAGNOSTICS_UNSUPPORTED");
      const result = await readHttpToolCatalog(initial.config, check, combined);
      check();
      const schemas = new Map<string, string>();
      const names = new Set<string>();
      let partial = result.partial;
      let schemaBytes = 0;
      for (const tool of result.tools) {
        if (
          !/^[a-zA-Z0-9_.-]{1,100}$/.test(tool.name) ||
          containsSecret(tool.name, initial.config)
        ) {
          partial = true;
          continue;
        }
        if (names.has(tool.name)) {
          partial = true;
          continue;
        }
        names.add(tool.name);
        const schema = JSON.stringify(tool.inputSchema);
        const bytes = Buffer.byteLength(schema, "utf8");
        if (
          bytes <= 32768 &&
          schemaBytes + bytes <= 256 * 1024 &&
          !containsSecret(schema, initial.config)
        ) {
          schemas.set(tool.name, schema);
          schemaBytes += bytes;
        }
      }
      const probeId = randomUUID();
      while (catalogs.size >= 8) catalogs.delete(catalogs.keys().next().value!);
      catalogs.set(probeId, { serverName, revision: expected, schemas, at: Date.now() });
      check();
      return {
        ...base,
        observedAt: new Date().toISOString(),
        probeId,
        status: "reachable",
        tools: [...names].map((name) => ({ name })),
        toolCount: names.size,
        partial,
      };
    } catch (error) {
      check();
      if (error instanceof ToolDiagnosticsError) throw error;
      const code =
        error instanceof McpDiagnosticTransportError ? error.code : "TOOL_DIAGNOSTICS_UNKNOWN";
      return {
        ...base,
        observedAt: new Date().toISOString(),
        status: status(code),
        code,
        tools: [],
        toolCount: 0,
        partial: true,
      };
    } finally {
      clearTimeout(timer);
      controller.abort();
      active.delete(controller);
    }
  }
  return {
    review,
    probe,
    current(serverName: string, expected: string) {
      try {
        selected(serverName, expected);
        return true;
      } catch {
        return false;
      }
    },
    schema(
      serverName: string,
      expected: string,
      probeId: string,
      toolName: string,
    ): ToolDiagnosticSchemaDocument {
      selected(serverName, expected);
      const catalog = catalogs.get(probeId);
      if (
        !catalog ||
        catalog.serverName !== serverName ||
        catalog.revision !== expected ||
        Date.now() - catalog.at > 60_000
      )
        return deny("TOOL_DIAGNOSTICS_CHANGED");
      const schemaJson = catalog.schemas.get(toolName);
      if (!schemaJson) return deny("TOOL_DIAGNOSTICS_LIMIT");
      selected(serverName, expected);
      return {
        serverName,
        probeId,
        revision: expected,
        toolName,
        schemaJson,
        provenance: "selected-tools-list-schema",
      };
    },
    dispose() {
      disposed = true;
      for (const controller of active) controller.abort();
      catalogs.clear();
    },
  };
}
