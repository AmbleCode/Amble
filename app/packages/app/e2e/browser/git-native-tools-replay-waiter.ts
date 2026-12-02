export interface ReplayResponseEvent {
  time: number;
  socket?: number;
  direction?: "sent" | "received";
  type: string;
  requestId?: string;
  kind?: string;
  workspaceId?: string;
  source?: string;
}
export interface ReplayExpectedSource {
  readonly workspaceId: string;
  readonly source: string;
  readonly socket: number;
}
function expectedSource(event: ReplayResponseEvent, expected: ReplayExpectedSource) {
  return event.source === expected.source && event.socket === expected.socket;
}
function expectedRequest(
  event: ReplayResponseEvent,
  kind: string,
  expected: ReplayExpectedSource,
  requestType: string,
) {
  return (
    event.direction === "sent" &&
    event.type === requestType &&
    event.kind === kind &&
    event.workspaceId === expected.workspaceId
  );
}
function expectedReply(event: ReplayResponseEvent, requestId: string | undefined) {
  return event.direction === "received" && !!requestId && event.requestId === requestId;
}

export const REPLAY_RPC_BUDGET_MS = 60_000;

/** Passive correlation only: never sends, retries or grants a source admission. */
export function createReplayResponseWaiter() {
  let disposed = false;
  let pending: {
    kind: string;
    requestType: string;
    responseType: string;
    expected: ReplayExpectedSource;
    requestId?: string;
    socket?: number;
    sentAt?: number;
    resolve: (result: { elapsedMilliseconds: number }) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  function fail(code: string) {
    const current = pending;
    if (!current) return;
    pending = null;
    clearTimeout(current.timer);
    current.reject(new Error(code));
  }

  function arm(
    kind: string,
    expected: ReplayExpectedSource,
    family: "execute" | "read" = "execute",
  ) {
    if (disposed) throw new Error("REPLAY_WAITER_DISPOSED");
    if (pending) throw new Error("REPLAY_OPERATION_ALREADY_WAITING");
    let resolve!: (value: { elapsedMilliseconds: number }) => void;
    let reject!: (error: Error) => void;
    const result = new Promise<{ elapsedMilliseconds: number }>((done, failed) => {
      resolve = done;
      reject = failed;
    });
    // A fast RPC error can precede the ordinary click promise settling.
    void result.catch(() => undefined);
    const current = {
      kind,
      requestType: `git.tools.${family}.request`,
      responseType: `git.tools.${family}.response`,
      expected: {
        workspaceId: expected.workspaceId,
        source: expected.source,
        socket: expected.socket,
      },
      resolve,
      reject,
      timer: setTimeout(() => {
        fail(
          pending?.requestId
            ? "REPLAY_RESULT_UNKNOWN_INSPECT_REQUIRED"
            : "REPLAY_REQUEST_NOT_OBSERVED",
        );
      }, REPLAY_RPC_BUDGET_MS),
    };
    pending = current;
    return {
      result,
      cancel() {
        if (pending === current) fail("REPLAY_WAITER_CANCELLED");
      },
    };
  }

  function observe(event: ReplayResponseEvent) {
    const current = pending;
    if (disposed || !current) return;
    if (!expectedSource(event, current.expected)) return;
    if (expectedRequest(event, current.kind, current.expected, current.requestType)) {
      if (!event.requestId || event.socket === undefined) return;
      if (current.requestId) {
        fail("REPLAY_DUPLICATE_SEND");
        return;
      }
      current.requestId = event.requestId;
      current.socket = event.socket;
      current.sentAt = event.time;
      return;
    }
    if (event.type === "SOCKET_ERROR" || event.type === "SOCKET_CLOSED") {
      fail("REPLAY_RESULT_UNKNOWN_INSPECT_REQUIRED");
      return;
    }
    if (current.socket !== event.socket) return;
    if (!expectedReply(event, current.requestId)) return;
    if (event.workspaceId !== undefined && event.workspaceId !== current.expected.workspaceId)
      return;
    if (event.type === "rpc_error") {
      fail("REPLAY_CORRELATED_RPC_ERROR");
      return;
    }
    if (event.type !== current.responseType) return;
    if (event.workspaceId !== current.expected.workspaceId) return;
    pending = null;
    clearTimeout(current.timer);
    current.resolve({ elapsedMilliseconds: event.time - (current.sentAt ?? event.time) });
    return true;
  }

  return {
    arm,
    observe,
    dispose() {
      disposed = true;
      fail("REPLAY_WAITER_DISPOSED");
    },
  };
}

/** A fresh read gets its own deadline only after the successful Stage boundary. */
export function createReplayStageInspection(source: ReplayExpectedSource) {
  const expected = {
    workspaceId: source.workspaceId,
    source: source.source,
    socket: source.socket,
  };
  const stageOwner = createReplayResponseWaiter();
  const readOwner = createReplayResponseWaiter();
  const stage = stageOwner.arm("stage", expected);
  let boundary = false;
  let readArmed = false;
  let disposed = false;
  let resolve!: (value: { elapsedMilliseconds: number }) => void;
  let reject!: (error: Error) => void;
  const inspection = new Promise<{ elapsedMilliseconds: number }>((done, failed) => {
    resolve = done;
    reject = failed;
  });
  void inspection.catch(() => undefined);
  void stage.result.catch((error: unknown) => {
    disposed = true;
    readOwner.dispose();
    reject(error instanceof Error ? error : new Error("REPLAY_STAGE_FAILED"));
  });
  function observe(event: ReplayResponseEvent) {
    if (disposed) return;
    if (stageOwner.observe(event) === true) boundary = true;
    if (!boundary || !expectedSource(event, expected)) return;
    if (event.type === "SOCKET_ERROR" || event.type === "SOCKET_CLOSED") {
      disposed = true;
      readOwner.dispose();
      reject(new Error("REPLAY_RESULT_UNKNOWN_INSPECT_REQUIRED"));
      return;
    }
    if (!readArmed && expectedRequest(event, "replayInspect", expected, "git.tools.read.request")) {
      readArmed = true;
      const fresh = readOwner.arm("replayInspect", expected, "read");
      void fresh.result.then(resolve, reject);
    }
    readOwner.observe(event);
  }
  return {
    stage: stage.result,
    inspection,
    observe,
    dispose() {
      disposed = true;
      stageOwner.dispose();
      readOwner.dispose();
      reject(new Error("REPLAY_WAITER_DISPOSED"));
    },
  };
}
