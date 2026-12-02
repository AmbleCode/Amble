import type { NativeMcpReport } from "@getpaseo/protocol/tool-connection-diagnostics";
import type { ToolDiagnosticsClient } from "./model";

export function nativeConnectionModel(
  client: ToolDiagnosticsClient,
  serverName: string,
  agentId: string,
) {
  let state: { pending: boolean; report: NativeMcpReport | null; error: string | null } = {
    pending: false,
    report: null,
    error: null,
  };
  let closed = false;
  let generation = 0;
  let controller: AbortController | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: typeof state) => {
    state = next;
    for (const notify of listeners) notify();
  };
  const available = () => !closed && !state.pending && client.supportsNativeMcpHealth?.() === true;
  const run = async (action: "status" | "reconnect") => {
    if (!available() || !client.nativeToolConnection) return;
    const token = action === "reconnect" ? state.report?.token : undefined;
    if (action === "reconnect" && (!token || !state.report?.reconnect)) return;
    const request = new AbortController();
    const version = generation;
    const current = () => !closed && version === generation && !request.signal.aborted;
    controller = request;
    publish({ pending: true, report: null, error: null });
    try {
      const report = await client.nativeToolConnection(
        serverName,
        agentId,
        action,
        token,
        request.signal,
      );
      if (current() && report.serverName === serverName && report.agentId === agentId)
        publish({ pending: false, report, error: null });
    } catch {
      if (current())
        publish({
          pending: false,
          report: null,
          error:
            action === "reconnect"
              ? "Recovery could not be confirmed. Check the native connection before trying again."
              : "The native connection changed or could not be checked. Check again before recovery.",
        });
    } finally {
      if (current() && controller === request) {
        controller = undefined;
        if (state.pending) publish({ ...state, pending: false });
      }
    }
  };
  return {
    getState: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    check: () => run("status"),
    reconnect: () => run("reconnect"),
    open() {
      if (closed) {
        closed = false;
        publish({ pending: false, report: null, error: null });
      }
    },
    close() {
      closed = true;
      generation++;
      controller?.abort();
      controller = undefined;
      state = { pending: false, report: null, error: null };
    },
  };
}
