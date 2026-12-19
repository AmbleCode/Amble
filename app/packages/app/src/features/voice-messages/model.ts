// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// src/renderer/src/state/voice.ts at 400e2399 (durationLabel, voicePromptText, voiceFileName, parseVoiceMessage).
// Modified by Amble: TypeScript names and no Hermes transcription route.
export const VOICE_FILE_PREFIX = "voice-message-";
export const MAX_VOICE_MESSAGE_SECONDS = 10 * 60;

/** "0:14", "12:03", "1:02:03". */
export function durationLabel(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** The prompt sent with a voice message, as the phone words it. */
export function voicePromptText(seconds: number, transcript: string): string {
  const length = durationLabel(seconds);
  const words = transcript.trim();
  return words
    ? `[Voice message, ${length}. Transcript:]\n${words}`
    : `[Voice message, ${length}. No transcript: listen to the attached audio file if you can.]`;
}

/** A sent voice message's length and words, or null for any other message. */
export function parseVoiceMessage(text: string): { duration: string; transcript: string } | null {
  const match = /^\[Voice message, (\d+:\d{2}(?::\d{2})?)(?:\.[^\]\n]*)?\][ \t]*(?:\r?\n|$)/.exec(
    text,
  );
  if (!match) return null;
  return { duration: match[1]!, transcript: text.slice(match[0].length).trim() };
}

/** A voice message's file name. */
export function voiceFileName(extension: string, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${VOICE_FILE_PREFIX}${stamp}.${extension}`;
}

export function audioExtensionForMime(mime: string): string {
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("mp4") || mime.includes("m4a")) return "m4a";
  if (mime.includes("wav")) return "wav";
  return "webm";
}
