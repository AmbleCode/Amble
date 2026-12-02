import type {
  ToolDiagnosticReview,
  ToolDiagnosticReport,
  ToolDiagnosticSchemaDocument,
  NativeMcpReport,
} from "@getpaseo/protocol/tool-connection-diagnostics";

export interface ToolDiagnosticsClient {
  supportsNativeMcpHealth?(): boolean;
  nativeToolConnection?(
    name: string,
    agentId: string,
    action: "status" | "reconnect",
    token?: string,
    signal?: AbortSignal,
  ): Promise<NativeMcpReport>;
  reviewToolConnection(
    name: string,
    agentId?: string,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticReview>;
  testToolConnection(
    name: string,
    revision: string,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticReport>;
  readToolSchema(
    name: string,
    revision: string,
    probeId: string,
    toolName: string,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticSchemaDocument>;
}
const codes = new Set([
  "TOOL_DIAGNOSTICS_DENIED",
  "TOOL_DIAGNOSTICS_CHANGED",
  "TOOL_DIAGNOSTICS_UNSUPPORTED",
  "TOOL_DIAGNOSTICS_AUTHENTICATION",
  "TOOL_DIAGNOSTICS_TRANSPORT",
  "TOOL_DIAGNOSTICS_LIMIT",
  "TOOL_DIAGNOSTICS_UNKNOWN",
  "TOOL_DIAGNOSTICS_UNREVIEWED",
  "TOOL_DIAGNOSTICS_NOT_FOUND",
]);
function safeError(error: unknown) {
  let code: unknown;
  if (error && typeof error === "object" && "code" in error) code = error.code;
  else if (error instanceof Error) code = error.message;
  return typeof code === "string" && codes.has(code) ? code : "TOOL_DIAGNOSTICS_UNKNOWN";
}
export interface ToolDiagnosticsSelection {
  selected: string | null;
  agentId: string | undefined;
  agentTitle?: string;
}
export interface ToolDiagnosticsState extends ToolDiagnosticsSelection {
  pending: boolean;
  review: ToolDiagnosticReview | null;
  report: ToolDiagnosticReport | null;
  schema: ToolDiagnosticSchemaDocument | null;
  error: string | null;
}
export function openToolDiagnostics(
  client: ToolDiagnosticsClient,
  initial?: ToolDiagnosticsSelection,
) {
  let state: ToolDiagnosticsState = {
    selected: initial?.selected ?? null,
    agentId: initial?.agentId,
    agentTitle: initial?.agentTitle,
    pending: false,
    review: null,
    report: null,
    schema: null,
    error: null,
  };
  let generation = 0;
  let closed = false;
  let controller: AbortController | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: Partial<ToolDiagnosticsState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const reset = (next: Partial<ToolDiagnosticsState>) => {
    generation++;
    controller?.abort();
    controller = undefined;
    publish({ pending: false, review: null, report: null, schema: null, error: null, ...next });
  };
  async function run(action: (signal: AbortSignal) => Promise<Partial<ToolDiagnosticsState>>) {
    if (closed || state.pending || !state.selected) return;
    const version = ++generation;
    const request = new AbortController();
    controller = request;
    publish({ pending: true, error: null });
    try {
      const result = await action(request.signal);
      if (!closed && version === generation && !request.signal.aborted) publish(result);
    } catch (error) {
      if (!closed && version === generation && !request.signal.aborted)
        publish({ error: safeError(error) });
    } finally {
      if (!closed && version === generation) {
        controller = undefined;
        publish({ pending: false });
      }
    }
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select(name: string) {
      if (!closed) reset({ selected: name });
    },
    selectAgent(agentId?: string, agentTitle?: string) {
      if (!closed) reset({ agentId, agentTitle: agentId ? agentTitle : undefined });
    },
    invalidate() {
      if (!closed) reset({ selected: null });
    },
    review() {
      const { selected, agentId } = state;
      if (!selected) return Promise.resolve();
      return run(async (signal) => ({
        review: await client.reviewToolConnection(selected, agentId, signal),
        report: null,
        schema: null,
      }));
    },
    probe() {
      if (state.pending) return Promise.resolve();
      const review = state.review;
      if (!review || review.serverName !== state.selected) return Promise.resolve();
      publish({ report: null, schema: null });
      return run(async (signal) => ({
        report: await client.testToolConnection(review.serverName, review.revision, signal),
      }));
    },
    readSchema(toolName: string) {
      if (state.pending) return Promise.resolve();
      const report = state.report;
      if (
        !report?.probeId ||
        report.status !== "reachable" ||
        !report.tools.some((tool) => tool.name === toolName)
      )
        return Promise.resolve();
      publish({ schema: null });
      return run(async (signal) => ({
        schema: await client.readToolSchema(
          report.serverName,
          report.revision,
          report.probeId!,
          toolName,
          signal,
        ),
      }));
    },
    close() {
      closed = true;
      generation++;
      controller?.abort();
      listeners.clear();
    },
  };
}
