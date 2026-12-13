import { useCallback, useEffect, useState } from "react";

import {
  EMPTY_WAKE_SETTINGS,
  readWakeSettings,
  setWakeListeningEnabled,
  type WakeSettings,
} from "@/features/voice/wake/wake-store";

/** The phone's wake-phrase settings, kept on this device. Off until the user turns it on. */
export function useWakeSettings(): {
  settings: WakeSettings;
  setEnabled: (enabled: boolean) => void;
} {
  const [settings, setSettings] = useState<WakeSettings>(EMPTY_WAKE_SETTINGS);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const next = await readWakeSettings();
        if (!cancelled) setSettings(next);
      } catch {
        // The page keeps its off state when the settings cannot be read.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);
  const setEnabled = useCallback((enabled: boolean) => {
    const save = async () => {
      try {
        setSettings(await setWakeListeningEnabled(enabled));
      } catch {
        // A failed save leaves the switch where it was; the next read reports the truth.
      }
    };
    void save();
  }, []);
  return { settings, setEnabled };
}
