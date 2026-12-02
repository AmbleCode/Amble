import type {
  DependencyAlertsRequest,
  DependencyAlertsResponse,
  DependencyAlertsSnapshot,
} from "@getpaseo/protocol/dependency-alerts";

export interface DependencyAlertsAccess {
  cwd: string;
  /** Original requesting session, role and workspace must still match synchronously. */
  current(): boolean;
  authorize(): Promise<boolean>;
}
export interface DependencyAlertsReader {
  read(cwd: string, signal: AbortSignal, current: () => boolean): Promise<DependencyAlertsSnapshot>;
}
export interface DependencyAlertsSessionDependencies {
  reader: DependencyAlertsReader;
  authorize(request: DependencyAlertsRequest): Promise<DependencyAlertsAccess | null>;
  emit(message: DependencyAlertsResponse): void;
}

/** Read-only adapter. Authentication, workspace admission and final transport delivery remain host-owned. */
export function createDependencyAlertsSession(deps: DependencyAlertsSessionDependencies) {
  const lifetime = new AbortController();
  const admitted = new WeakMap<DependencyAlertsResponse, () => boolean>();
  const inFlight = new Set<string>();
  return {
    async handle(request: DependencyAlertsRequest, requestSignal?: AbortSignal) {
      const signal = requestSignal
        ? AbortSignal.any([requestSignal, lifetime.signal])
        : lifetime.signal;
      if (inFlight.has(request.requestId) || inFlight.size >= 2)
        throw new Error("DEPENDENCY_ALERTS_BUSY");
      inFlight.add(request.requestId);
      try {
        const access = await deps.authorize(request);
        const current = () => !signal.aborted && !!access?.current();
        if (!access || !current() || !(await access.authorize()))
          throw new Error("DEPENDENCY_ALERTS_DENIED");
        const result = await deps.reader.read(access.cwd, signal, current);
        if (!current() || !(await access.authorize())) throw new Error("DEPENDENCY_ALERTS_DENIED");
        const response: DependencyAlertsResponse = {
          type: "workspace.dependency_alerts.response",
          payload: {
            requestId: request.requestId,
            workspaceId: request.workspaceId,
            cwd: request.cwd,
            result,
          },
        };
        if (!current()) throw new Error("DEPENDENCY_ALERTS_DENIED");
        admitted.set(response, current);
        deps.emit(response);
      } finally {
        inFlight.delete(request.requestId);
      }
    },
    /** One-shot check immediately before socket delivery, including queued responses. */
    consumeReply(message: DependencyAlertsResponse) {
      const current = admitted.get(message);
      admitted.delete(message);
      return !lifetime.signal.aborted && !!current?.();
    },
    dispose() {
      lifetime.abort();
    },
  };
}
