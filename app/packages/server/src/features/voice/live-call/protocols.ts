// Modified by Amble Contributors. See app/MODIFICATIONS.md.
//
// The wire formats a speech-to-speech call speaks. Gemini Live has its own frames; Qwen Live
// and Grok Live both follow the Realtime-shaped event contract. Each adapter encodes the
// call's messages and decodes the provider's into one set of `LiveCallEvent`s, so the session
// above them is the same for every provider.
//
// Behaviour ported from the MIT-licensed reference recorded in legal/third-party-notices.txt:
// the setup fields, the 16 kHz in / 24 kHz out PCM formats, the provider's turn detection,
// Qwen's audio-before-image rule and quiet-session keepalive, and the transcript and audio
// events each provider sends.

import type { LiveCallProviderId } from "@getpaseo/protocol/live-voice";
import { sampleRateFromMimeType } from "@getpaseo/protocol/live-voice";

import type { LiveCallEvent, LiveCallOpenParams, LiveCallProtocol } from "./types.js";

const GEMINI_INPUT_SAMPLE_RATE = 16_000;
const GEMINI_OUTPUT_SAMPLE_RATE = 24_000;
const REALTIME_INPUT_SAMPLE_RATE = 24_000;
const REALTIME_OUTPUT_SAMPLE_RATE = 24_000;
/** DashScope ends a session after 300 s without a reply or a settings update. */
const QWEN_KEEPALIVE_INTERVAL_MS = 120_000;

const DEFAULT_MODELS: Record<LiveCallProviderId, string> = {
  gemini: "models/gemini-live-2.5",
  qwen: "qwen3-omni-flash-realtime",
  grok: "grok-voice-latest",
};

export const DEFAULT_LIVE_CALL_MODELS = DEFAULT_MODELS;

function encodeFrame(frame: Record<string, unknown>): string {
  return JSON.stringify(frame);
}

function parseFrame(raw: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function qualifiedGeminiModel(model: string): string {
  return model.startsWith("models/") ? model : `models/${model}`;
}

// ---------------------------------------------------------------------------------------------
// Gemini Live: v1beta BidiGenerateContent
// ---------------------------------------------------------------------------------------------

function createGeminiProtocol(
  params: LiveCallOpenParams & { apiKey: string; endpoint?: string },
): LiveCallProtocol {
  const model = qualifiedGeminiModel(params.model || DEFAULT_MODELS.gemini);
  const endpoint =
    params.endpoint ??
    `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(params.apiKey)}`;

  const session: Record<string, unknown> = {
    model,
    generationConfig: {
      responseModalities: ["AUDIO"],
      ...(params.voice
        ? { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: params.voice } } } }
        : {}),
    },
    systemInstruction: { parts: [{ text: params.instructions }] },
    realtimeInputConfig: {
      automaticActivityDetection: { disabled: false },
      // The user's speech always interrupts the model: it must never talk over them.
      activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
    },
    contextWindowCompression: { slidingWindow: {} },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };

  return {
    connect: () => ({ url: endpoint, headers: {} }),
    setupFrames: () => [encodeFrame({ setup: session })],
    audioFrame: (base64Pcm16) =>
      encodeFrame({
        realtimeInput: {
          audio: { mimeType: `audio/pcm;rate=${GEMINI_INPUT_SAMPLE_RATE}`, data: base64Pcm16 },
        },
      }),
    audioEndFrame: () => encodeFrame({ realtimeInput: { audioStreamEnd: true } }),
    // Gemini cancels the model's speech when it hears the user start, and has no frame of its
    // own for a client-side cancel.
    cancelFrame: () => null,
    imageFrames: (base64Image, mimeType) => [
      encodeFrame({ realtimeInput: { video: { mimeType, data: base64Image } } }),
    ],
    keepAliveFrame: () => null,
    decode: decodeGeminiFrame,
  };
}

function decodeGeminiAudioParts(parts: unknown, events: LiveCallEvent[]): void {
  if (!Array.isArray(parts)) return;
  for (const rawPart of parts) {
    const part = asRecord(rawPart);
    const inline = asRecord(part?.inlineData);
    const mime = asString(inline?.mimeType);
    const data = asString(inline?.data);
    if (!inline || !mime || !data || !mime.startsWith("audio/pcm")) continue;
    const pcm16 = Buffer.from(data, "base64");
    if (pcm16.length === 0) continue;
    events.push({
      type: "audio",
      pcm16,
      sampleRate: sampleRateFromMimeType(mime) ?? GEMINI_OUTPUT_SAMPLE_RATE,
    });
  }
}

