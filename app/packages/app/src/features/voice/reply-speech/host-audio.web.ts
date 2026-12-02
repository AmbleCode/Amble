/** Plays base64 audio with an audio element; resolves at the end, rejects on error or abort. */
export function playAudioBase64(
  base64: string,
  mimeType: string | null,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error("Playback stopped"));
    const audio = new Audio(`data:${mimeType ?? "audio/wav"};base64,${base64}`);
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      audio.removeAttribute("src");
      audio.load();
    };
    const abort = () => {
      audio.pause();
      cleanup();
      reject(new Error("Playback stopped"));
    };
    signal.addEventListener("abort", abort);
    audio.addEventListener("ended", () => {
      cleanup();
      resolve();
    });
    audio.addEventListener("error", () => {
      cleanup();
      reject(new Error("Audio could not be played"));
    });
    audio.play().catch((error: unknown) => {
      cleanup();
      reject(error instanceof Error ? error : new Error("Audio could not be played"));
    });
  });
}
