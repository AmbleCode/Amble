import * as Speech from "expo-speech";
import type { ReplySpeechPort } from "./controller";
import { deviceVoiceFailure, type ReplySpeechFailure } from "./failure";

/** Splits text into pieces no longer than `max`, preferring sentence then word boundaries. */
export function chunkSpeechText(text: string, max: number): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("\n"),
      window.lastIndexOf(" "),
    );
    const end = cut > max / 2 ? cut + 1 : max;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/**
 * iOS (AVSpeechSynthesizer) and Android (the system text-to-speech engine) speech through
 * expo-speech. The engine runs on the device; this code sends the reply text nowhere else. An
 * Android TTS engine the person chose may itself use a network voice, which this build cannot
 * detect. `onDone` fires exactly once on the last chunk's end, stop or error. Long replies are
 * spoken as consecutive chunks because the engines cap input length.
 */
export function createDeviceSpeechPort(
  getVoice?: () => string | undefined,
): ReplySpeechPort | null {
  return {
    speak(text, onDone) {
      const chunks = chunkSpeechText(text, Math.min(Speech.maxSpeechInputLength, 3500));
      let done = false;
      let index = 0;
      const finish = (failure?: ReplySpeechFailure) => {
        if (done) return;
        done = true;
        onDone(failure);
      };
      const next = () => {
        if (done) return;
        const chunk = chunks[index++];
        if (chunk === undefined) return finish();
        Speech.speak(chunk, {
          voice: getVoice?.(),
          onDone: next,
          onStopped: () => finish(),
          onError: () => finish(deviceVoiceFailure()),
        });
      };
      next();
      return () => {
        if (!done) void Speech.stop();
        finish();
      };
    },
  };
}
