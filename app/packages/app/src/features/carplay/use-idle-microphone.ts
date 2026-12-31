import { useEffect } from "react";
import type { VoiceRuntime } from "@/voice/voice-runtime";

const IDLE_MICROPHONE_MS = 60_000;

export function useCarPlayIdleMicrophone(runtime: VoiceRuntime | null, connected: boolean): void {
  useEffect(() => {
    if (!runtime || !connected) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const reconcile = () => {
      const voice = runtime.getSnapshot();
      if (
        voice.phase !== "listening" ||
        voice.isMuted ||
        runtime.getTelemetrySnapshot().isSpeaking
      ) {
        cancel();
      } else if (timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined;
          runtime.pauseIdleMicrophone();
        }, IDLE_MICROPHONE_MS);
      }
    };
    const unsubscribe = runtime.subscribe(reconcile);
    const unsubscribeTelemetry = runtime.subscribeTelemetry(reconcile);
    reconcile();
    return () => {
      unsubscribe();
      unsubscribeTelemetry();
      cancel();
    };
  }, [connected, runtime]);
}
