// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { EventEmitter } from "node:events";
import type pino from "pino";
import type { OpenAI } from "openai";
import type { TranscriptionCreateParamsNonStreaming } from "openai/resources/audio/transcriptions";
import { writeFile, unlink } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { v4 } from "uuid";
import { inferAudioExtension } from "../../../agent/audio-utils.js";
import { normalizePcm16lePeakGain } from "../../audio.js";
import type {
  LogprobToken,
  SpeechToTextProvider,
  StreamingTranscriptionSession,
  TranscriptionResult,
} from "../../speech-provider.js";
import {
  createOpenAiClient,
  isGptTranscribeModel,
  resolveOpenAiClientTarget,
  resolveOpenAiSttModel,
} from "./config.js";

export type { LogprobToken, TranscriptionResult };

export interface STTConfig {
  apiKey?: string;
  baseUrl?: string;
  model?:
    | "gpt-transcribe"
    | "whisper-1"
    | "gpt-4o-transcribe"
    | "gpt-4o-mini-transcribe"
    | (string & {});
  confidenceThreshold?: number; // Default: -3.0
  managed?: {
    maximumAudioMs(): number;
    transcribe(
      wav: Buffer,
      options: { language?: string; prompt?: string },
      signal: AbortSignal,
    ): Promise<{ text: string; publishUsage(): void }>;
  };
}

type TranscriptionCreateRequest = TranscriptionCreateParamsNonStreaming<"json"> & {
  languages?: string[];
};

function normalizeIso639Language(language: string | undefined): string | undefined {
  if (language === undefined) {
    return undefined;
  }
  const trimmed = language.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "auto") {
    return undefined;
  }
  const primarySubtag = trimmed.split(/[-_]/)[0]?.toLowerCase() ?? "";
  return primarySubtag === "" ? undefined : primarySubtag;
}

function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === "object" && value !== null;
}

function firstLanguageCode(response: unknown): string | undefined {
  if (!isObject(response)) {
    return undefined;
  }
  if (Array.isArray(response.languages) && response.languages.length > 0) {
    const first = response.languages[0];
    if (isObject(first) && typeof first.code === "string" && first.code.trim().length > 0) {
      return first.code;
    }
  }
  if (typeof response.language === "string" && response.language.trim().length > 0) {
    return response.language;
  }
  return undefined;
}

function isLogprobToken(value: unknown): value is LogprobToken {
  if (!isObject(value)) {
    return false;
  }
  if (typeof value.token !== "string") {
    return false;
  }
  if (typeof value.logprob !== "number") {
    return false;
  }
  if (value.bytes === undefined) {
    return true;
  }
  return Array.isArray(value.bytes) && value.bytes.every((entry) => typeof entry === "number");
}

function isLogprobTokenArray(value: unknown): value is LogprobToken[] {
  return Array.isArray(value) && value.every((entry) => isLogprobToken(entry));
}

function isAudioTooShortError(message: string): boolean {
  return /audio file is too short|minimum audio length/i.test(message);
}

const OPENAI_STT_SAMPLE_RATE = 16000;
// 10 min at 16 kHz mono PCM16 is ~19.2 MB (+44 B WAV header), safely under OpenAI's 25 MB limit.
const OPENAI_STT_AUTO_COMMIT_SECONDS = 600;
// The session's own cap sits just past the dictation manager's, so the two never both commit.
const OPENAI_STT_MAX_SEGMENT_BYTES =
  (OPENAI_STT_AUTO_COMMIT_SECONDS + 5) * OPENAI_STT_SAMPLE_RATE * 2;
// The managed service meters audio at this rate.
const MANAGED_STT_SAMPLE_RATE = 24000;

export class OpenAISTT implements SpeechToTextProvider {
  private readonly openaiClient: (() => Promise<OpenAI>) | null;
  private readonly config: STTConfig;
  private readonly resolvedModel: string;
  private readonly logger: pino.Logger;
  public readonly id: string;

  constructor(sttConfig: STTConfig, parentLogger: pino.Logger) {
    this.config = sttConfig;
    this.id = sttConfig.managed ? "lyre" : "openai";
    this.logger = parentLogger.child({ module: "agent", provider: "openai", component: "stt" });
    const target = resolveOpenAiClientTarget(sttConfig);
    this.resolvedModel = resolveOpenAiSttModel(target.endpointKind, sttConfig.model);
    this.openaiClient = sttConfig.managed ? null : createOpenAiClient(target);
    this.logger.info({ model: this.resolvedModel }, "STT (OpenAI) initialized");
  }

