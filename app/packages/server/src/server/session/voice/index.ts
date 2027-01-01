// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { OwnedOperation, SessionDelivery } from "../owned-subscriptions/index.js";
import { VoiceSession, type VoiceSessionOptions } from "./voice-session.js";
export { createVoiceReceiptWriter, createVoiceReceiptAuthority } from "./receipt-writer.js";

type VoiceMessage = Extract<
  SessionInboundMessage,
  {
    type:
      | "voice_audio_chunk"
      | "abort_request"
      | "audio_played"
      | "set_voice_mode"
      | "dictation_stream_start"
      | "dictation_stream_chunk"
      | "dictation_stream_finish"
      | "dictation_stream_cancel";
  }
>;

interface ActiveVoiceSource {
  voice: VoiceSession;
  owner: OwnedOperation;
  pending: Set<Promise<void>>;
  closing: boolean;
  preparation: Promise<boolean> | null;
}

/** Audio conversations belong to their requesting socket, including bootstrap and finalization. */
export class VoiceSessions {
  private readonly sources = new Map<object, ActiveVoiceSource>();
  private readonly unsubscribe: (() => void) | undefined;

  constructor(
    private readonly options: VoiceSessionOptions,
    private readonly delivery: SessionDelivery,
    private readonly demandChanged: () => void,
  ) {
    this.unsubscribe = options.managedVoice?.onRetire(() => {
      for (const source of this.sources.values()) {
        source.voice.cancel();
        void source.owner.release().catch(() => {});
      }
    });
  }

  dispose() {
    this.unsubscribe?.();
  }

  private deny(message: VoiceMessage): boolean {
    const input =
      message.type === "voice_audio_chunk" ||
      message.type === "dictation_stream_start" ||
      message.type === "dictation_stream_chunk" ||
      message.type === "dictation_stream_finish" ||
      (message.type === "set_voice_mode" && message.enabled);
    if (!input || !this.options.managedVoice || this.options.managedVoice.allowed()) return false;
    // Exhaustion stops new audio; an owned stream may still collect its final authorized text.
    if (
      message.type === "dictation_stream_finish" &&
      this.delivery.currentSource &&
      this.sources.has(this.delivery.currentSource) &&
      this.options.managedVoice.status().usage
    )
      return false;
    const error = this.options.managedVoice.status().code;
    if ("dictationId" in message)
      this.emitDenied({
        type: "dictation_stream_error",
        payload: { dictationId: message.dictationId, error, retryable: false },
      });
    else if (message.type === "set_voice_mode" && message.requestId)
      this.emitDenied({
        type: "set_voice_mode_response",
        payload: {
          requestId: message.requestId,
          enabled: false,
          agentId: message.agentId ?? null,
          accepted: false,
          error,
        },
      });
    else
      this.emitDenied({
        type: "activity_log",
        payload: { id: randomUUID(), timestamp: new Date(), type: "error", content: error },
      });
    return true;
  }

  /**
   * A refusal belongs to the requesting source. The shared session emitter cannot correlate a
   * voice refusal (not a request reply) with its socket, so the frame would be dropped for a
   * modern source; send it through a source-owned operation instead.
   */
  private emitDenied(message: SessionOutboundMessage): void {
    const source = this.delivery.currentSource;
    const active = source ? this.sources.get(source) : undefined;
    if (active && !active.closing) {
      active.owner.emit(message);
      return;
    }
    try {
      const owner = this.delivery.operation(isVoiceOutput, async () => {});
      owner.emit(message);
      void owner.release().catch(() => {});
    } catch {
      this.options.host.emit(message);
    }
  }

  get hasDemand(): boolean {
    return [...this.sources.values()].some((source) => !source.closing);
  }

  handleMessage(message: VoiceMessage): Promise<void> {
    if (this.deny(message)) return Promise.resolve();
    const source = this.delivery.currentSource;
    if (!source) throw new Error("Voice request has no source");
    const existing = this.sources.get(source);
    if (existing?.closing) return existing.owner.release().then(() => this.handleMessage(message));
    const active = existing ?? this.startSource(source);
    if (needsInputAdmission(message) && !active.preparation && this.options.managedVoice?.prepare)
      active.preparation = Promise.resolve().then(() =>
        active.closing ? false : this.options.managedVoice!.prepare!(),
      );
    const pending = Promise.resolve().then(async () => {
      // Every input queued behind the first source waits for the same admission.
      // Stop/cancel operations remain immediate while admission is pending.
      if (needsInputAdmission(message) && active.preparation) {
        if (!(await active.preparation) && !active.closing) {
          this.deny(message);
          return undefined;
        }
      }
      if (active.closing) return this.emitClosingDictationError(message);
      return this.deny(message)
        ? undefined
        : this.dispatch(active.voice, message);
    });
    active.pending.add(pending);
    const finished = () => {
      active.pending.delete(pending);
      this.releaseIdle(active);
      return undefined;
    };
    void pending.then(finished, finished);
    return pending;
  }

