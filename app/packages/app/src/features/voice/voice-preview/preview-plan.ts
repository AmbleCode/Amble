import type { LocalSpeechModel } from "@getpaseo/protocol/speech/rpc-schemas";
import { kokoroVoicesFor } from "@/features/voice/local-voice-options/kokoro-voices";

/**
 * The text a voice preview speaks until the person sets their own (see test-message.ts). It is
 * never translated: the computer's voices are built to read English.
 */
export const VOICE_PREVIEW_SAMPLE = "Hi, this is how I sound when I read replies aloud in Amble.";

/** Spoken instead of the English sample by a voice that only speaks Chinese well. */
export const VOICE_PREVIEW_SAMPLE_MANDARIN = "你好，这是我朗读回复时的声音。";

/** Why a preview cannot be played for the current selection. */
export type VoicePreviewBlocker =
  | "offline"
  | "saveModel"
  | "saveOpenAi"
  | "modelChecking"
  | "modelDownloading"
  | "modelMissing";

export interface VoicePreviewRequest {
  text: string;
  speakerId?: number;
  speed?: number;
  engine?: string;
  voice?: string;
}

export type VoicePreviewPlan =
  | { kind: "ready"; request: VoicePreviewRequest }
  | { kind: "blocked"; blocker: VoicePreviewBlocker };

/** What the sheet has selected, saved or not. */
export type VoicePreviewSelection =
  | {
      engine: "local";
      /** The model selected in the sheet. */
      modelId: string;
      /** The model the computer speaks with now; it only changes when the sheet is saved. */
      hostModelId: string;
      /** The selected model's catalog entry, when the computer has reported it. */
      model: Pick<LocalSpeechModel, "status"> | undefined;
      modelsLoading: boolean;
      /** Undefined for a model with no known voice table. */
      speakerId: number | undefined;
      speed: number;
    }
  | {
      engine: "openai";
      voice: string;
      /** The provider, key, address or model differ from what the computer has saved. */
      needsSave: boolean;
    };

function blocked(blocker: VoicePreviewBlocker): VoicePreviewPlan {
  return { kind: "blocked", blocker };
}

export function planVoicePreview(
  selection: VoicePreviewSelection,
  connected: boolean,
  text: string = VOICE_PREVIEW_SAMPLE,
): VoicePreviewPlan {
  if (!connected) return blocked("offline");
  if (selection.engine === "openai") {
    if (selection.needsSave) return blocked("saveOpenAi");
    return {
      kind: "ready",
      request: { text, engine: "openai", voice: selection.voice },
    };
  }
  const { model } = selection;
  if (!model && selection.modelsLoading) return blocked("modelChecking");
  if (model && model.status !== "installed") {
    const busy = model.status === "downloading" || model.status === "extracting";
    return blocked(busy ? "modelDownloading" : "modelMissing");
  }
  // The computer would read another model's speaker number from its current model.
  if (selection.modelId !== selection.hostModelId) return blocked("saveModel");
  const picked = kokoroVoicesFor(selection.modelId).find(
    (voice) => voice.speakerId === selection.speakerId,
  );
  // A voice that does not read English well gets a sentence in its own language.
  const sample = picked?.mandarin ? VOICE_PREVIEW_SAMPLE_MANDARIN : picked?.piper?.sample;
  return {
    kind: "ready",
    request: {
      // A message the person wrote is spoken as it is.
      text: sample && text === VOICE_PREVIEW_SAMPLE ? sample : text,
      ...(selection.speakerId !== undefined ? { speakerId: selection.speakerId } : {}),
      speed: selection.speed,
    },
  };
}