  public createSession(params: {
    logger: pino.Logger;
    language?: string;
    prompt?: string;
  }): StreamingTranscriptionSession {
    const emitter = new EventEmitter();
    const logger = params.logger.child({ provider: "openai", component: "stt-session" });
    const requiredSampleRate = this.config.managed
      ? MANAGED_STT_SAMPLE_RATE
      : OPENAI_STT_SAMPLE_RATE;

    let connected = false;
    let segmentId = v4();
    let previousSegmentId: string | null = null;
    let pcmChunks: Buffer[] = [];
    const transcribeAudio = this.transcribeAudioInternal.bind(this);
    const managed = this.config.managed;
    let lifetime = new AbortController();
    let queued: Promise<void> = Promise.resolve();
    let pendingBytes = 0;
    let bufferedBytes = 0;

    const convertPCMToWavBuffer = (pcmBuffer: Buffer): Buffer => {
      const headerSize = 44;
      const channels = 1;
      const bitsPerSample = 16;
      const sampleRate = requiredSampleRate;
      const wavBuffer = Buffer.alloc(headerSize + pcmBuffer.length);
      const byteRate = (sampleRate * channels * bitsPerSample) / 8;
      const blockAlign = (channels * bitsPerSample) / 8;

      wavBuffer.write("RIFF", 0);
      wavBuffer.writeUInt32LE(36 + pcmBuffer.length, 4);
      wavBuffer.write("WAVE", 8);
      wavBuffer.write("fmt ", 12);
      wavBuffer.writeUInt32LE(16, 16);
      wavBuffer.writeUInt16LE(1, 20);
      wavBuffer.writeUInt16LE(channels, 22);
      wavBuffer.writeUInt32LE(sampleRate, 24);
      wavBuffer.writeUInt32LE(byteRate, 28);
      wavBuffer.writeUInt16LE(blockAlign, 32);
      wavBuffer.writeUInt16LE(bitsPerSample, 34);
      wavBuffer.write("data", 36);
      wavBuffer.writeUInt32LE(pcmBuffer.length, 40);
      pcmBuffer.copy(wavBuffer, 44);

      return wavBuffer;
    };

    const session: StreamingTranscriptionSession = {
      requiredSampleRate,
      ...(managed ? {} : { preferredAutoCommitSeconds: OPENAI_STT_AUTO_COMMIT_SECONDS }),
      async connect() {
        connected = true;
      },
      appendPcm16(chunk: Buffer) {
        if (!connected) {
          emitter.emit("error", new Error("STT session not connected"));
          return;
        }
        const maximum = managed
          ? Math.max(
              0,
              Math.floor(Math.min(120_000, managed.maximumAudioMs()) * 24) * 2 - pendingBytes,
            )
          : OPENAI_STT_MAX_SEGMENT_BYTES;
        const room = Math.max(0, maximum - bufferedBytes);
        const accepted = chunk.subarray(0, Math.min(chunk.length, room) & ~1);
        if (accepted.length > 0) {
          pcmChunks.push(accepted);
          bufferedBytes += accepted.length;
        }
        if (bufferedBytes && bufferedBytes >= maximum) session.commit();
      },
      commit() {
        if (!connected) {
          emitter.emit("error", new Error("STT session not connected"));
          return;
        }

        const committedId = segmentId;
        const prev = previousSegmentId;
        const committedPcm = Buffer.concat(pcmChunks);
        pcmChunks = [];
        bufferedBytes = 0;
        previousSegmentId = committedId;
        segmentId = v4();
        const owner = lifetime;
        pendingBytes += committedPcm.length;
        emitter.emit("committed", { segmentId: committedId, previousSegmentId: prev });

        const transcribeCommitted = async () => {
          try {
            if (!connected || owner.signal.aborted) return undefined;
            if (committedPcm.length === 0) {
              emitter.emit("transcript", {
                segmentId: committedId,
                transcript: "",
                isFinal: true,
                language: params.language,
                isLowConfidence: true,
              });
              return undefined;
            }

            const wav = convertPCMToWavBuffer(
              managed ? committedPcm : normalizePcm16lePeakGain(committedPcm),
            );
            const managedResult = managed
              ? await managed.transcribe(
                  wav,
                  { language: params.language, prompt: params.prompt },
                  owner.signal,
                )
              : null;
            const result: TranscriptionResult = managedResult
              ? { text: managedResult.text, isLowConfidence: false }
              : await transcribeAudio(
                  wav,
                  "audio/wav",
                  params.language,
                  logger,
                  params.prompt,
                  owner.signal,
                );
            if (!connected || owner.signal.aborted) return undefined;
            emitter.emit("transcript", {
              segmentId: committedId,
              transcript: result.text,
              isFinal: true,
              language: result.language,
              logprobs: result.logprobs,
              avgLogprob: result.avgLogprob,
              isLowConfidence: result.isLowConfidence,
            });
            managedResult?.publishUsage();
          } catch (err) {
            if (!connected || owner.signal.aborted) return undefined;
            const message = err instanceof Error ? err.message : String(err);
            if (!managed && isAudioTooShortError(message)) {
              logger.debug(
                { segmentId: committedId, bytes: committedPcm.length, error: message },
                "Ignoring too-short OpenAI audio segment",
              );
              emitter.emit("transcript", {
                segmentId: committedId,
                transcript: "",
                isFinal: true,
                language: params.language,
                isLowConfidence: true,
              });
              return undefined;
            }
            emitter.emit(
              "error",
              managed
                ? new Error(
                    message === "VOICE_VERIFICATION_REQUIRED"
                      ? "VOICE_VERIFICATION_REQUIRED"
                      : "VOICE_UNAVAILABLE",
                  )
                : err,
            );
          } finally {
            pendingBytes = Math.max(0, pendingBytes - committedPcm.length);
          }
          return undefined;
        };
        queued = queued.catch(() => {}).then(transcribeCommitted);
      },
      clear() {
        // clear() trims an uncommitted silence tail. Submitted segments
        // still belong to this session; close owns cancellation of those requests.
        pcmChunks = [];
        bufferedBytes = 0;
        segmentId = v4();
      },
      close() {
        lifetime.abort();
        connected = false;
        pcmChunks = [];
        bufferedBytes = 0;
      },
      on(event: string, handler: (...args: never[]) => void) {
        emitter.on(event, handler as (...args: unknown[]) => void);
        return undefined;
      },
    };
    return session;
  }

