import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import Play from "lucide-react-native/icons/play";
import Square from "lucide-react-native/icons/square";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { playAudioBase64 } from "@/features/voice/reply-speech/playback/index";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { createVoicePreviewController } from "./preview-controller";
import { ChangeTestMessageRow } from "./change-test-message-row";
import { useVoiceTestMessage } from "./test-message";
import { planVoicePreview, type VoicePreviewSelection } from "./preview-plan";

export interface VoicePreviewRowProps {
  serverId: string;
  /** False once the sheet is closing; playback stops. */
  visible: boolean;
  selection: VoicePreviewSelection;
}

/**
 * Plays a short sample on this device in the selected voice, synthesized by the computer. Mount
 * inside a SettingsCard.
 */
export function VoicePreviewRow({ serverId, visible, selection }: VoicePreviewRowProps) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const host = useRef({ client, connected });
  host.current = { client, connected };
  const [controller] = useState(() =>
    createVoicePreviewController({
      getClient: () => host.current.client,
      isConnected: () => host.current.connected,
      play: playAudioBase64,
    }),
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const testMessage = useVoiceTestMessage();
  const plan = planVoicePreview(selection, Boolean(client) && connected, testMessage);

  // A new voice, speed, model or computer, a closing sheet and unmounting all end the sample.
  const planKey = JSON.stringify([serverId, visible, plan]);
  useEffect(() => () => controller.stop(), [controller, planKey]);

  const active = state.status === "loading" || state.status === "playing";
  const play = useCallback(() => {
    if (plan.kind === "ready") void controller.start(plan.request);
  }, [controller, plan]);

  let hint: string;
  if (plan.kind === "blocked") hint = t(`voicePreview.blocked.${plan.blocker}`);
  else if (state.status === "loading") hint = t("voicePreview.loading");
  else if (state.status === "playing") hint = t("voicePreview.playing");
  else if (selection.engine === "openai") hint = t("voicePreview.openAiHint");
  else hint = t("voicePreview.hint");

  return (
    <>
      <SettingsRow
        label={t("voicePreview.label")}
        hint={hint}
        error={state.status === "failed" ? t(`voicePreview.failed.${state.failure}`) : null}
      >
        {active ? (
          <Button
            variant="outline"
            leftIcon={Square}
            onPress={controller.stop}
            testID="voice-preview-stop"
          >
            {t("voicePreview.stop")}
          </Button>
        ) : (
          <Button
            variant="outline"
            leftIcon={Play}
            onPress={play}
            disabled={plan.kind !== "ready" || !visible}
            testID="voice-preview-play"
          >
            {t("voicePreview.play")}
          </Button>
        )}
      </SettingsRow>
      <ChangeTestMessageRow />
    </>
  );
}
