import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Modal, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { isNative } from "@/constants/platform";
import { useToast } from "@/contexts/toast-context";
import { useVoiceOptional } from "@/contexts/voice-context";
import { useAgeAssuranceAccess } from "@/features/account-billing/age-assurance";
import { liveCallVoiceFor } from "@/features/voice/reply-speech";
import { isSystemCallRinging } from "@/native/call-platform";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import {
  announceBotCallPhoneEnded,
  announceBotCallRing,
  onBotCallWatchHandled,
} from "@/features/mobile-viewer/watch-companion/bot-call-ring";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import { dotsRepository } from "../device-store";
import { isCallHeldByFocus } from "./focus-hold";
import {
  BOT_CALL_REQUEST_LABEL,
  findIncomingCall,
  handledCallRequestLabel,
  mayRing,
  type IncomingCall,
  type IncomingCallAgent,
} from "./incoming";
import { useIncomingCallPrefsStore } from "./incoming-store";

const TICK_MS = 1_000;
const HAPTIC_EVERY_MS = 2_000;
/**
 * How long the ring screen shows before Answer works, so a tap already on its way to that spot
 * cannot answer. Decline works at once. Nothing happens by itself when the time is up.
 */
const ANSWER_ARM_MS = 1_000;

/** Bot chats on Owner connections that carry a call request. Viewer connections never ring. */
function readCallingAgents(): IncomingCallAgent[] {
  const runtime = getHostRuntimeStore();
  const result: IncomingCallAgent[] = [];
  for (const [serverId, session] of Object.entries(useSessionStore.getState().sessions)) {
    const client = runtime.getSnapshot(serverId)?.client;
    const permissions = client?.getLastServerInfoMessage()?.permissions;
    if (!session || !permissions?.includes("workspace.write")) continue;
    for (const agent of session.agents.values()) {
      if (agent.archivedAt || !agent.labels?.[BOT_CALL_REQUEST_LABEL]) continue;
      result.push({ serverId, agentId: agent.id, labels: agent.labels });
    }
  }
  return result;
}

/**
 * Rings for a Bot's call request while Amble is open, for a Bot the person set to ring. Only a tap on
 * Answer, enabled a moment after the screen appears, starts the ordinary Bot voice call after the same
 * checks as the call button. Nothing here
 * answers by itself: no timer, effect or saved setting may reach `startVoice`.
 */