  private async transcribeAudioInternal(
    audioBuffer: Buffer,
    format: string,
    language: string | undefined,
    logger: pino.Logger,
    prompt?: string,
    signal?: AbortSignal,
  ): Promise<TranscriptionResult> {
    const startTime = Date.now();
    let tempFilePath: string | null = null;

    try {
      const ext = inferAudioExtension(format);
      tempFilePath = join(tmpdir(), `audio-${v4()}.${ext}`);
      await writeFile(tempFilePath, audioBuffer);

      logger.debug({ tempFilePath, bytes: audioBuffer.length }, "Transcribing audio file");

      const modelToUse = this.resolvedModel;
      const usesGptTranscribeProtocol = isGptTranscribeModel(modelToUse);
      const supportsLogprobs =
        usesGptTranscribeProtocol ||
        modelToUse === "gpt-4o-transcribe" ||
        modelToUse === "gpt-4o-mini-transcribe";
      const includeLogprobs: ["logprobs"] = ["logprobs"];
      const normalizedLanguage = normalizeIso639Language(language);

      if (!this.openaiClient) throw new Error("VOICE_SETUP_REQUIRED");
      const request: TranscriptionCreateRequest = {
        file: await import("fs").then((fs) => fs.createReadStream(tempFilePath!)),
        model: modelToUse,
        ...(prompt ? { prompt } : {}),
        ...(supportsLogprobs ? { include: includeLogprobs } : {}),
        response_format: "json",
      };
      if (normalizedLanguage) {
        if (usesGptTranscribeProtocol) {
          request.languages = [normalizedLanguage];
        } else {
          request.language = normalizedLanguage;
        }
      }

      const openai = await this.openaiClient();
      // The abort signal travels as the request options.
      const response = await openai.audio.transcriptions.create(request, { signal });

      const duration = Date.now() - startTime;
      const confidenceThreshold = this.config.confidenceThreshold ?? -3.0;

      let avgLogprob: number | undefined;
      let isLowConfidence = false;
      const logprobs =
        supportsLogprobs && isObject(response) && isLogprobTokenArray(response.logprobs)
          ? response.logprobs
          : undefined;

      if (logprobs && logprobs.length > 0) {
        const totalLogprob = logprobs.reduce((sum, token) => sum + token.logprob, 0);
        avgLogprob = totalLogprob / logprobs.length;
        isLowConfidence = avgLogprob < confidenceThreshold;

        if (isLowConfidence) {
          logger.debug(
            {
              avgLogprob,
              threshold: confidenceThreshold,
              text: response.text,
              tokenLogprobs: logprobs.map((t) => `${t.token}:${t.logprob.toFixed(2)}`).join(", "),
            },
            "Low confidence transcription detected",
          );
        }
      }

      logger.debug({ duration, text: response.text, avgLogprob }, "Transcription complete");

      return {
        text: response.text,
        duration: duration,
        logprobs: logprobs,
        avgLogprob: avgLogprob,
        isLowConfidence: isLowConfidence,
        language: firstLanguageCode(response),
      };
    } catch (error) {
      logger.error({ err: error }, "Transcription error");
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`STT transcription failed: ${message}`, { cause: error });
    } finally {
      if (tempFilePath) {
        try {
          await unlink(tempFilePath);
        } catch {
          logger.warn({ tempFilePath }, "Failed to clean up temp file");
        }
      }
    }
  }
}
