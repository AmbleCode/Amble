// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { Buffer } from "buffer";

import { createAudioEngine, type AudioEngine } from "@/audio";
import { DictationStreamSender } from "@/dictation/dictation-stream-sender";
import { PCM_DICTATION_FORMAT } from "@/hooks/use-dictation.shared";
import { isThirdPartyAiAllowed } from "@/features/safety/third-party-ai-consent";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { VoiceRuntime } from "@/voice/voice-runtime";

import { decideWakeArming } from "./wake-lifecycle";
import { WakeListener, type WakeTranscriptSession } from "./wake-listener";
import type { CompiledWakePhrase } from "./wake-phrases";
import { EMPTY_WAKE_SETTINGS, readWakeSettings, type WakeSettings } from "./wake-store";

export interface UseWakeListeningParams {
  client: DaemonClient | null;
  serverId: string;
  voiceRuntime: VoiceRuntime | null;
  isConnected: boolean;
  /** Starts the call a matched phrase asked for. */
  onWake(binding: CompiledWakePhrase): void;
}

/**
 * Listens for a wake phrase while Amble is open and idle, then starts the call the phrase
 * names. The microphone is held only while the conditions in `decideWakeArming` hold: the
 * feature is on, Amble is in front, the computer is connected, a phrase exists, the
 * microphone is allowed and no call is running. It never listens in the background.
 */
export function useWakeListening(params: UseWakeListeningParams): void {
  const { client, serverId, voiceRuntime, isConnected, onWake } = params;
  const settingsRef = useRef<WakeSettings>(EMPTY_WAKE_SETTINGS);
  const listenerRef = useRef<WakeListener | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const foregroundRef = useRef(AppState.currentState === "active");
  const onWakeRef = useRef(onWake);
  onWakeRef.current = onWake;
  // The host id belongs to the caller's session; the listener itself only needs the client.
  void serverId;

  const disarm = useCallback(() => {
    const listener = listenerRef.current;
    listenerRef.current = null;
    if (listener) void listener.disarm().catch(() => undefined);
    const engine = engineRef.current;
    engineRef.current = null;
    if (engine) void engine.destroy().catch(() => undefined);
  }, []);

  const reconcile = useCallback(() => {
    const voice = voiceRuntime?.getSnapshot();
    const idle = !voice?.isVoiceMode && voice?.phase === "disabled";
    const decision = decideWakeArming({
      isForeground: foregroundRef.current,
      isHostConnected: isConnected && client?.isConnected === true,
      isEnabled: settingsRef.current.enabled,
      microphonePermitted: true,
      isVoiceIdle: idle,
      bindings: settingsRef.current.bindings,
    });
    if (!decision.arm || !client || !isConnected || !isThirdPartyAiAllowed("managed-voice")) {
      disarm();
      return;
    }
    if (listenerRef.current?.isListening) return;

    const sender = new DictationStreamSender({ client, format: PCM_DICTATION_FORMAT });
    const engine = createAudioEngine(
      {
        onCaptureData: (pcm) => sender.enqueueSegment(Buffer.from(pcm).toString("base64")),
        onVolumeLevel: () => undefined,
        onInterruption: () => undefined,
        onCaptureAvailabilityChange: () => undefined,
      },
      { captureMode: "dictation" },
    );
    engineRef.current = engine;

    const transcriptRef: { current: ((text: string) => void) | null } = { current: null };
    // The host's streaming transcription reads the open dictation stream; a partial is the
    // running transcript this listener matches against.
    const unsubscribe = client.on("dictation_stream_partial", (message) => {
      if (message.type !== "dictation_stream_partial") return;
      if (message.payload.dictationId !== sender.getDictationId()) return;
      transcriptRef.current?.(message.payload.text);
    });

    const transcript: WakeTranscriptSession = {
      push: (base64Pcm16) => sender.enqueueSegment(base64Pcm16),
      close: () => {
        unsubscribe();
        transcriptRef.current = null;
        sender.cancel();
      },
    };
    const listener = new WakeListener({
      microphone: {
        start: async () => {
          await engine.startCapture();
        },
        stop: async () => {
          await engine.stopCapture().catch(() => undefined);
        },
      },
      openTranscript: (onText) => {
        transcriptRef.current = onText;
        return transcript;
      },
      onWake: (binding) => {
        onWakeRef.current(binding);
        // The call owns the microphone now; listening resumes when it ends.
        disarm();
      },
    });
    listenerRef.current = listener;
    void listener.arm(settingsRef.current.bindings).catch(() => {
      if (listenerRef.current === listener) disarm();
    });
  }, [client, isConnected, voiceRuntime, disarm]);

  // Reading the settings at mount and whenever Amble returns to the foreground keeps the
  // listener's state equal to what the Voice page shows without a global store.
  useEffect(() => {
    let cancelled = false;
    const read = () => {
      const load = async () => {
        try {
          const settings = await readWakeSettings();
          if (cancelled) return;
          settingsRef.current = settings;
          reconcile();
        } catch {
          // Unreadable settings mean nothing is watched for until the next save.
        }
      };
      void load();
    };
    read();
    const subscription = AppState.addEventListener("change", (state) => {
      const wasForeground = foregroundRef.current;
      foregroundRef.current = state === "active";
      if (!foregroundRef.current && wasForeground) {
        // Never leave local capture running outside foreground use.
        disarm();
      }
      if (foregroundRef.current) read();
    });
    return () => {
      cancelled = true;
      subscription.remove();
      disarm();
    };
  }, [disarm, reconcile]);

  // A call taking the microphone, or the connection coming and going, re-decides arming.
  useEffect(() => {
    if (!voiceRuntime) return;
    const unsubscribe = voiceRuntime.subscribe(reconcile);
    reconcile();
    return unsubscribe;
  }, [voiceRuntime, reconcile]);

  useEffect(() => {
    reconcile();
  }, [isConnected, reconcile]);
}
