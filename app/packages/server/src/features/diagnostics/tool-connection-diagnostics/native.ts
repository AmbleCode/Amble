import { randomUUID } from "node:crypto";
import {
  NativeMcpStateSchema,
  type NativeMcpReport,
} from "@getpaseo/protocol/tool-connection-diagnostics";
import type { ToolDiagnosticsDependencies } from "./types.js";
import type { NativeMcpBinding } from "./native-types.js";
import { createToolDiagnosticsService, ToolDiagnosticsError } from "./service.js";

interface NativeInput {
  agentId: string;
  serverName: string;
  action: "status" | "reconnect";
  token?: string;
}
const statusReasons: Partial<Record<NativeMcpReport["status"], NativeMcpReport["reason"]>> = {
  "needs-auth": "sign-in-required",
  missing: "selected-server-missing",
  unknown: "status-unknown",
};
export function createNativeMcpHealth(deps: ToolDiagnosticsDependencies) {
  const config = createToolDiagnosticsService(deps);
  const tokens = new Map<
    string,
    {
      source?: object;
      check(): void;
      binding: NativeMcpBinding;
      agentId: string;
      serverName: string;
      at: number;
    }
  >();
  const proofs = new WeakMap<object, () => void>();
  let disposed = false;
  const allowed = (signal?: AbortSignal) => {
    if (disposed || signal?.aborted || !deps.allowed())
      throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_DENIED");
  };
  async function reconnect(
    input: NativeInput,
    source: object | undefined,
    signal: AbortSignal,
    check: () => void,
  ) {
    const claim = input.token ? tokens.get(input.token) : undefined;
    if (input.token) tokens.delete(input.token);
    if (
      !claim ||
      claim.source !== source ||
      claim.agentId !== input.agentId ||
      claim.serverName !== input.serverName ||
      Date.now() - claim.at > 60_000
    )
      throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_UNREVIEWED");
    claim.check();
    check();
    if (!claim.binding.reconnect) throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_UNSUPPORTED");
    await claim.binding.reconnect(() => {
      claim.check();
      check();
    }, signal);
    check();
  }
  function remember(
    base: NativeMcpReport,
    binding: NativeMcpBinding,
    source: object | undefined,
    check: () => void,
  ) {
    for (const [key, value] of tokens) if (Date.now() - value.at > 60_000) tokens.delete(key);
    if (tokens.size >= 32) tokens.delete(tokens.keys().next().value!);
    base.token = randomUUID();
    tokens.set(base.token, {
      source,
      check,
      binding,
      agentId: base.agentId,
      serverName: base.serverName,
      at: Date.now(),
    });
  }
  async function observe(
    base: NativeMcpReport,
    binding: NativeMcpBinding,
    source: object | undefined,
    signal: AbortSignal,
    check: () => void,
  ) {
    try {
      Object.assign(base, NativeMcpStateSchema.parse(await binding.read(check, signal)));
    } catch (error) {
      check();
      if (error instanceof ToolDiagnosticsError) throw error;
      base.reason = "native-api-unsupported";
    }
    check();
    base.reason = statusReasons[base.status] ?? base.reason;
    if (!base.reconnect && !base.reason && base.status !== "connected")
      base.reason = "recovery-unsupported";
    if (base.reconnect && binding.reconnect) remember(base, binding, source, check);
    else base.reconnect = false;
  }
  async function execute(
    input: NativeInput,
    source: object | undefined,
    signal: AbortSignal,
  ): Promise<NativeMcpReport> {
    allowed(signal);
    const review = config.review(input.serverName, input.agentId);
    const nativeSupported = deps.launch?.(input.agentId, input.serverName)?.nativeMcpSupported;
    const binding = deps.native?.(input.agentId, input.serverName) ?? null;
    const check = () => {
      allowed(signal);
      if (!config.current(input.serverName, review.revision) || (binding && !binding.current()))
        throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_CHANGED");
      if (
        JSON.stringify(config.review(input.serverName, input.agentId).launch) !==
          JSON.stringify(review.launch) ||
        (!binding && deps.native?.(input.agentId, input.serverName))
      )
        throw new ToolDiagnosticsError("TOOL_DIAGNOSTICS_CHANGED");
    };
    check();
    const base: NativeMcpReport = {
      agentId: input.agentId,
      serverName: input.serverName,
      provider: binding?.provider ?? review.launch?.provider ?? "unknown",
      observedAt: new Date().toISOString(),
      provenance: "native-conversation-mcp",
      status: "unavailable",
      authentication: "unknown",
      reconnect: false,
    };
    if (input.action === "reconnect") {
      await reconnect(input, source, signal, check);
    }
    if (!binding)
      base.reason =
        nativeSupported === false || review.launch?.status === "unsupported"
          ? "provider-unsupported"
          : "active-session-required";
    else if (review.launch?.status !== "matches") base.reason = "configuration-changed";
    else await observe(base, binding, source, signal, check);
    check();
    proofs.set(base, check);
    return base;
  }
  return {
    execute,
    current(report: NativeMcpReport, consume = false): boolean {
      const check = proofs.get(report);
      if (consume) proofs.delete(report);
      if (!check) return false;
      try {
        check();
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      disposed = true;
      tokens.clear();
      config.dispose();
    },
  };
}
