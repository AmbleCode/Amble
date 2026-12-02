import type { ReplySpeechFailure } from "./failure";

/** One device speech engine. Absent means this device cannot speak locally. */
export interface ReplySpeechPort {
  /**
   * Returns a cancel function; `onDone` fires once on end, error or cancel. An engine that can tell
   * why speech failed passes the failure; a cancel never does.
   */
  speak(text: string, onDone: (failure?: ReplySpeechFailure) => void): () => void;
}

export interface ReplySpeechControllerOptions {
  /** Called when the reply that is still current fails, so the person learns nothing will play. */
  onFailure?(id: string, failure: ReplySpeechFailure): void;
}

export interface ReplySpeechController {
  readonly supported: boolean;
  getSpeakingId(): string | null;
  subscribe(listener: () => void): () => void;
  /** Starts this reply (replacing any other), or stops it when it is already speaking. */
  toggle(id: string, text: string): void;
  /** Starts this reply, replacing any other. */
  speak(id: string, text: string): void;
  stop(): void;
  dispose(): void;
}

export function createReplySpeechController(
  port: ReplySpeechPort | null,
  options: ReplySpeechControllerOptions = {},
): ReplySpeechController {
  let speakingId: string | null = null;
  let cancel: (() => void) | null = null;
  let disposed = false;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  function stop() {
    const current = cancel;
    cancel = null;
    if (speakingId !== null) {
      speakingId = null;
      emit();
    }
    current?.();
  }

  function speak(id: string, text: string) {
    if (disposed || !port || !text.trim()) return;
    stop();
    speakingId = id;
    emit();
    const stopThis = port.speak(text, (failure) => {
      // A stale completion must not clear a newer reply or report its failure.
      if (speakingId === id && cancel === stopThis) {
        cancel = null;
        speakingId = null;
        emit();
        if (failure && !disposed) options.onFailure?.(id, failure);
      }
    });
    cancel = stopThis;
  }

  return {
    supported: port !== null,
    getSpeakingId: () => speakingId,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    toggle(id, text) {
      if (speakingId === id) stop();
      else speak(id, text);
    },
    speak,
    stop,
    dispose() {
      stop();
      disposed = true;
      listeners.clear();
    },
  };
}
