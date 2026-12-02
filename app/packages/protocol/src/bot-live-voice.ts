import { z } from "zod";

// COMPAT(botLiveVoice, ADR-0187): the voice a live bot call speaks with, chosen per bot. Optional on
// `set_voice_mode`; a host without the feature advertises no `botLiveVoice` flag, ignores the field
// and speaks with the voice chosen in Settings > Voice, and the client says so.

export const BotLiveVoiceSchema = z.discriminatedUnion("engine", [
  z.object({ engine: z.literal("local"), speakerId: z.number().int().min(0).max(1000) }),
  z.object({ engine: z.literal("openai"), voice: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/) }),
]);

export type BotLiveVoice = z.infer<typeof BotLiveVoiceSchema>;
