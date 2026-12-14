// One Bot's voice call, shared by both Bots layouts: the existing realtime voice runtime on the
// Bot's own chat, with its consent and readiness checks. It starts no second voice stack and grants
// nothing; the call runs with that chat's instructions, history and permissions.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { useVoiceOptional } from "@/contexts/voice-context";
import { liveCallVoiceFor } from "@/features/voice/reply-speech";
import { useThirdPartyAiAllowed } from "@/features/safety/third-party-ai-consent";
import { useSessionStore } from "@/stores/session-store";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";

/** Why a call cannot start from here, or null when it can. Pure so it can be tested. */
export function callUnavailableReason(input: {
  hasVoice: boolean;
  agentId: string | null;
  consent: boolean;
  otherCall: boolean;
  readiness: string | null;
}): string | null {
  if (!input.hasVoice) return "Voice is unavailable on this device.";
  if (!input.agentId) return "Send a message first, then call this bot.";
  if (input.otherCall) return "End the active call before calling this bot.";
  if (!input.consent) return "Allow managed voice in Settings before starting a call.";
  return input.readiness;
}

export function useBotCall({
  serverId,
  agentId,
  savedVoice,
  onStart,
}: {
  serverId: string;
  agentId: string | null;
  /** The voice saved for this bot; a live call asks the computer to speak with it when it can. */
  savedVoice?: string;
  /** Shows the call screen; runs as the call starts. */
  onStart(): void;
}) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const voice = useVoiceOptional();
  const consent = useThirdPartyAiAllowed("managed-voice");
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const inCall =
    !!voice &&
    voice.phase !== "disabled" &&
    voice.activeServerId === serverId &&
    voice.activeAgentId === agentId;
  const otherCall = !!voice && voice.phase !== "disabled" && !inCall;
  const reason = callUnavailableReason({
    hasVoice: !!voice,
    agentId,
    consent,
    otherCall,
    readiness: resolveVoiceUnavailableMessage({ serverInfo, mode: "voice" }),
  });

  const start = useCallback(() => {
    if (!voice || !agentId || inCall || reason || voice.isVoiceSwitching || voice.isVoiceMode)
      return;
    onStart();
    const botVoice = liveCallVoiceFor(savedVoice).voice;
    void (
      botVoice
        ? voice.startVoice(serverId, agentId, { voice: botVoice })
        : voice.startVoice(serverId, agentId)
    ).catch((error: unknown) => {
      toast?.error(error instanceof Error ? error.message : t("Could not start the call."));
    });
  }, [voice, agentId, inCall, reason, onStart, savedVoice, serverId, toast, t]);

  const end = useCallback(() => {
    void voice?.stopVoice().catch((error: unknown) => {
      toast?.error(error instanceof Error ? error.message : t("Could not end the call."));
    });
  }, [voice, toast, t]);

  return { inCall, reason, start, end };
}
