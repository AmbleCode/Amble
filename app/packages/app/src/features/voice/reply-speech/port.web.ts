import type { ReplySpeechPort } from "./controller";
import { deviceVoiceFailure, type ReplySpeechFailure } from "./failure";

/**
 * Browser/Electron speech synthesis. Only an on-device voice is used: a network voice would send
 * the reply text to a third party, which the managed-voice consent gate owns.
 */
export function createDeviceSpeechPort(
  getVoice?: () => string | undefined,
): ReplySpeechPort | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const synth = window.speechSynthesis;
  const localVoice = () => {
    const local = synth.getVoices().filter((voice) => voice.localService);
    // The bot's chosen voice, when it is still installed; otherwise the first on-device voice.
    const chosen = getVoice?.();
    return (
      (chosen ? local.find((voice) => voice.voiceURI === chosen) : undefined) ?? local[0] ?? null
    );
  };
  // Voices load lazily; a non-empty list with no local voice is unavailable.
  if (synth.getVoices().length > 0 && !localVoice()) return null;
  return {
    speak(text, onDone) {
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = localVoice();
      if (voice) utterance.voice = voice;
      let done = false;
      const finish = (failure?: ReplySpeechFailure) => {
        if (done) return;
        done = true;
        onDone(failure);
      };
      utterance.addEventListener("end", () => finish());
      // "canceled" and "interrupted" are this app or the person stopping speech, not a failure.
      utterance.addEventListener("error", (event) =>
        finish(
          event.error === "canceled" || event.error === "interrupted"
            ? undefined
            : deviceVoiceFailure(),
        ),
      );
      synth.speak(utterance);
      return () => {
        if (!done) synth.cancel();
        finish();
      };
    },
  };
}