function decodeGeminiFrame(raw: string): LiveCallEvent[] {
  const frame = parseFrame(raw);
  if (!frame) return [];
  const events: LiveCallEvent[] = [];
  if (frame.setupComplete !== undefined) events.push({ type: "ready" });

  const content = asRecord(frame.serverContent);
  if (content) {
    decodeGeminiAudioParts(asRecord(content.modelTurn)?.parts, events);
    const input = asString(asRecord(content.inputTranscription)?.text);
    if (input) events.push({ type: "user_transcript", text: input });
    const output = asString(asRecord(content.outputTranscription)?.text);
    if (output) events.push({ type: "bot_transcript", text: output });
    if (content.interrupted === true) events.push({ type: "interrupted" });
    if (content.turnComplete === true) events.push({ type: "turn_complete" });
  }

  if (asRecord(frame.goAway)) {
    events.push({ type: "closed", code: 1000, reason: "provider went away" });
  }
  return events;
}

// ---------------------------------------------------------------------------------------------
// 16 kHz capture as 24 kHz PCM16, by linear interpolation (three samples for every two). The
// stream's position carries over between chunks, so no chunk restarts the 3:2 step.
// ---------------------------------------------------------------------------------------------

interface UpsamplerState {
  last: number | null;
  position: number;
}

function upsamplePcm16(pcm16: Buffer, state: UpsamplerState): Buffer {
  const count = Math.floor(pcm16.length / 2);
  if (count === 0) return Buffer.alloc(0);
  const hasHeld = state.last !== null;
  const samples: number[] = [];
  if (hasHeld) samples.push(state.last as number);
  for (let index = 0; index < count; index += 1) {
    samples.push(pcm16.readInt16LE(index * 2));
  }
  const output: number[] = [];
  let numerator = state.position;
  for (;;) {
    const lower = Math.floor(numerator / 3);
    const fraction = numerator % 3;
    const upper = fraction === 0 ? lower : lower + 1;
    if (upper >= samples.length) break;
    const value = Math.round(samples[lower] + ((samples[upper] - samples[lower]) * fraction) / 3);
    output.push(Math.max(-32768, Math.min(32767, value)));
    numerator += 2;
  }
  // The next chunk's first sample is this chunk's last one, so its outputs continue from
  // there: how far past that seam (in thirds of a sample) the next output falls carries over.
  const seam = 3 * (samples.length - 1);
  state.position = Math.max(0, Math.min(2, numerator - seam));
  state.last = pcm16.readInt16LE((count - 1) * 2);
  const buffer = Buffer.alloc(output.length * 2);
  output.forEach((sample, index) => buffer.writeInt16LE(sample, index * 2));
  return buffer;
}

/** 0.8 s of PCM16 silence at 24 kHz: longer than the turn detector's silence window. */
const REALTIME_SILENCE = Buffer.alloc(Math.round(REALTIME_INPUT_SAMPLE_RATE * 0.8) * 2);

// ---------------------------------------------------------------------------------------------
// Qwen Live and Grok Live: the Realtime-shaped event contract
// ---------------------------------------------------------------------------------------------

interface RealtimeProtocolOptions {
  provider: "qwen" | "grok";
  params: LiveCallOpenParams & { apiKey: string; endpoint?: string };
}

