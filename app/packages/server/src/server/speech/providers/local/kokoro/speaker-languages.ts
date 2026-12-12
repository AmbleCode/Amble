import type { EspeakVoice } from "./espeak-frontend.js";

// The language each Kokoro v1.0 speaker was trained on, in `voices.bin` order (sherpa-onnx Kokoro
// page). Speakers 0-27 are English, which the bundled frontend speaks. Hindi, Japanese and
// Chinese script, and Japanese and Chinese in general, need a frontend this host does not have.
const ESPEAK_VOICE_BY_SPEAKER = new Map<number, EspeakVoice>([
  [28, "es"],
  [29, "es"],
  [53, "es"],
  [30, "fr-fr"],
  [31, "hi"],
  [32, "hi"],
  [33, "hi"],
  [34, "hi"],
  [35, "it"],
  [36, "it"],
  [42, "pt-br"],
  [43, "pt-br"],
  [44, "pt-br"],
]);

/** The eSpeak voice for a v1.0 speaker, or undefined for English and for unsupported languages. */
export function espeakVoiceForSpeaker(modelId: string, speakerId: number): EspeakVoice | undefined {
  const isV1_0 = modelId === "kokoro-multi-lang-v1_0" || modelId === "kokoro-int8-multi-lang-v1_0";
  return isV1_0 ? ESPEAK_VOICE_BY_SPEAKER.get(speakerId) : undefined;
}
