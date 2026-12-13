// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

// COMPAT(liveVoice, 2026-12-13): a speech-to-speech call runs the conversation at a
// provider's realtime endpoint instead of transcribing, asking the agent and speaking the
// reply. Additive on `set_voice_mode`: a computer that does not advertise `liveVoice` ignores
// the field and keeps the classic voice mode, and an app without it never sends one. The
// provider key stays on the computer; neither audio nor a key goes through a relay.

export const LiveCallProviderIdSchema = z.enum(["gemini", "qwen", "grok"]);
export type LiveCallProviderId = z.infer<typeof LiveCallProviderIdSchema>;

export const LIVE_CALL_PROVIDER_IDS = LiveCallProviderIdSchema.options;

/** Which providers this build knows how to open a call with. */
export const LiveCallRequestSchema = z
  .object({
    provider: LiveCallProviderIdSchema,
    model: z.string().trim().min(1).max(120).optional(),
    voice: z.string().trim().min(1).max(60).optional(),
    language: z.string().trim().min(2).max(20).optional(),
  })
  .strict();
export type LiveCallRequest = z.infer<typeof LiveCallRequestSchema>;

/**
 * The user's spoken Stop and End lists for one call, so the computer can consume a command
 * instead of sending it to the agent. Absent keeps the classic behaviour (nothing is
 * consumed locally).
 */
export const VoiceSpokenPhrasesSchema = z
  .object({
    stop: z.array(z.string().max(120)).max(40),
    end: z.array(z.string().max(120)).max(40),
  })
  .strict();
export type VoiceSpokenPhrases = z.infer<typeof VoiceSpokenPhrasesSchema>;

/** What one live call reports for its transcript, one caption at a time. */
export const LiveCallCaptionSchema = z
  .object({
    role: z.enum(["you", "bot"]),
    text: z.string().max(4000),
    final: z.boolean(),
  })
  .strict();
export type LiveCallCaption = z.infer<typeof LiveCallCaptionSchema>;

/** The command a call carried out itself rather than sending. */
export const VoiceSpokenCommandSchema = z.enum(["stop", "end"]);
export type VoiceSpokenCommand = z.infer<typeof VoiceSpokenCommandSchema>;

/**
 * Why a computer cannot open a live call right now, for the settings row: the call is off,
 * the provider has no key, or the provider is not reachable. `null` means ready.
 */
export const LiveCallUnavailableCodeSchema = z.enum([
  "off",
  "provider_off",
  "missing_key",
  "not_reachable",
  "unsupported_provider",
]);
export type LiveCallUnavailableCode = z.infer<typeof LiveCallUnavailableCodeSchema>;

/**
 * The most a photo carries into a call. A phone camera frame is well under this; the bound
 * keeps a stray file from reaching a provider.
 */
export const LIVE_CALL_IMAGE_MAX_BYTES = 6 * 1024 * 1024;

/** What the app shows above the call and in Settings > Voice. */
export const LIVE_CALL_PROVIDER_LABELS: Record<LiveCallProviderId, string> = {
  gemini: "Gemini Live",
  qwen: "Qwen Live",
  grok: "Grok Live",
};

/** `audio/pcm;rate=24000` → 24000. */
export function sampleRateFromMimeType(mime: string): number | null {
  for (const parameter of mime.split(";").slice(1)) {
    const [rawName, rawValue] = parameter.split("=");
    if (rawName?.trim().toLowerCase() !== "rate") continue;
    const rate = Number(rawValue?.trim());
    if (Number.isFinite(rate) && rate > 0) return rate;
  }
  return null;
}