  private startSource(source: object): ActiveVoiceSource {
    let releaseDemand: (() => void) | undefined;
    const owner = this.delivery.operation(isVoiceOutput, async () => {
      active.closing = true;
      releaseDemand?.();
      this.demandChanged();
      // Cancel input immediately; restore agent configuration after bootstrap has settled.
      try {
        active.voice.cancel();
      } finally {
        await Promise.allSettled(active.pending);
        await active.voice.cleanup();
      }
      if (this.sources.get(source) === active) this.sources.delete(source);
    });
    const active: ActiveVoiceSource = {
      owner,
      pending: new Set(),
      closing: false,
      preparation: null,
      voice: new VoiceSession({
        ...this.options,
        host: { ...this.options.host, emit: (message) => owner.emit(message) },
        onIdle: () => this.releaseIdle(active),
      }),
    };
    this.sources.set(source, active);
    releaseDemand = this.options.managedVoice?.trackDemand?.();
    this.demandChanged();
    return active;
  }

  private releaseIdle(source: ActiveVoiceSource): void {
    if (source.closing || source.pending.size > 0 || source.voice.hasDemand) return;
    void source.owner
      .release()
      .catch((error) =>
        this.options.logger.error({ err: error }, "Failed to release voice source"),
      );
  }

  private async emitClosingDictationError(message: VoiceMessage): Promise<void> {
    if (
      message.type !== "dictation_stream_start" &&
      message.type !== "dictation_stream_chunk" &&
      message.type !== "dictation_stream_finish"
    ) {
      return;
    }
    let owner: OwnedOperation;
    try {
      owner = this.delivery.operation(isVoiceOutput, () => {});
    } catch {
      // Socket is already detached/closed; nothing can be delivered.
      return;
    }
    try {
      owner.emit({
        type: "dictation_stream_error",
        payload: {
          dictationId: message.dictationId,
          error: "Voice session is closing",
          retryable: true,
        },
      });
    } finally {
      await owner.release();
    }
  }

  private async dispatch(voice: VoiceSession, message: VoiceMessage): Promise<void> {
    switch (message.type) {
      case "voice_audio_chunk":
        return voice.handleAudioChunk(message);
      case "abort_request":
        return voice.handleAbort(message.speechOnly);
      case "audio_played":
        return voice.handleAudioPlayed(message.id);
      case "set_voice_mode":
        return voice.handleSetVoiceMode(
          message.enabled,
          message.agentId,
          message.requestId,
          message.voice,
          message.carPlay,
          message.voiceApprovals,
        );
      case "dictation_stream_start":
        return voice.handleDictationStreamStart(message);
      case "dictation_stream_chunk":
        return voice.handleDictationChunk({
          dictationId: message.dictationId,
          seq: message.seq,
          audioBase64: message.audio,
          format: message.format,
        });
      case "dictation_stream_finish":
        return voice.handleDictationFinish(message.dictationId, message.finalSeq);
      case "dictation_stream_cancel":
        return voice.handleDictationCancel(message.dictationId);
    }
  }
}

function needsInputAdmission(message: VoiceMessage): boolean {
  return (
    message.type === "voice_audio_chunk" ||
    message.type === "dictation_stream_start" ||
    message.type === "dictation_stream_chunk" ||
    message.type === "dictation_stream_finish" ||
    (message.type === "set_voice_mode" && message.enabled)
  );
}

function isVoiceOutput(message: SessionOutboundMessage): boolean {
  switch (message.type) {
    case "audio_output":
    case "transcription_result":
    case "voice_input_state":
    case "set_voice_mode_response":
    case "dictation_stream_ack":
    case "dictation_stream_partial":
    case "dictation_stream_final":
    case "dictation_stream_error":
    case "dictation_stream_finish_accepted":
    case "activity_log":
      return true;
    default:
      return false;
  }
}
