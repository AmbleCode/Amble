import type { Query } from "@anthropic-ai/claude-agent-sdk";
import { withTimeout } from "../../../../utils/promise-timeout.js";
import type { NativeMcpSession } from "../../../../features/diagnostics/tool-connection-diagnostics/index.js";

/** What the Claude session exposes so tool-connection diagnostics can read its MCP servers. */
export interface ClaudeNativeMcpHost {
  query(): Query | null;
  sessionId(): string | null;
  closed(): boolean;
  historyOnly(): boolean;
  remoteOrManaged(): boolean;
  idleRuntimeBusy(): boolean;
  pendingPermissionCount(): number;
}

/** Owns the in-flight MCP status read and reconnect for one Claude session. */
export class ClaudeNativeMcp {
  private recovery: Promise<void> | null = null;
  private read: { query: Query; operation: Promise<unknown> } | null = null;

  constructor(private readonly host: ClaudeNativeMcpHost) {}

  session(): NativeMcpSession | null {
    const host = this.host;
    const query = host.query();
    const sessionId = host.sessionId();
    if (!query || !sessionId || host.closed() || host.historyOnly() || host.remoteOrManaged()) {
      return null;
    }
    const current = () =>
      host.query() === query &&
      host.sessionId() === sessionId &&
      !host.closed() &&
      !host.historyOnly();
    const check = (assertCurrent: () => void, signal: AbortSignal) => {
      assertCurrent();
      if (!current() || signal.aborted) throw new Error("TOOL_DIAGNOSTICS_CHANGED");
    };
    return {
      runtime: query,
      sessionId,
      current,
      read: async (name, assertCurrent, signal) => {
        check(assertCurrent, signal);
        if (typeof query.mcpServerStatus !== "function") {
          throw new Error("TOOL_DIAGNOSTICS_UNSUPPORTED");
        }
        let operation = this.read?.query === query ? this.read.operation : null;
        if (!operation) {
          operation = query.mcpServerStatus();
          this.read = { query, operation };
          const owned = operation;
          void owned
            .finally(() => {
              if (this.read?.operation === owned) this.read = null;
            })
            .catch(() => undefined);
        }
        const result = await withTimeout(operation, 3_000, "TOOL_DIAGNOSTICS_UNKNOWN");
        check(assertCurrent, signal);
        const { claudeNativeMcpStatus } =
          await import("../../../../features/diagnostics/tool-connection-diagnostics/index.js");
        check(assertCurrent, signal);
        return claudeNativeMcpStatus(
          result,
          name,
          typeof query.reconnectMcpServer === "function" &&
            !this.recovery &&
            !host.idleRuntimeBusy() &&
            host.pendingPermissionCount() === 0,
        );
      },
      reconnect: async (name, assertCurrent, signal) => {
        check(assertCurrent, signal);
        if (
          typeof query.reconnectMcpServer !== "function" ||
          this.recovery ||
          host.idleRuntimeBusy() ||
          host.pendingPermissionCount() > 0
        ) {
          throw new Error("TOOL_DIAGNOSTICS_UNSUPPORTED");
        }
        const operation = query.reconnectMcpServer(name);
        this.recovery = operation;
        void operation
          .finally(() => {
            if (this.recovery === operation) this.recovery = null;
          })
          .catch(() => undefined);
        await withTimeout(operation, 3_000, "TOOL_DIAGNOSTICS_UNKNOWN");
        check(assertCurrent, signal);
      },
    };
  }
}
