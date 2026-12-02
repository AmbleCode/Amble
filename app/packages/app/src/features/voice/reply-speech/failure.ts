import {
  classifyHostError,
  type VoicePreviewFailure,
} from "@/features/voice/voice-preview/host-error/index";

/** Why a reply could not be read aloud, with the diagnostic code shown to the person. */
export interface ReplySpeechFailure {
  kind: VoicePreviewFailure;
  code: string;
}

const DEFAULT_CODES: Record<VoicePreviewFailure, string> = {
  offline: "READ_ALOUD_HOST_OFFLINE",
  outdated: "READ_ALOUD_HOST_OUTDATED",
  localNotSetUp: "READ_ALOUD_LOCAL_VOICE_NOT_SET_UP",
  openAiNotSetUp: "READ_ALOUD_OPENAI_NOT_SET_UP",
  openAiFailed: "READ_ALOUD_OPENAI_FAILED",
  addon: "READ_ALOUD_ADDON_FAILED",
  playback: "READ_ALOUD_PLAYBACK_FAILED",
  host: "READ_ALOUD_HOST_FAILED",
};

// The host reports engine failures by code (for example KOKORO_NO_SPEAKABLE_TEXT or ESPEAK_TIMEOUT).
const HOST_CODE = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/;

export function replySpeechFailure(
  kind: VoicePreviewFailure,
  hostError?: string | null,
): ReplySpeechFailure {
  return { kind, code: hostError?.match(HOST_CODE)?.[0] ?? DEFAULT_CODES[kind] };
}

/** The failure when this device's own speech engine reports an error. */
export function deviceVoiceFailure(): ReplySpeechFailure {
  return replySpeechFailure("playback", "READ_ALOUD_DEVICE_VOICE_FAILED");
}

/** The failure for a host reply that carried no audio. */
export function hostReplyFailure(error: string | null): ReplySpeechFailure {
  return replySpeechFailure(classifyHostError(error), error);
}

/** The failure for a synthesize request that threw (old host, lost connection). */
export function hostRequestFailure(error: unknown): ReplySpeechFailure {
  if (error instanceof Error && error.message === "speech_synthesize_unavailable") {
    return replySpeechFailure("outdated");
  }
  return replySpeechFailure("host");
}
