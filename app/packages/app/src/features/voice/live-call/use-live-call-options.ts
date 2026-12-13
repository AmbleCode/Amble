// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useHostRuntimeClient } from "@/runtime/host-runtime";
import type { LiveCallRequest, VoiceSpokenPhrases } from "@getpaseo/protocol/live-voice";

import { readSpokenPhrases } from "@/features/voice/spoken-phrases/spoken-phrase-store";

/**
 * What a call start asks for beyond a bot's voice: a speech-to-speech call when the computer
 * has one turned on and given a key, and the user's spoken Stop and End lists so the computer
 * can carry one out itself. Both are additive; a computer without the feature receives
 * neither and runs the classic call.
 */
export interface LiveCallOptions {
  live?: LiveCallRequest;
  spoken?: VoiceSpokenPhrases;
}

export function useLiveCallOptions(serverId: string | null | undefined): LiveCallOptions {
  const client = useHostRuntimeClient(serverId ?? "");
  const { i18n } = useTranslation();
  const language = i18n.language;
  const [live, setLive] = useState<LiveCallRequest | null>(null);
  const [spoken, setSpoken] = useState<VoiceSpokenPhrases | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLive(null);
    const load = async () => {
      if (!client) return;
      try {
        const reply = await client.getSpeechSettings();
        if (cancelled) return;
        const settings = reply.features?.liveVoice;
        if (!settings?.enabled) return;
        const available = settings.providers ?? {};
        const chosen =
          (settings.provider && available[settings.provider]?.hasApiKey === true
            ? settings.provider
            : undefined) ??
          Object.keys(available).find((id) => available[id]?.hasApiKey === true);
        if (!chosen) return;
        setLive({
          provider: chosen as LiveCallRequest["provider"],
          ...(language ? { language: language.split("-")[0] } : {}),
        });
      } catch {
        // A host without live voice keeps the classic call.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [client, language]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const phrases = await readSpokenPhrases(language);
        if (!cancelled) setSpoken(phrases);
      } catch {
        // No spoken list means the call sends none, which is the classic behaviour.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [language]);

  return useMemo(
    () => ({
      ...(live ? { live } : {}),
      ...(spoken ? { spoken } : {}),
    }),
    [live, spoken],
  );
}
