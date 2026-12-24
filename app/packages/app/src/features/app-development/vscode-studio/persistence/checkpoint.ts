import { studioPersistenceError } from "./policy";

export const STUDIO_PERSISTENCE_CHANNEL = "amble.studio.persistence" as const;
export interface StudioCheckpointMessage {
  channel: typeof STUDIO_PERSISTENCE_CHANNEL;
  version: 1;
  sessionId: string;
  requestId: string;
  kind: "checkpoint" | "saved" | "failed";
}
export function parseStudioCheckpointMessage(
  raw: unknown,
  sessionId: string,
): StudioCheckpointMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as StudioCheckpointMessage;
  if (
    value.channel !== STUDIO_PERSISTENCE_CHANNEL ||
    value.version !== 1 ||
    value.sessionId !== sessionId ||
    typeof value.requestId !== "string" ||
    !/^persist_[1-9][0-9]{0,15}$/u.test(value.requestId) ||
    !Number.isSafeInteger(Number(value.requestId.slice("persist_".length))) ||
    (value.kind !== "checkpoint" && value.kind !== "saved" && value.kind !== "failed")
  )
    return null;
  return {
    channel: STUDIO_PERSISTENCE_CHANNEL,
    version: 1,
    sessionId,
    requestId: value.requestId,
    kind: value.kind,
  };
}

/** Flush the real owners before a controlled reload; no source snapshot over postMessage. */
export function mountStudioPersistenceCheckpoint(input: {
  sessionId: string;
  subscribe(listener: (message: unknown) => void): () => void;
  postMessage(message: StudioCheckpointMessage): void;
  flushComposerDrafts(): Promise<void>;
  /** Must drain actual file-draft pending writes; a no-op does not qualify file edits. */
  flushFileDrafts(): Promise<void>;
}) {
  let disposed = false;
  let sequence = 0;
  let pending = false;
  const flush = async () => {
    await input.flushComposerDrafts();
    await input.flushFileDrafts();
  };
  const unsubscribe = input.subscribe((raw) => {
    if (disposed) return;
    const message = parseStudioCheckpointMessage(raw, input.sessionId);
    if (message?.kind !== "checkpoint") return;
    const next = Number(message.requestId.slice("persist_".length));
    if (next <= sequence || pending) return;
    sequence = next;
    pending = true;
    void flush()
      .then(
        () => {
          if (!disposed) input.postMessage({ ...message, kind: "saved" }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
          return undefined;
        },
        () => {
          if (!disposed) input.postMessage({ ...message, kind: "failed" }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
        },
      )
      .finally(() => {
        pending = false;
      });
  });
  return {
    checkpoint() {
      if (disposed)
        return Promise.reject(studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_DISPOSED"));
      return flush();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
    },
  };
}
