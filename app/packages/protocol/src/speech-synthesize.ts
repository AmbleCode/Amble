import { z } from "zod";

// COMPAT(speechSynthesize, ADR-0187): speak text with a voice on the host (bot read-aloud). Optional
// and Owner-only. A host without the feature advertises no flag and receives no request; a client
// without it never sends one.

export const SpeechSynthesizeRequestSchema = z.object({
  type: z.literal("speech.synthesize.request"),
  requestId: z.string(),
  text: z.string(),
  // Kokoro speaker id and speed; absent keeps the voice chosen in Settings > Voice.
  speakerId: z.number().int().optional(),
  speed: z.number().optional(),
  // "local" (default) or "openai": the voice engine configured in Settings > Voice. `voice` names
  // an OpenAI voice such as "nova" and is ignored by the local engine.
  engine: z.string().optional(),
  voice: z.string().optional(),
});

export const SpeechSynthesizeResponseSchema = z.object({
  type: z.literal("speech.synthesize.response"),
  payload: z.object({
    requestId: z.string(),
    // Base64 audio, null only when `error` is set.
    audioBase64: z.string().nullable(),
    // "audio/wav", "audio/mpeg" and similar.
    mimeType: z.string().nullable(),
    error: z.string().nullable(),
  }),
});

export type SpeechSynthesizeRequest = z.infer<typeof SpeechSynthesizeRequestSchema>;
export type SpeechSynthesizeResponse = z.infer<typeof SpeechSynthesizeResponseSchema>;
