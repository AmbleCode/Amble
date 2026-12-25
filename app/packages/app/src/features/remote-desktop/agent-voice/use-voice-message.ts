import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useDictation } from "@/hooks/use-dictation";
import { useAppSettings } from "@/hooks/use-settings";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { generateMessageId } from "@/types/stream";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import { decodeTarget, encodeTarget } from "./encoding";
import { sendVoiceMessage } from "./send";
import { resolveVoiceTarget, type VoiceAgentRef, type VoiceAgentTarget } from "./targets";

const SENT_NOTICE_MS = 5000;

export type Delivery =
  | { state: "idle" }
  | { state: "sending" | "sent" | "failed"; text: string; messageId: string; to: VoiceAgentTarget };

/** A person's pick lasts for the app session, per viewed computer. */
const pickedByViewedHost = new Map<string, VoiceAgentRef>();

function useCurrentTarget(viewedServerId: string, contextAgent: VoiceAgentRef | null) {
  const [picked, setPicked] = useState<VoiceAgentRef | null>(
    () => pickedByViewedHost.get(viewedServerId) ?? null,
  );
  const focusedAgentId = useSessionStore(
    (state) => state.sessions[viewedServerId]?.focusedAgentId ?? null,
  );
  const contextServerId = contextAgent?.serverId;
  const contextAgentId = contextAgent?.agentId;
  const resolved = useSessionStore((state) => {
    const found = resolveVoiceTarget(state.sessions, [
      picked,
      contextServerId && contextAgentId
        ? { serverId: contextServerId, agentId: contextAgentId }
        : null,
      focusedAgentId ? { serverId: viewedServerId, agentId: focusedAgentId } : null,
    ]);
    return found ? encodeTarget(found) : null;
  });
  const current = useMemo(() => (resolved ? decodeTarget(resolved) : null), [resolved]);
  const pick = useCallback(
    (next: VoiceAgentRef) => {
      pickedByViewedHost.set(viewedServerId, next);
      setPicked(next);
    },
    [viewedServerId],
  );
  return { current, pick };
}

function useDelivery() {
  const { settings } = useAppSettings();
  const [delivery, setDelivery] = useState<Delivery>({ state: "idle" });
  const deliver = useCallback(
    async (to: VoiceAgentTarget, text: string, messageId: string) => {
      setDelivery({ state: "sending", text, messageId, to });
      try {
        await sendVoiceMessage({
          target: to,
          text,
          messageId,
          sendBehavior: settings.sendBehavior,
        });
        setDelivery({ state: "sent", text, messageId, to });
      } catch (error) {
        console.error("[AgentVoice] Send failed", error);
        setDelivery({ state: "failed", text, messageId, to });
      }
    },
    [settings.sendBehavior],
  );
  useEffect(() => {
    if (delivery.state !== "sent") return;
    const timer = setTimeout(() => setDelivery({ state: "idle" }), SENT_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [delivery]);
  const clear = useCallback(() => setDelivery({ state: "idle" }), []);
  return { delivery, deliver, clear };
}

/** A recording must not keep running behind a hidden viewer or in the background. */
function useCancelWhenAway(active: boolean, capturing: boolean, cancel: () => void) {
  useEffect(() => {
    if (!active && capturing) cancel();
  }, [active, capturing, cancel]);
  useEffect(() => {
    if (!capturing) return;
    // Only a real trip to the background: the iOS microphone prompt reports "inactive".
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background") cancel();
    });
    return () => subscription.remove();
  }, [capturing, cancel]);
}

export function useVoiceMessage({
  viewedServerId,
  contextAgent,
  active,
}: {
  viewedServerId: string;
  contextAgent: VoiceAgentRef | null;
  active: boolean;
}) {
  const { current, pick: pickTarget } = useCurrentTarget(viewedServerId, contextAgent);
  // A recording belongs to the chat it started for, even if focus moves while speaking.
  const [locked, setLocked] = useState<VoiceAgentTarget | null>(null);
  const target = locked ?? current;
  const client = useHostRuntimeClient(target?.serverId ?? "");
  const serverInfo = useSessionStore((state) =>
    target ? (state.sessions[target.serverId]?.serverInfo ?? null) : null,
  );
  const { delivery, deliver, clear } = useDelivery();

  const targetRef = useRef(target);
  targetRef.current = target;
  const onTranscript = useCallback(
    (transcript: string) => {
      const to = targetRef.current;
      setLocked(null);
      const text = transcript.trim();
      if (to && text) void deliver(to, text, generateMessageId());
    },
    [deliver],
  );
  const dictation = useDictation({
    client,
    serverId: target?.serverId ?? null,
    onTranscript,
    enableDuration: true,
  });
  const {
    isRecording,
    isProcessing,
    status,
    startDictation,
    confirmDictation,
    cancelDictation,
    retryFailedDictation,
    discardFailedDictation,
  } = dictation;

  const start = useCallback(() => {
    if (!current) return;
    clear();
    setLocked(current);
    void startDictation();
  }, [clear, current, startDictation]);
  const finish = useCallback(() => void confirmDictation(), [confirmDictation]);
  const cancel = useCallback(() => {
    setLocked(null);
    void cancelDictation();
  }, [cancelDictation]);
  const discard = useCallback(() => {
    setLocked(null);
    discardFailedDictation();
    clear();
  }, [clear, discardFailedDictation]);
  const retry = useCallback(() => {
    if (status.kind === "failed") void retryFailedDictation();
    else if (delivery.state === "failed")
      void deliver(delivery.to, delivery.text, delivery.messageId);
  }, [delivery, deliver, retryFailedDictation, status]);
  const pick = useCallback(
    (next: VoiceAgentRef) => {
      pickTarget(next);
      // A recording that never started must not keep the previous chat.
      setLocked(null);
    },
    [pickTarget],
  );
  useCancelWhenAway(active, isRecording || isProcessing, cancel);

  return {
    target,
    connected: Boolean(client?.isConnected),
    unavailable: target ? resolveVoiceUnavailableMessage({ serverInfo, mode: "dictation" }) : null,
    delivery,
    recording: isRecording && !isProcessing,
    transcribing: isProcessing && status.kind !== "failed",
    transcriptionFailed: status.kind === "failed",
    startError: dictation.startError,
    error: dictation.error,
    volume: dictation.volume,
    duration: dictation.duration,
    start,
    finish,
    cancel,
    discard,
    retry,
    pick,
  };
}

export type VoiceMessage = ReturnType<typeof useVoiceMessage>;
