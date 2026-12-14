import { useEffect, useReducer, useRef } from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { useVoiceOptional } from "@/contexts/voice-context";
import { useAgeAssuranceAccess } from "@/features/account-billing/age-assurance";
import { useThirdPartyAiAllowed } from "@/features/safety/third-party-ai-consent";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import { readCallableChats } from "./chats";
import { decideGesture } from "./model";
import { assistantModule, type AssistantModule } from "./native";
import { useHandsFreeStore } from "./store";

const RECHECK_MS = 500;

/** Composition only: starts and controls the ordinary voice call from a gesture or earbud tap. */
export function HandsFreeVoiceHost() {
  return assistantModule ? <HandsFreeVoice module={assistantModule} /> : null;
}

function HandsFreeVoice({ module }: { module: AssistantModule }) {
  const { t } = useTranslation();
  const toast = useToast();
  const voice = useVoiceOptional();
  const admitted = useAgeAssuranceAccess();
  const consent = useThirdPartyAiAllowed("managed-voice");
  const enabled = useHandsFreeStore((state) => state.enabled);
  const loaded = useStoreLoaded();
  const requestedAt = useRef<number | null>(null);
  const [tick, recheck] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    if (loaded) module.setEnabled(enabled);
  }, [module, enabled, loaded]);

  useEffect(() => {
    const take = () => {
      const age = module.takeRequest();
      if (age !== null) requestedAt.current = Date.now() - age;
      recheck();
    };
    take();
    const request = module.addListener("onRequest", take);
    const appState = AppState.addEventListener("change", take);
    return () => {
      request.remove();
      appState.remove();
    };
  }, [module]);

  useEffect(() => {
    // Android gives the microphone only to an app in front, so a locked phone waits here.
    if (requestedAt.current === null || !loaded || !voice) return undefined;
    if (AppState.currentState !== "active") return undefined;
    const { chats, loading } = readCallableChats();
    let call: "none" | "changing" | "live" = "live";
    if (voice.isVoiceSwitching) call = "changing";
    else if (voice.phase === "disabled") call = "none";
    const decision = decideGesture({
      age: Date.now() - requestedAt.current,
      admitted,
      consent,
      call,
      chosen: useHandsFreeStore.getState().target,
      chats,
      loading,
      voiceReadiness: (serverId) =>
        resolveVoiceUnavailableMessage({
          serverInfo: useSessionStore.getState().sessions[serverId]?.serverInfo,
          mode: "voice",
        }),
      isWorking: ({ serverId, agentId }) => {
        const session = useSessionStore.getState().sessions[serverId];
        return selectAgentTurnPresentation(session, agentId).isActive;
      },
    });
    if (decision.kind === "wait") {
      const timer = setTimeout(recheck, RECHECK_MS);
      return () => clearTimeout(timer);
    }
    requestedAt.current = null;
    if (decision.kind === "toggleMute") voice.toggleMute();
    if (decision.kind === "refuse") {
      if (decision.reason === "voice") toast.error(decision.message);
      else if (decision.reason === "consent") toast.error(t("handsFree.errors.consent"));
      else if (decision.reason === "noChat") toast.error(t("handsFree.errors.noChat"));
      else toast.error(t("composer.voice.interruptBeforeVoice"));
    }
    if (decision.kind === "start") {
      const { serverId, agentId } = decision.chat;
      navigateToAgent({ serverId, agentId });
      void voice.startVoice(serverId, agentId).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : t("handsFree.errors.failed"));
      });
    }
    return undefined;
  }, [tick, loaded, voice, admitted, consent, toast, t]);

  // Earbud buttons belong to Amble only while a call is live.
  const inCall = enabled && !!voice && voice.phase !== "disabled";
  useEffect(() => {
    if (!inCall) return undefined;
    module.startButtons();
    return () => module.stopButtons();
  }, [module, inCall]);

  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  useEffect(() => {
    const taps = module.addListener("onTaps", ({ count }) => {
      const current = voiceRef.current;
      if (!current || current.phase === "disabled" || current.isVoiceSwitching) return;
      const settings = useHandsFreeStore.getState();
      const action = count === 1 ? settings.oneTap : settings.twoTaps;
      if (action === "mute") current.toggleMute();
      if (action === "end") void current.stopVoice().catch(() => undefined);
    });
    return () => taps.remove();
  }, [module]);

  return null;
}

/** The saved choice is read from storage after the first render; acting before would undo it. */
function useStoreLoaded(): boolean {
  const [loaded, markLoaded] = useReducer(() => true, useHandsFreeStore.persist.hasHydrated());
  useEffect(() => {
    if (useHandsFreeStore.persist.hasHydrated()) markLoaded();
    return useHandsFreeStore.persist.onFinishHydration(() => markLoaded());
  }, []);
  return loaded;
}
