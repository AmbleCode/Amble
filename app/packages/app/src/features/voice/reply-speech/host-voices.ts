import { useEffect, useState } from "react";
import { isOfficialOpenAiBaseUrl } from "@getpaseo/protocol/speech/openai-endpoint";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  KOKORO_DEFAULT_MODEL_ID,
  isEnglishVoice,
  kokoroVoicesFor,
  needsPronunciationAddon,
} from "@/features/voice/local-voice-options";
import { encodeHostVoice } from "./host-voice";
import type { DeviceVoice } from "./voices";

// The voice names OpenAI-compatible speech servers accept.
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
 * the OpenAI-compatible voices when Voice settings there use such a server with a saved key. Empty while the
 * host is unreachable or too old to synthesize. Voices whose script the host cannot pronounce
 * (Hindi, Japanese, Chinese) are left out.
 */
export function useHostKokoroVoices(serverId: string | null | undefined): DeviceVoice[] {
  const client = useHostRuntimeClient(serverId ?? "");
  const [engines, setEngines] = useState<{
    client: NonNullable<typeof client>;
    model: string;
    openai: boolean;
  } | null>(null);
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
          client,
          model: (tts?.provider === "local" && tts.model) || KOKORO_DEFAULT_MODEL_ID,
          // Needs a server other than OpenAI's, which no longer speaks, and a saved key.
          openai:
            voiceMode?.enabled === true &&
            tts?.provider === "openai" &&
            "hasApiKey" in tts &&
            tts.hasApiKey === true &&
            (!isOfficialOpenAiBaseUrl("baseUrl" in tts ? String(tts.baseUrl ?? "") : "") ||
              reply.envOverrides["features.voiceMode.tts.baseUrl"] !== undefined),
        });
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [client]);
  if (!engines || engines.client !== client) return [];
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
    label: `${name[0].toUpperCase()}${name.slice(1)} (speech server)`,
    language: "OpenAI-compatible, uses your key",
  }));
  return [...kokoro, ...openai];
}
