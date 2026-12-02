/** Fallback with no audio output (Node/tests). Web and native have their own files. */
export async function playAudioBase64(
  _base64: string,
  _mimeType: string | null,
  _signal: AbortSignal,
): Promise<void> {
  throw new Error("Audio playback is not available here");
}