function createRealtimeProtocol(options: RealtimeProtocolOptions): LiveCallProtocol {
  const { provider, params } = options;
  const model = params.model || DEFAULT_MODELS[provider];
  const upsampler: UpsamplerState = { last: null, position: 0 };
  // Qwen commits a picture with the audio buffer and takes one only after some audio.
  let sentAudio = false;
  let setupApplied = false;
  let lastActivityAt = Date.now();

  const endpoint =
    params.endpoint ??
    (provider === "grok"
      ? `wss://api.x.ai/v1/realtime?model=${encodeURIComponent(model)}`
      : `wss://dashscope.aliyuncs.com/api-ws/v1/realtime?model=${encodeURIComponent(model)}`);

  const sessionUpdate = (): string => {
    if (provider === "grok") {
      return encodeFrame({
        type: "session.update",
        session: {
          instructions: params.instructions,
          // Fast replies: this is a conversation, not a research task.
          reasoning: { effort: "none" },
          turn_detection: {
            type: "server_vad",
            silence_duration_ms: 700,
            prefix_padding_ms: 300,
          },
          audio: {
            input: {
              format: { type: "audio/pcm", rate: REALTIME_INPUT_SAMPLE_RATE },
              transcription: { model: "grok-transcribe" },
            },
            output: { format: { type: "audio/pcm", rate: REALTIME_OUTPUT_SAMPLE_RATE } },
          },
          ...(params.voice ? { voice: params.voice } : {}),
        },
      });
    }
    return encodeFrame({
      type: "session.update",
      session: {
        modalities: ["text", "audio"],
        instructions: params.instructions,
        audio: {
          input: { format: { type: "pcm", sample_rate: GEMINI_INPUT_SAMPLE_RATE } },
          output: {
            format: { type: "pcm", sample_rate: REALTIME_OUTPUT_SAMPLE_RATE },
            ...(params.voice ? { voice: params.voice } : {}),
          },
        },
        input_audio_transcription: { model: "qwen3-asr-flash-realtime" },
        turn_detection: { type: "server_vad", threshold: 0.5, silence_duration_ms: 800 },
      },
    });
  };

  const appendAudio = (base64: string): string =>
    encodeFrame({ type: "input_audio_buffer.append", audio: base64 });

  return {
    connect: () => ({
      url: endpoint,
      headers: { Authorization: `Bearer ${params.apiKey}` },
    }),
    setupFrames: () => [sessionUpdate()],
    audioFrame: (base64Pcm16) => {
      sentAudio = true;
      lastActivityAt = Date.now();
      if (provider === "qwen") return appendAudio(base64Pcm16);
      const upsampled = upsamplePcm16(Buffer.from(base64Pcm16, "base64"), upsampler);
      return appendAudio(upsampled.toString("base64"));
    },
    audioEndFrame: () => {
      upsampler.last = null;
      upsampler.position = 0;
      if (provider === "qwen") {
        // One second of silence ends a muted turn through Qwen's own detector.
        return appendAudio(Buffer.alloc(32_000).toString("base64"));
      }
      return appendAudio(REALTIME_SILENCE.toString("base64"));
    },
    cancelFrame: () => encodeFrame({ type: "response.cancel" }),
    imageFrames: (base64Image) => {
      // xAI documents no picture input: nothing is sent and the call says so.
      if (provider === "grok") return [];
      if (!sentAudio) {
        sentAudio = true;
        return [
          appendAudio(Buffer.alloc(3_200).toString("base64")),
          encodeFrame({ type: "input_image_buffer.append", image: base64Image }),
        ];
      }
      return [encodeFrame({ type: "input_image_buffer.append", image: base64Image })];
    },
    keepAliveFrame: (nowMs) => {
      if (provider !== "qwen" || !setupApplied) return null;
      if (nowMs - lastActivityAt < QWEN_KEEPALIVE_INTERVAL_MS) return null;
      lastActivityAt = nowMs;
      return sessionUpdate();
    },
    decode(raw) {
      const frame = parseFrame(raw);
      const type = asString(frame?.type);
      if (!frame || !type) return [];
      if (type === "session.updated") {
        setupApplied = true;
        lastActivityAt = Date.now();
        return [{ type: "ready" }];
      }
      if (type === "response.created") {
        lastActivityAt = Date.now();
        return [];
      }
      return decodeRealtimeEvent(frame, type, () => {
        lastActivityAt = Date.now();
      });
    },
  };
}

function decodeRealtimeEvent(
  frame: Record<string, unknown>,
  type: string,
  touch: () => void,
): LiveCallEvent[] {
  switch (type) {
    case "response.audio.delta":
    case "response.output_audio.delta":
      return decodeRealtimeAudio(frame, touch);
    case "response.audio_transcript.delta":
    case "response.output_audio_transcript.delta":
    case "response.text.delta": {
      const delta = asString(frame.delta);
      return delta ? [{ type: "bot_transcript", text: delta }] : [];
    }
    case "conversation.item.input_audio_transcription.completed": {
      const transcript = asString(frame.transcript);
      return transcript ? [{ type: "user_transcript", text: transcript }] : [];
    }
    case "input_audio_buffer.speech_started":
      return [{ type: "interrupted" }];
    case "response.done":
      return decodeRealtimeResponseDone(frame, touch);
    case "error": {
      const error = asRecord(frame.error);
      const message =
        asString(error?.message) ?? asString(frame.message) ?? "the provider reported an error";
      const code = asString(error?.code) ?? undefined;
      return [{ type: "error", message, ...(code ? { code } : {}) }];
    }
    default:
      return [];
  }
}

function decodeRealtimeAudio(
  frame: Record<string, unknown>,
  touch: () => void,
): LiveCallEvent[] {
  const delta = asString(frame.delta);
  if (!delta) return [];
  touch();
  return [
    {
      type: "audio",
      pcm16: Buffer.from(delta, "base64"),
      sampleRate: REALTIME_OUTPUT_SAMPLE_RATE,
    },
  ];
}

function decodeRealtimeResponseDone(
  frame: Record<string, unknown>,
  touch: () => void,
): LiveCallEvent[] {
  touch();
  const events: LiveCallEvent[] = [];
  const response = asRecord(frame.response);
  if (asString(response?.status) === "failed") {
    const reason = asString(asRecord(response?.status_details)?.error) ?? "response failed";
    events.push({ type: "error", message: reason });
  }
  events.push({ type: "turn_complete" });
  return events;
}

export function createLiveCallProtocol(
  provider: LiveCallProviderId,
  params: LiveCallOpenParams & { apiKey: string; endpoint?: string },
): LiveCallProtocol {
  switch (provider) {
    case "gemini":
      return createGeminiProtocol(params);
    case "qwen":
    case "grok":
      return createRealtimeProtocol({ provider, params });
  }
}
