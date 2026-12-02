import {
  parseStudioCheckpointMessage,
  STUDIO_PERSISTENCE_CHANNEL,
  studioPersistenceError,
  type StudioCheckpointMessage,
} from "../../../app/src/features/app-development/vscode-studio/persistence/index";

/** Parent controlled reload waits for owner flush, preserving edits on failure. */
export function createStudioCheckpointController(input: {
  sessionId: string;
  subscribe(listener: (message: unknown) => void): () => void;
  postMessage(message: StudioCheckpointMessage): void;
  timeoutMs?: number;
}) {
  let disposed = false;
  let sequence = 0;
  let pending: {
    message: StudioCheckpointMessage;
    resolve(): void;
    reject(error: Error): void;
    timer: ReturnType<typeof setTimeout>;
    promise: Promise<void>;
  } | null = null;
  const finish = (error?: Error) => {
    const request = pending;
    pending = null;
    if (!request) return;
    clearTimeout(request.timer);
    if (error) request.reject(error);
    else request.resolve();
  };
  const unsubscribe = input.subscribe((raw) => {
    if (disposed || !pending) return;
    const message = parseStudioCheckpointMessage(raw, input.sessionId);
    if (
      !message ||
      message.requestId !== pending.message.requestId ||
      message.kind === "checkpoint"
    )
      return;
    finish(
      message.kind === "failed"
        ? studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_FAILED")
        : undefined,
    );
  });
  return {
    checkpoint(): Promise<void> {
      if (disposed)
        return Promise.reject(studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_DISPOSED"));
      if (pending) return pending.promise;
      const message: StudioCheckpointMessage = {
        channel: STUDIO_PERSISTENCE_CHANNEL,
        version: 1,
        sessionId: input.sessionId,
        kind: "checkpoint",
        requestId: `persist_${++sequence}`,
      };
      let resolve!: () => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<void>((accept, deny) => {
        resolve = accept;
        reject = deny;
      });
      pending = {
        message,
        promise,
        resolve,
        reject,
        timer: setTimeout(
          () => finish(studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_TIMEOUT")),
          Math.max(1, Math.min(input.timeoutMs ?? 5000, 30000)),
        ),
      };
      try {
        input.postMessage(message); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview port; not Window.postMessage.
      } catch {
        finish(studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_FAILED"));
      }
      return promise;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      finish(studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_DISPOSED"));
    },
  };
}
