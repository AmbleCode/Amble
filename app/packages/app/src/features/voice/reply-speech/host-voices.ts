import { useEffect, useState } from "react";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  KOKORO_DEFAULT_MODEL_ID,
  isEnglishVoice,
  kokoroVoicesFor,
  needsPronunciationAddon,
} from "@/features/voice/local-voice-options";
import { encodeHostVoice } from "./host-voice";
import type { DeviceVoice } from "./voices";

// The voices every OpenAI speech model accepts.
const OPENAI_VOICES = [
  "alloy",
  "ash",
  "coral",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
] as const;

/**
 * Speaking voices on the computer a bot runs on, for the read-aloud picker: local Kokoro, plus
 * the OpenAI voices when Voice settings there use OpenAI with a saved key. Empty while the
 * host is unreachable or too old to synthesize. Voices whose script the host cannot pronounce
 * (Hindi, Japanese, Chinese) are left out.
 */
export function useHostKokoroVoices(serverId: string | null | undefined): DeviceVoice[] {
  const client = useHostRuntimeClient(serverId ?? "");
  const [engines, setEngines] = useState<{ model: string; openai: boolean } | null>(null);
  useEffect(() => {
    setEngines(null);
    if (!client) return;
    let cancelled = false;
    client
      .getSpeechSettings()
      .then((reply) => {
        if (cancelled) return undefined;
        const voiceMode = reply.features?.voiceMode;
        const tts = voiceMode?.tts;
        setEngines({
          model: (tts?.provider === "local" && tts.model) || KOKORO_DEFAULT_MODEL_ID,
          // OpenAI voices need the OpenAI engine selected and a key saved on that computer.
          openai:
            voiceMode?.enabled === true &&
            tts?.provider === "openai" &&
            "hasApiKey" in tts &&
            tts.hasApiKey === true,
        });
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [client]);
  if (!engines) return [];
  const kokoro = kokoroVoicesFor(engines.model)
    .filter((voice) => isEnglishVoice(voice) || needsPronunciationAddon(voice))
    .map((voice) => ({
      id: encodeHostVoice({ engine: "local", speakerId: voice.speakerId }),
      label: `${voice.name} (Kokoro)`,
      language: voice.language,
    }));
  if (!engines.openai) return kokoro;
  const openai = OPENAI_VOICES.map((name) => ({
    id: encodeHostVoice({ engine: "openai", voice: name }),
    label: `${name[0].toUpperCase()}${name.slice(1)} (OpenAI)`,
    language: "OpenAI, uses your key",
  }));
  return [...kokoro, ...openai];
}
