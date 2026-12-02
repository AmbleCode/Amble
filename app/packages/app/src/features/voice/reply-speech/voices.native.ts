import { useEffect, useState } from "react";
import * as Speech from "expo-speech";
import type { DeviceVoice } from "./voices";

export type { DeviceVoice } from "./voices";

/** Voices installed in the system text-to-speech engine. */
export function useDeviceVoices(): DeviceVoice[] {
  const [voices, setVoices] = useState<DeviceVoice[]>([]);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const available = await Speech.getAvailableVoicesAsync();
        if (cancelled) return;
        setVoices(
          available.map((voice) => ({
            id: voice.identifier,
            label: voice.name,
            language: voice.language,
          })),
        );
      } catch {
        // No engine voices to list; the picker keeps offering the device default.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);
  return voices;
}
