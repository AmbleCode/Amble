// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { LiveCallProviderId } from "@getpaseo/protocol/live-voice";

/**
 * One thing a live call heard, said or needs to report. Providers speak different wire
 * protocols (Gemini Live's own frames; Qwen and Grok the Realtime-shaped events), so each
 * adapter translates its frames into these and the session sees one conversation.
 */
export type LiveCallEvent =
  | { type: "ready" }
  | { type: "audio"; pcm16: Buffer; sampleRate: number }
  | { type: "user_transcript"; text: string }
  | { type: "bot_transcript"; text: string }
  | { type: "interrupted" }
  | { type: "turn_complete" }
  /** The provider cannot take a picture; the call goes on without it. */
  | { type: "image_ignored" }
  | { type: "error"; message: string; code?: string }
  | { type: "closed"; code: number; reason: string };

export interface LiveCallOpenParams {
  provider: LiveCallProviderId;
  model: string;
  voice?: string;
  language?: string;
  instructions: string;
}

/**
 * A provider's conversation, in that provider's own wire format. Instances keep whatever
 * state a protocol needs (Grok's 16→24 kHz upsampler, Qwen's audio-before-image rule), so one
 * belongs to exactly one connection.
 */
export interface LiveCallProtocol {
  /** Where to open the socket and which headers authenticate it. */
  connect(): { url: string; headers: Record<string, string> };
  /** The frames that open the conversation, in order. */
  setupFrames(): string[];
  /** One microphone chunk, already base64 PCM16 at 16 kHz. */
  audioFrame(base64Pcm16: string): string;
  /** The user muted mid-sentence: end the turn now. */
  audioEndFrame(): string | null;
  /** The user asked the model to stop speaking; null when the provider has no such frame. */
  cancelFrame(): string | null;
  /** A still photo; empty when the provider documents no picture input. */
  imageFrames(base64Image: string, mimeType: string): string[];
  /** A frame worth sending on a quiet call, or null when the provider needs none. */
  keepAliveFrame(nowMs: number): string | null;
  /** Decodes one server frame into zero or more events. Unknown frames decode to none. */
  decode(raw: string): LiveCallEvent[];
}

/**
 * The socket a live call runs on. A test substitutes a fake; production opens `wss:`.
 */
export interface LiveCallTransport {
  connect(): Promise<void>;
  send(text: string): void;
  close(): void;
  onMessage(handler: (data: string) => void): void;
  onClose(handler: (event: { code: number; reason: string }) => void): void;
  onError(handler: (error: Error) => void): void;
}

export interface LiveCallResolvedConfig {
  provider: LiveCallProviderId;
  model: string;
  voice?: string;
  apiKey: string;
  /** Where the key came from, for the log line (never the key itself). */
  keySource: "config" | "env";
}
