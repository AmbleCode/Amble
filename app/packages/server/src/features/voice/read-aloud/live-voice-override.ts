import type { Logger } from "pino";
import type { BotLiveVoice } from "@getpaseo/protocol/bot-live-voice";
import { OpenAITTS } from "../../../server/speech/providers/openai/tts.js";
import type { Resolvable } from "../../../server/speech/provider-resolver.js";
import type {
  SpeechStreamResult,
  TextToSpeechProvider,
} from "../../../server/speech/speech-provider.js";

/** A provider that can speak one utterance with a per-call Kokoro speaker (the local engine). */
interface SpeakerSelectableTts {
  synthesizeSpeech(text: string, voice?: { speakerId?: number }): Promise<SpeechStreamResult>;
}

/** The first parameters of `synthesizeSpeech` beyond text tell a local engine from another provider. */
function asSpeakerSelectable(provider: TextToSpeechProvider): SpeakerSelectableTts | null {
  return provider.synthesizeSpeech.length >= 2 ? (provider as SpeakerSelectableTts) : null;
}

/**
 * The provider a live call speaks with for the chosen voice, or null when this host's configured
 * engine cannot speak it. Never replaces the person's own engine or key: an OpenAI voice reuses the
 * key already saved for the configured OpenAI engine, and a Kokoro speaker only the local engine.
 */
export function providerForBotVoice(
  base: TextToSpeechProvider,
  voice: BotLiveVoice,
  logger: Logger,
): TextToSpeechProvider | null {
  if (voice.engine === "openai") {
    if (!(base instanceof OpenAITTS)) return null;
    return new OpenAITTS({ ...base.getConfig(), voice: voice.voice }, logger);
  }
  const local = asSpeakerSelectable(base);
  if (!local) return null;
  return {
    synthesizeSpeech: (text: string) =>
      local.synthesizeSpeech(text, { speakerId: voice.speakerId }),
  };
}

export interface BotLiveVoiceOverride {
  /** Give to the speech manager in place of the configured provider. */
  tts: () => TextToSpeechProvider | null;
  /** Choose the voice for the next utterances; null returns to the configured voice. Returns whether it applies. */
  select(voice: BotLiveVoice | null): boolean;
}

/**
 * Per-call voice for a voice session. The selection lives only as long as the call: `select(null)`
 * at call end and on switching bots puts the configured voice back, so one bot's voice never leaks
 * into the next call.
 */
export function createBotLiveVoiceOverride(
  base: Resolvable<TextToSpeechProvider | null>,
  logger: Logger,
): BotLiveVoiceOverride {
  const resolveBase = () => (typeof base === "function" ? base() : base);
  let selected: BotLiveVoice | null = null;
  return {
    tts() {
      const provider = resolveBase();
      if (!provider || !selected) return provider;
      // Falls back to the configured voice when the host's engine changed under the call.
      return providerForBotVoice(provider, selected, logger) ?? provider;
    },
    select(voice) {
      selected = voice;
      if (!voice) return true;
      const provider = resolveBase();
      return provider !== null && providerForBotVoice(provider, voice, logger) !== null;
    },
  };
}