export function IncomingBotCalls() {
  const { t } = useTranslation();
  const admitted = useAgeAssuranceAccess();
  const voice = useVoiceOptional();
  const toast = useToast();
  const bots = useSyncExternalStore(dotsRepository.subscribe, dotsRepository.getSnapshot);
  const settings = useIncomingCallPrefsStore((state) => state.settings);
  const [tick, refresh] = useReducer((value: number) => value + 1, 0);
  const handled = useRef(new Set<string>());
  const [ringing, setRinging] = useState<IncomingCall | null>(null);
  const hasAnyEnabled =
    Object.values(settings).includes("ring") ||
    (bots.ready && bots.data.dots.some((dot) => !!dot.callRules?.length));

  // The tick also finds new requests: the session store changes with every streamed word.
  // Call rules live on the Bot, so the Bots are read before anything can be known to ring.
  useEffect(() => {
    void dotsRepository.load();
  }, []);
  useEffect(() => {
    if (!hasAnyEnabled) return undefined;
    const appState = AppState.addEventListener("change", refresh);
    const timer = setInterval(refresh, TICK_MS);
    return () => {
      appState.remove();
      clearInterval(timer);
    };
  }, [hasAnyEnabled]);

  /** The call that may ring on this device right now, with every check read again. */
  const callToRing = useCallback((): IncomingCall | null => {
    if (!hasAnyEnabled || !bots.ready) return null;
    const call = findIncomingCall({
      agents: readCallingAgents(),
      data: bots.data,
      settings,
      handled: handled.current,
      now: Date.now(),
    });
    if (!call) return null;
    const allowed = mayRing({
      appActive: AppState.currentState === "active",
      admitted,
      voiceAvailable: !!voice,
      activeCall: !!voice && voice.phase !== "disabled",
      // The system call screen rings for the same request; a second ring here is noise.
      systemRinging: isSystemCallRinging(),
      heldByFocus: isCallHeldByFocus(),
      computerConnected:
        getHostRuntimeStore().getSnapshot(call.serverId)?.connectionStatus === "online",
      voiceReadiness: resolveVoiceUnavailableMessage({
        serverInfo: useSessionStore.getState().sessions[call.serverId]?.serverInfo,
        mode: "voice",
      }),
    });
    return allowed ? call : null;
  }, [hasAnyEnabled, bots, settings, admitted, voice]);

  // Ring, or stop ringing when the call expired, was handled elsewhere or a check fails.
  useEffect(() => {
    const next = callToRing();
    setRinging((current) => (current?.requestId === next?.requestId ? current : next));
  }, [tick, callToRing]);

  const finish = useCallback((call: IncomingCall) => {
    handled.current.add(call.requestId);
    setRinging(null);
    // Other open devices stop ringing. The label is the Bot's own; a failure only means they ring on.
    const client = getHostRuntimeStore().getSnapshot(call.serverId)?.client;
    void client
      ?.updateAgent(call.agentId, {
        labels: { [BOT_CALL_REQUEST_LABEL]: handledCallRequestLabel(call.requestId) },
      })
      .catch(() => {});
  }, []);

  // The Watch rings for the same request, and the first device to answer or decline ends the other.
  useEffect(() => {
    if (!ringing) return undefined;
    announceBotCallRing({
      requestId: ringing.requestId,
      serverId: ringing.serverId,
      agentId: ringing.agentId,
      expiresAt: ringing.expiresAt,
    });
    return () => announceBotCallPhoneEnded(ringing.requestId);
  }, [ringing]);
  const ringingRef = useRef(ringing);
  ringingRef.current = ringing;
  useEffect(
    () =>
      onBotCallWatchHandled((requestId) => {
        // The Watch answered or declined: mark it handled as the phone does, and stop ringing.
        const current = ringingRef.current;
        if (current?.requestId === requestId) finish(current);
      }),
    [finish],
  );

  // Haptics while ringing.
  useEffect(() => {
    if (!ringing || !isNative) return undefined;
    const buzz = () =>
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    buzz();
    const timer = setInterval(buzz, HAPTIC_EVERY_MS);
    return () => clearInterval(timer);
  }, [ringing]);

  /** The request whose Answer button works; any other request on screen waits first. */
  const [armedRequestId, setArmedRequestId] = useState<string | null>(null);
  const ringingRequestId = ringing?.requestId ?? null;
  const answerArmed = ringingRequestId !== null && armedRequestId === ringingRequestId;
  useEffect(() => {
    if (ringingRequestId === null) return undefined;
    const timer = setTimeout(() => setArmedRequestId(ringingRequestId), ANSWER_ARM_MS);
    // A screen that goes away, even for the same request, waits again when it returns.
    return () => {
      clearTimeout(timer);
      setArmedRequestId(null);
    };
  }, [ringingRequestId]);

  const declineRinging = useCallback(() => {
    if (ringing) finish(ringing);
  }, [ringing, finish]);

  /** The Answer button, and the only path from a call request to the microphone. */
  const answerRinging = useCallback(() => {
    const call = ringing;
    if (!call || !answerArmed) return;
    // Anything may have changed since the last tick.
    if (!voice || callToRing()?.requestId !== call.requestId) {
      setRinging(null);
      return;
    }
    finish(call);
    router.push({ pathname: "/dots", params: { specialist: call.dotId } });
    const saved = liveCallVoiceFor(call.voice).voice;
    void (
      saved
        ? voice.startVoice(call.serverId, call.agentId, { voice: saved })
        : voice.startVoice(call.serverId, call.agentId)
    ).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : t("Could not start the call."));
    });
  }, [ringing, answerArmed, voice, callToRing, finish, toast, t]);

  if (!ringing) return null;
  return (
    <Modal
      transparent
      animationType="fade"
      visible
      onRequestClose={declineRinging}
      testID="incoming-bot-call"
    >
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal accessibilityLiveRegion="assertive">
          <Text style={styles.title} accessibilityRole="header">
            {t("{{name}} is calling", { name: ringing.botName })}
          </Text>
          <Text style={styles.detail}>
            {answerArmed ? t("Answer to talk by voice.") : t("You can answer in a moment.")}
          </Text>
          <View style={styles.actions}>
            <Button
              variant="secondary"
              onPress={declineRinging}
              accessibilityLabel={t("Decline")}
              testID="incoming-bot-call-decline"
            >
              {t("Decline")}
            </Button>
            <Button
              variant="default"
              onPress={answerRinging}
              disabled={!answerArmed}
              accessibilityLabel={t("Answer")}
              testID="incoming-bot-call-answer"
            >
              {t("Answer")}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create((theme) => ({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  card: {
    width: "100%",
    maxWidth: 360,
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
}));
