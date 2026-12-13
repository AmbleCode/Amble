import { useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import { useToast } from "@/contexts/toast-context";
import { useVoiceOptional } from "@/contexts/voice-context";
import {
  useAgeAssuranceAccess,
  useAgeAssuranceBlocked,
} from "@/features/account-billing/age-assurance";
import { useThirdPartyAiAllowed } from "@/features/safety/third-party-ai-consent";
import { liveCallVoiceFor } from "@/features/voice/reply-speech";
import {
  callPlatformCapabilities,
  isCarPlayConnected,
  isSystemCallRinging,
  startCallAudio,
  stopCallAudio,
  subscribeCallPlatform,
} from "@/native/call-platform";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import { dotsRepository } from "../device-store";
import { createBotCallChannel } from "./channel";
import type { BotCallChannel } from "./channel.types";
import { mayActOnCallRequest } from "./call-platform-gate";
import { callableBots, decideBotCall, parseBotCallRequest } from "./model";
import { IncomingBotCalls } from "./incoming-host";

const RECHECK_MS = 500;

/**
 * Composition only: starts the ordinary Bot voice call that Siri or Shortcuts asked for, and rings
 * for a Bot's own call request while the app is open.
 */
export function BotCallRequestHost() {
  const channel = useMemo(createBotCallChannel, []);
  return (
    <>
      {channel ? <BotCallRequests channel={channel} /> : null}
      <IncomingBotCalls />
      <CallAudioKeepalive />
    </>
  );
}

/**
 * Holds the call's audio session for as long as voice is up, so a locked screen does not suspend
 * the call. Only a build with the background-audio flag has the native piece; every other build
 * gets a no-op.
 */
function CallAudioKeepalive() {
  const voice = useVoiceOptional();
  const live = !!voice && voice.phase !== "disabled";
  useEffect(() => {
    if (!callPlatformCapabilities().backgroundAudio) return undefined;
    if (live) startCallAudio();
    return () => {
      if (live) stopCallAudio();
    };
  }, [live]);
  // A system call ending from the phone or the car hangs up the voice call too.
  const stopVoice = voice?.stopVoice;
  useEffect(() => {
    if (!live || !stopVoice) return undefined;
    return subscribeCallPlatform((event) => {
      if (event.type === "callEnded") void stopVoice().catch(() => {});
    });
  }, [live, stopVoice]);
  return null;
}

function BotCallRequests({ channel }: { channel: BotCallChannel }) {
  const admitted = useAgeAssuranceAccess();
  const blocked = useAgeAssuranceBlocked();
  const consent = useThirdPartyAiAllowed("managed-voice");
  const voice = useVoiceOptional();
  const toast = useToast();
  const bots = useSyncExternalStore(dotsRepository.subscribe, dotsRepository.getSnapshot);
  const [tick, recheck] = useReducer((value: number) => value + 1, 0);
  const systemCall = useRef<{
    callId: string;
    serverId: string;
    agentId: string;
    live: boolean;
  } | null>(null);

  useEffect(() => {
    void dotsRepository.load();
    const stopWatching = channel.watch(recheck);
    const appState = AppState.addEventListener("change", recheck);
    return () => {
      stopWatching();
      appState.remove();
    };
  }, [channel]);

  // Bot names for Siri. A background recheck keeps them; a refusal removes them.
  useEffect(() => {
    if (blocked) channel.setBots([]);
    else if (admitted && bots.ready) channel.setBots(callableBots(bots.data));
  }, [channel, admitted, blocked, bots]);

  useEffect(() => {
    if (
      !mayActOnCallRequest({
        appActive: AppState.currentState === "active",
        carPlayConnected: isCarPlayConnected(),
        backgroundAudio: callPlatformCapabilities().backgroundAudio,
        systemCallActive: isSystemCallRinging(),
      })
    )
      return undefined;
    const raw = channel.request();
    if (!raw) return undefined;
    const request = parseBotCallRequest(raw);
    if (!request) {
      channel.clearRequest();
      return undefined;
    }
    const decision = decideBotCall({
      request,
      now: Date.now(),
      admitted,
      data: bots.ready ? bots.data : null,
      consent,
      voice: { available: !!voice, activeCall: !!voice && voice.phase !== "disabled" },
      computerConnected: (serverId) =>
        getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus === "online",
      voiceReadiness: (serverId) =>
        resolveVoiceUnavailableMessage({
          serverInfo: useSessionStore.getState().sessions[serverId]?.serverInfo,
          mode: "voice",
        }),
      audioReady: request.callId === null || channel.audioReady(request.callId),
    });
    if (decision.kind === "wait") {
      const timer = setTimeout(recheck, RECHECK_MS);
      return () => clearTimeout(timer);
    }
    channel.clearRequest();
    const { callId } = request;
    if (decision.kind === "refuse") {
      toast.error(decision.message);
      if (callId) channel.voiceEnded(callId);
      return undefined;
    }
    if (!voice) return undefined;
    const { dotId, serverId, agentId } = decision.target;
    router.push({ pathname: "/dots", params: { specialist: dotId } });
    if (callId) systemCall.current = { callId, serverId, agentId, live: false };
    const saved = liveCallVoiceFor(decision.target.voice).voice;
    void (
      saved
        ? voice.startVoice(serverId, agentId, { voice: saved })
        : voice.startVoice(serverId, agentId)
    ).then(
      () => {
        if (callId) channel.voiceStarted(callId);
        return undefined;
      },
      (error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Could not start the call.");
        if (callId) channel.voiceEnded(callId);
        systemCall.current = null;
      },
    );
    return undefined;
  }, [tick, channel, admitted, consent, bots, voice, toast]);

  // A system call and its voice call end together, whichever side ends first.
  useEffect(() => {
    const call = systemCall.current;
    if (!call) return;
    const talking =
      !!voice &&
      voice.phase !== "disabled" &&
      voice.activeServerId === call.serverId &&
      voice.activeAgentId === call.agentId;
    if (channel.systemEnded(call.callId)) {
      systemCall.current = null;
      if (talking) void voice.stopVoice().catch(() => {});
      return;
    }
    if (talking) call.live = true;
    else if (call.live) {
      systemCall.current = null;
      channel.voiceEnded(call.callId);
    }
  }, [tick, channel, voice]);

  return null;
}
