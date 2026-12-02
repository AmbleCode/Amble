import type { Logger } from "pino";
import { Pcm16MonoResampler } from "../agent/pcm16-resampler.js";
import type { SpeechToTextProvider, StreamingTranscriptionSession } from "./speech-provider.js";

/** Reuse the existing local worker; no provider selection, download or credentials here. */
export function createLocalVoiceInput(resolve: () => SpeechToTextProvider | null, logger: Logger) {
  const privateLogger = logger.child({}, { level: "silent" });
  return {
    available: () => resolve()?.id === "local",
    transcribe(
      pcm24k: Buffer,
      options: { language?: string; prompt?: string },
      signal: AbortSignal,
    ): Promise<string> {
      return new Promise((resolveText, reject) => {
        let session: StreamingTranscriptionSession | null = null;
        let settled = false;
        const finish = (text: string | null, code = "VOICE_UNAVAILABLE") => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", cancel);
          try {
            session?.close();
          } catch {
            /* Retired; never expose a native error. */
          }
          if (text === null) reject(new Error(code));
          else resolveText(text);
        };
        const cancel = () => finish(null, "VOICE_CANCELLED");
        signal.addEventListener("abort", cancel, { once: true });
        if (signal.aborted) {
          cancel();
          return;
        }
        try {
          const provider = resolve();
          if (provider?.id !== "local") {
            finish(null);
            return;
          }
          session = provider.createSession({ ...options, logger: privateLogger });
          const selected = session;
          selected.on("error", () => finish(null));
          selected.on("transcript", (event) => {
            if (event.isFinal) finish(event.transcript);
          });
          void selected
            .connect()
            .then(() => {
              if (settled || signal.aborted) {
                selected.close();
                return;
              }
              if (
                !Number.isSafeInteger(selected.requiredSampleRate) ||
                selected.requiredSampleRate < 8000 ||
                selected.requiredSampleRate > 48000
              ) {
                finish(null);
                return;
              }
              const resampler = new Pcm16MonoResampler({
                inputRate: 24_000,
                outputRate: selected.requiredSampleRate,
              });
              // Bound worker IPC messages, using the existing streaming resampler.
              for (let offset = 0; offset < pcm24k.length; offset += 48_000) {
                if (settled || signal.aborted) return;
                selected.appendPcm16(
                  resampler.processChunk(pcm24k.subarray(offset, offset + 48_000)),
                );
              }
              selected.commit();
              return;
            })
            .catch(() => finish(null));
        } catch {
          finish(null);
        }
      });
    },
  };
}
