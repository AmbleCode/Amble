import type { Logger } from "pino";
import type {
  SpeechSynthesizeRequest,
  SpeechSynthesizeResponse,
} from "@getpaseo/protocol/speech-synthesize";
import { parsePcmRateFromFormat } from "../../../server/speech/audio.js";
import { OpenAITTS } from "../../../server/speech/providers/openai/tts.js";
import type { SpeechStreamResult } from "../../../server/speech/speech-provider.js";
import { pcm16MonoToWav } from "./wav.js";

// Bot replies are short; this bounds host CPU and the response size.
const MAX_SYNTHESIZE_CHARS = 4000;
const OPENAI_VOICE_NAME = /^[A-Za-z0-9_-]{1,40}$/;
const ENCODED_MIME_TYPES: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  opus: "audio/ogg",
  flac: "audio/flac",
};

/** Per-utterance overrides of the configured Kokoro voice. */
export interface ReadAloudVoiceOptions {
  speakerId?: number;
  speed?: number;
}

/** A provider that can speak with a per-call Kokoro voice (the local engine). */
export interface ReadAloudLocalTts {
  synthesizeSpeech(text: string, voice?: ReadAloudVoiceOptions): Promise<SpeechStreamResult>;
}

export interface ReadAloudDeps {
  logger: Logger;
  /** Local Kokoro, independent of voice mode; null without local speech. */
  resolveLocalTts: () => ReadAloudLocalTts | null;
  /** The engine Voice settings use for speech; read-aloud reuses it for OpenAI-compatible voices. */
  resolveConfiguredTts: () => unknown;
}

function failure(requestId: string, error: string): SpeechSynthesizeResponse {
  return {
    type: "speech.synthesize.response",
    payload: { requestId, audioBase64: null, mimeType: null, error },
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "The voice could not speak this reply.";
}

/** Speaks a reply with a voice on this computer and returns playable audio. */
export function createReadAloudSynthesizer(deps: ReadAloudDeps) {
  async function open(
    msg: SpeechSynthesizeRequest,
    text: string,
  ): Promise<SpeechStreamResult | string> {
    const configured = msg.engine === "openai" ? deps.resolveConfiguredTts() : null;
    if (configured instanceof OpenAITTS) {
      if (msg.voice !== undefined && !OPENAI_VOICE_NAME.test(msg.voice)) {
        return "That voice name is not valid.";
      }
      // One short-lived provider with the chosen voice and the key already saved on this computer.
      const provider =
        msg.voice === undefined
          ? configured
          : new OpenAITTS({ ...configured.getConfig(), voice: msg.voice }, deps.logger);
      return provider.synthesizeSpeech(text);
    }
    // A saved "openai" voice with no OpenAI-compatible server is spoken by the local voice:
    // OpenAI's own speech output was removed and saved choices must keep working.
    if (msg.engine !== undefined && msg.engine !== "local" && msg.engine !== "openai") {
      return "That voice engine is not supported.";
    }
    const local = deps.resolveLocalTts();
    if (!local) return "Local voice is not set up on this computer.";
    return local.synthesizeSpeech(text, {
      ...(msg.speakerId !== undefined ? { speakerId: msg.speakerId } : {}),
      ...(msg.speed !== undefined ? { speed: msg.speed } : {}),
    });
  }

  return async function synthesize(
    msg: SpeechSynthesizeRequest,
  ): Promise<SpeechSynthesizeResponse> {
    const text = msg.text.trim();
    if (!text) return failure(msg.requestId, "There is no text to speak.");
    if (text.length > MAX_SYNTHESIZE_CHARS) {
      return failure(msg.requestId, "That reply is too long to read aloud.");
    }
    try {
      const result = await open(msg, text);
      if (typeof result === "string") return failure(msg.requestId, result);
      const chunks: Buffer[] = [];
      for await (const chunk of result.stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const bytes = Buffer.concat(chunks);
      // Raw PCM (Kokoro, OpenAI "pcm", 24 kHz mono) gets a WAV header; encoded audio passes through.
      const container = result.format.split(";")[0].trim().toLowerCase();
      const raw = container === "pcm";
      const mimeType = raw ? "audio/wav" : (ENCODED_MIME_TYPES[container] ?? null);
      if (!mimeType) {
        return failure(msg.requestId, "The voice engine returned audio this app cannot play.");
      }
      const audio = raw
        ? pcm16MonoToWav(bytes, parsePcmRateFromFormat(result.format) ?? 24000)
        : bytes;
      return {
        type: "speech.synthesize.response",
        payload: {
          requestId: msg.requestId,
          audioBase64: audio.toString("base64"),
          mimeType,
          error: null,
        },
      };
    } catch (error) {
      deps.logger.warn({ err: error }, "Read-aloud synthesis failed");
      return failure(msg.requestId, describeError(error));
    }
  };
}
