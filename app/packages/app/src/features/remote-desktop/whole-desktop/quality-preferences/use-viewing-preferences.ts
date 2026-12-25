import { useCallback, useMemo, useRef, useState, type SetStateAction } from "react";
import { useDesktopQualityPreferences, useDesktopQualityPreferencesReady } from "./store";
import {
  DEFAULT_DESKTOP_VIEWING,
  DesktopViewingPreferenceSchema,
  type DesktopViewingPreference,
} from "./viewing-model";

/** Seed each view once; another view's saved edits do not change this live view. */
export function useDesktopViewerViewingPreferences(hostId: string) {
  const hydrated = useDesktopQualityPreferencesReady();
  const scope = useMemo(() => ({ hostId }), [hostId]);
  const [state, setState] = useState({
    scope,
    preference: DEFAULT_DESKTOP_VIEWING,
    seeded: false,
  });
  let current = state;
  if (state.scope !== scope || (!state.seeded && hydrated)) {
    current = {
      scope,
      preference: hydrated
        ? (useDesktopQualityPreferences.getState().viewingByHost[hostId] ?? DEFAULT_DESKTOP_VIEWING)
        : DEFAULT_DESKTOP_VIEWING,
      seeded: hydrated,
    };
    setState(current);
  }
  const owner = useRef(current);
  owner.current = current;
  const update = useCallback(
    <Key extends keyof DesktopViewingPreference>(
      key: Key,
      change: SetStateAction<DesktopViewingPreference[Key]>,
    ) => {
      const latest = owner.current;
      if (latest.scope !== scope || !latest.seeded) return;
      const value = typeof change === "function" ? change(latest.preference[key]) : change;
      if (value === latest.preference[key]) return;
      const preference = DesktopViewingPreferenceSchema.parse({
        ...latest.preference,
        [key]: value,
      });
      const next = { ...latest, preference };
      owner.current = next;
      setState(next);
      useDesktopQualityPreferences.getState().updateViewing(hostId, { [key]: value });
    },
    [hostId, scope],
  );
  const setters = useMemo(() => {
    const setter =
      <Key extends keyof DesktopViewingPreference>(key: Key) =>
      (value: SetStateAction<DesktopViewingPreference[Key]>) =>
        update(key, value);
    return {
      setFit: setter("fit"),
      setZoom: setter("zoom"),
      setPointerMode: setter("pointerMode"),
      setTrackpadSensitivity: setter("trackpadSensitivity"),
      setCaptureSystemShortcuts: setter("captureSystemShortcuts"),
      setSwapMouseButtons: setter("swapMouseButtons"),
      setReverseScrolling: setter("reverseScrolling"),
      setCapturedMouse: setter("capturedMouse"),
      setSendPenTouch: setter("sendPenTouch"),
      setPreferModernCodecs: setter("preferModernCodecs"),
      setSendGamepad: setter("sendGamepad"),
      setShowStats: setter("showStats"),
      setShowCompactStats: setter("showCompactStats"),
      setShowKeyboardTools: setter("showKeyboardTools"),
      setShowWarnings: setter("showWarnings"),
      setShowLocalCursor: setter("showLocalCursor"),
      setMuteWhenInactive: setter("muteWhenInactive"),
      setAudioMuted: setter("audioMuted"),
      setAudioQuality: setter("audioQuality"),
    };
  }, [update]);
  return { preference: current.preference, ready: current.seeded, ...setters };
}
