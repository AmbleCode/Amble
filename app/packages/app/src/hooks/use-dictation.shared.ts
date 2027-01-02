// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AudioCaptureStartFailure } from "@/audio";
import type { DictationResult } from "@/dictation/result";
import { i18n } from "@/i18n/i18next";

export type DictationStatus =
  | { kind: "idle" }
  | { kind: "recording" }
  | { kind: "paused" }
  | { kind: "waiting" }
  | { kind: "uploading" }
  // `kept`: the composer let go of the recording before it had a transcript.
  | { kind: "failed"; kept?: true }
  // Finished without text; captured audio remains available for retry.
  | Extract<DictationResult, { kind: "empty" }>;

export interface UseDictationOptions {
  serverId?: string | null;
  client: import("@getpaseo/client/internal/daemon-client").DaemonClient | null;
  onTranscript: (text: string, meta: { requestId: string }) => void;
  onPartialTranscript?: (text: string, meta: { requestId: string }) => void;
  onError?: (error: Error) => void;
  onPermanentFailure?: (error: Error, context: { requestId: string }) => void;
  canStart?: () => boolean;
  canConfirm?: () => boolean;
  enableDuration?: boolean;
  /**
   * The chat being dictated into. With it, a recording is kept until it is transcribed or
   * discarded, can be saved, and can start while the computer is unreachable.
   */
  recordingKey?: string;
}

export interface UseDictationResult {
  isRecording: boolean;
  isRecordingActive: () => boolean;
  isProcessing: boolean;
  partialTranscript: string;
  volume: number;
  duration: number;
  error: string | null;
  startError: AudioCaptureStartFailure | null;
  clearStartError: () => void;
  status: DictationStatus;
  startDictation: () => Promise<void>;
  cancelDictation: () => Promise<void>;
  confirmDictation: () => Promise<void>;
  retryFailedDictation: () => Promise<void>;
  discardFailedDictation: () => void;
  canSaveRecording: boolean;
  saveRecording: () => Promise<void>;
  /** Stops recording or transcribing and keeps the recording for a later decision. */
  keepDictation: () => void;
  /** This device's copy of an unfinished recording is still being read back. */
  isRestoring: boolean;
  reset: () => void;
}

export const DURATION_TICK_MS = 1000;
export const PCM_DICTATION_FORMAT = "audio/pcm;rate=16000;bits=16";

export const toError = (error: unknown): Error => {
  if (error instanceof Error) {
    return error;
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return new Error(error);
  }
  return new Error(i18n.t("common.errors.unexpectedDictationError"));
};
