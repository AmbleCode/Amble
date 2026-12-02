import { useMemo } from "react";
import type { LocalSpeechModel } from "@getpaseo/protocol/speech/rpc-schemas";
import {
  KOKORO_DEFAULT_MODEL_ID,
  KOKORO_DEFAULT_SPEED,
  kokoroVoicesFor,
  selectedSpeakerFor,
} from "@/features/voice/local-voice-options";
import type { VoicePreviewSelection } from "./preview-plan";
import { VoicePreviewRow } from "./voice-preview-row";

export interface LocalVoicePreviewRowProps {
  serverId: string;
  visible: boolean;
  /** The model selected in the sheet. */
  modelId: string;
  /** The local model saved on the computer; undefined while it uses the default or OpenAI. */
  savedModelId: string | undefined;
  models: readonly LocalSpeechModel[];
  modelsLoading: boolean;
  /** Picked in the sheet; null keeps the saved value. */
  speakerId: number | null;
  savedSpeakerId: number | undefined;
  speed: number | null;
  savedSpeed: number | undefined;
}

/** The preview for the local voice and speed pickers. Mount inside a SettingsCard. */
export function LocalVoicePreviewRow({
  serverId,
  visible,
  modelId,
  savedModelId,
  models,
  modelsLoading,
  speakerId,
  savedSpeakerId,
  speed,
  savedSpeed,
}: LocalVoicePreviewRowProps) {
  const hostModelId =
    savedModelId ??
    models.find((entry) => entry.kind === "tts" && entry.isDefault)?.id ??
    KOKORO_DEFAULT_MODEL_ID;
  const model = models.find((entry) => entry.id === modelId);
  const selectedSpeaker =
    kokoroVoicesFor(modelId).length > 0
      ? selectedSpeakerFor(modelId, speakerId, savedSpeakerId)
      : undefined;
  const selectedSpeed = speed ?? savedSpeed ?? KOKORO_DEFAULT_SPEED;
  const selection = useMemo<VoicePreviewSelection>(
    () => ({
      engine: "local",
      modelId,
      hostModelId,
      model,
      modelsLoading,
      speakerId: selectedSpeaker,
      speed: selectedSpeed,
    }),
    [hostModelId, model, modelId, modelsLoading, selectedSpeaker, selectedSpeed],
  );
  return <VoicePreviewRow serverId={serverId} visible={visible} selection={selection} />;
}
