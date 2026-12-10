import type { HostSynthesizer } from "@/features/voice/reply-speech/playback/index";
import { classifyHostError, type VoicePreviewFailure } from "./host-error";
import type { VoicePreviewRequest } from "./preview-plan";

export type VoicePreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "playing" }
  | { status: "failed"; failure: VoicePreviewFailure };

export interface VoicePreviewDeps {
  getClient: () => HostSynthesizer | null;
  isConnected: () => boolean;
  play: (base64: string, mimeType: string | null, signal: AbortSignal) => Promise<void>;
}

export interface VoicePreviewController {
  getState: () => VoicePreviewState;
  subscribe: (listener: () => void) => () => void;
  start: (request: VoicePreviewRequest) => Promise<void>;
  /** Ends loading or playback and clears a failure. */
  stop: () => void;
}

const IDLE: VoicePreviewState = { status: "idle" };

export function createVoicePreviewController(deps: VoicePreviewDeps): VoicePreviewController {
  const listeners = new Set<() => void>();
  let state = IDLE;
  let current: AbortController | null = null;

  function publish(next: VoicePreviewState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  function stop(): void {
    current?.abort();
    current = null;
    if (state !== IDLE) publish(IDLE);
  }

  async function start(request: VoicePreviewRequest): Promise<void> {
    current?.abort();
    const attempt = new AbortController();
    current = attempt;
    // A stopped or replaced attempt never changes what is shown.
    const settle = (next: VoicePreviewState) => {
      if (current === attempt) publish(next);
    };
    const fail = (failure: VoicePreviewFailure) => settle({ status: "failed", failure });
    const client = deps.getClient();
    if (!client) return fail("offline");
    publish({ status: "loading" });
    let reply: Awaited<ReturnType<HostSynthesizer["synthesizeSpeech"]>>;
    try {
      reply = await client.synthesizeSpeech(request);
    } catch (error) {
      if (error instanceof Error && error.message === "speech_synthesize_unavailable") {
        return fail("outdated");
      }
      return fail(deps.isConnected() ? "host" : "offline");
    }
    if (current !== attempt) return;
    if (!reply.audioBase64) return fail(classifyHostError(reply.error));
    settle({ status: "playing" });
    try {
      await deps.play(reply.audioBase64, reply.mimeType, attempt.signal);
    } catch {
      return fail("playback");
    }
    settle(IDLE);
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    stop,
  };
}
