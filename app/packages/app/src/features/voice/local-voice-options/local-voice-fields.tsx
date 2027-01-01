import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { SettingsSelect } from "@/components/settings";
import {
  KOKORO_SPEEDS,
  needsPronunciationAddon,
  isEnglishVoice,
  kokoroVoicesFor,
  nearestSpeed,
  selectedSpeakerFor,
  type KokoroVoice,
} from "./kokoro-voices";

export interface LocalVoiceFieldsProps {
  /** The read-aloud model whose voices are offered: the one picked, saved or the host default. */
  modelId: string;
  /** The voice picked in this sheet; null shows the saved one. */
  speakerId: number | null;
  savedSpeakerId: number | undefined;
  speed: number | null;
  savedSpeed: number | undefined;
  onSpeakerChange: (speakerId: number) => void;
  onSpeedChange: (speed: number) => void;
  /** Env var text for a field an environment variable decides, shown instead of the hint. */
  speakerHint?: string;
  speedHint?: string;
  speakerDisabled?: boolean;
  speedDisabled?: boolean;
}

function voiceLabel(t: TFunction, voice: KokoroVoice): string {
  return t("settings.voice.localVoice.option", {
    name: voice.name,
    language: t(`settings.voice.localVoice.languages.${voice.language}`),
    gender: t(`settings.voice.localVoice.genders.${voice.gender}`),
  });
}

/** Voice and speed for the local read-aloud model. Mount inside a SettingsCard. */
export function LocalVoiceFields({
  modelId,
  speakerId,
  savedSpeakerId,
  speed,
  savedSpeed,
  onSpeakerChange,
  onSpeedChange,
  speakerHint,
  speedHint,
  speakerDisabled,
  speedDisabled,
}: LocalVoiceFieldsProps) {
  const { t } = useTranslation();
  const voices = kokoroVoicesFor(modelId);
  const voiceOptions = useMemo(
    () => voices.map((voice) => ({ value: String(voice.speakerId), label: voiceLabel(t, voice) })),
    [t, voices],
  );
  const speedOptions = useMemo(
    () => KOKORO_SPEEDS.map((value) => ({ value: String(value), label: `${value}×` })),
    [],
  );
  const selectedSpeaker = selectedSpeakerFor(modelId, speakerId, savedSpeakerId);
  const selectedVoice = voices.find((voice) => voice.speakerId === selectedSpeaker);
  const voiceHint =
    speakerHint ??
    (selectedVoice &&
    !isEnglishVoice(selectedVoice) &&
    !selectedVoice.mandarin &&
    !selectedVoice.piper
      ? t(
          needsPronunciationAddon(selectedVoice)
            ? "settings.voice.localVoice.addonHint"
            : "settings.voice.localVoice.unsupportedHint",
        )
      : undefined);
  const selectedSpeed = speed ?? nearestSpeed(savedSpeed);
  const changeSpeaker = useCallback(
    (value: string) => onSpeakerChange(Number(value)),
    [onSpeakerChange],
  );
  const changeSpeed = useCallback((value: string) => onSpeedChange(Number(value)), [onSpeedChange]);
  return (
    <>
      {voices.length > 0 ? (
        <SettingsSelect
          label={t("settings.voice.voice")}
          hint={voiceHint}
          value={String(selectedSpeaker)}
          options={voiceOptions}
          onValueChange={changeSpeaker}
          disabled={speakerDisabled}
        />
      ) : null}
      <SettingsSelect
        label={t("settings.voice.speed")}
        hint={speedHint}
        value={String(selectedSpeed)}
        options={speedOptions}
        onValueChange={changeSpeed}
        disabled={speedDisabled}
      />
    </>
  );
}
