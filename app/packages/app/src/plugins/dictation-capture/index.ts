import { useEffect, useRef, useState } from "react";
import type {
  PluginDictationAudioSourceConfig,
  PluginDictationAudioSource,
} from "@getpaseo/plugin/client";
import type { createPluginHosts } from "../hosts";
import { useDictationAudioSource as useRecorder } from "@/hooks/use-dictation-audio-source";
import { createCaptureLease } from "./lease";
import { useAppVisible } from "@/hooks/use-app-visible";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useRetainedPanelActive } from "@/components/retained-panel";

/** Each evaluated plugin owns and disposes all of its recording leases. */
export function createPluginDictationCapture(hosts: ReturnType<typeof createPluginHosts>) {
  const leases = new Set<ReturnType<typeof createCaptureLease>>();
  let disposed = false;
  return {
    useDictationAudioSource(config: PluginDictationAudioSourceConfig): PluginDictationAudioSource {
      const appVisible = useAppVisible();
      const panelVisible = usePanelVisible();
      const retainedActive = useRetainedPanelActive();
      const active = config.active !== false && appVisible && panelVisible && retainedActive;
      const latest = useRef(config);
      const mounted = useRef(false);
      latest.current = { ...config, active };
      const leaseRef = useRef<ReturnType<typeof createCaptureLease> | null>(null);
      const recorder = useRecorder({
        onPcmSegment: (pcm) => leaseRef.current?.segment(pcm),
        onError: () => {
          latest.current.onError?.(new Error("DICTATION_CAPTURE_FAILED"));
          void leaseRef.current?.stop();
        },
        onInterruption: () => {
          latest.current.onInterruption?.();
          void leaseRef.current?.stop();
        },
      });
      const recorderRef = useRef(recorder);
      recorderRef.current = recorder;
      const [lease] = useState(() =>
        createCaptureLease({
          admit() {
            const scope = latest.current;
            if (disposed || !mounted.current || scope.active === false)
              throw new Error("DICTATION_CAPTURE_UNAVAILABLE");
            const api = hosts.getPaseoClient(scope.serverId);
            return () => {
              if (
                disposed ||
                !mounted.current ||
                latest.current.active === false ||
                latest.current.serverId !== scope.serverId
              )
                return false;
              try {
                return hosts.getPaseoClient(scope.serverId) === api;
              } catch {
                return false;
              }
            };
          },
          start: () => recorderRef.current.start(),
          stop: () => recorderRef.current.stop(),
          emit: (pcm) => latest.current.onPcmSegment(pcm),
          error: () => latest.current.onError?.(new Error("DICTATION_CAPTURE_FAILED")),
          interrupted: () => latest.current.onInterruption?.(),
        }),
      );
      leaseRef.current = lease;
      useEffect(() => {
        mounted.current = true;
        leases.add(lease);
        const unsubscribe = hosts.subscribe(lease.refresh);
        return () => {
          mounted.current = false;
          unsubscribe();
          leases.delete(lease);
          void lease.retire().catch(() => undefined);
        };
      }, [lease]);
      useEffect(lease.refresh, [lease, active, config.serverId]);
      return { start: lease.start, stop: lease.stop, volume: recorder.volume };
    },
    async dispose() {
      disposed = true;
      await Promise.all([...leases].map((lease) => lease.dispose()));
      leases.clear();
    },
  };
}
