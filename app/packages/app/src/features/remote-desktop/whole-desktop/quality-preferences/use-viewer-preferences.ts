import { useCallback, useRef, useState } from "react";
import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import {
  claimDesktopCalibration,
  createDesktopQualityCalibration,
  initialDesktopQuality,
} from "./calibration";
import {
  DEFAULT_DESKTOP_QUALITY,
  DesktopQualityPreferenceSchema,
  type DesktopQualityPreference,
  type DesktopQualityCapability,
} from "./model";
import { useDesktopQualityPreferences, useDesktopQualityPreferencesReady } from "./store";

interface ViewerPreferenceState {
  hostId: string;
  preference: DesktopQualityPreference;
  requestPreference: DesktopQualityPreference;
  seeded: boolean;
  scope: object;
}

function savedQuality(hostId: string): DesktopQualityPreference {
  const { byHost, fallbackByHost } = useDesktopQualityPreferences.getState();
  return byHost[hostId] ?? fallbackByHost[hostId] ?? DEFAULT_DESKTOP_QUALITY;
}

/** Saved defaults seed each view once. Other views' edits never change a live capture. */
export function useDesktopViewerQualityPreferences(hostId: string) {
  const hydrated = useDesktopQualityPreferencesReady();
  const [state, setState] = useState<ViewerPreferenceState>({
    hostId,
    preference: DEFAULT_DESKTOP_QUALITY,
    requestPreference: DEFAULT_DESKTOP_QUALITY,
    seeded: false,
    scope: {},
  });
  let current = state;
  if (state.hostId !== hostId || (!state.seeded && hydrated)) {
    const preference = hydrated ? savedQuality(hostId) : DEFAULT_DESKTOP_QUALITY;
    current = {
      hostId,
      preference,
      requestPreference: preference,
      seeded: hydrated,
      scope: {},
    };
    // Render-time host reset prevents an effect from observing the previous host's choices.
    setState(current);
  }
  const owner = useRef(current);
  owner.current = current;
  const { scope, requestPreference, seeded } = current;
  const update = useCallback(
    (change: Partial<DesktopQualityPreference>) => {
      const live = owner.current;
      if (live.scope !== scope || !live.seeded) return;
      const preference = DesktopQualityPreferenceSchema.parse({ ...live.preference, ...change });
      const next = { ...live, preference, requestPreference: preference };
      owner.current = next;
      setState(next);
      useDesktopQualityPreferences.getState().update(hostId, preference);
    },
    [scope, hostId],
  );
  /** Commit only after the active host confirms the in-session bitrate change. */
  const saveLiveBitrate = useCallback(
    (bitrateKbps: number | null) => {
      const live = owner.current;
      if (live.scope !== scope || !live.seeded) return;
      const preference = DesktopQualityPreferenceSchema.parse({ ...live.preference, bitrateKbps });
      const next = { ...live, preference };
      owner.current = next;
      setState(next);
      useDesktopQualityPreferences.getState().update(hostId, preference);
    },
    [scope, hostId],
  );
  /** A later open uses confirmed live edits without reopening the current stream. */
  const getCapturePreference = useCallback(
    () => (owner.current.scope === scope ? owner.current.preference : requestPreference),
    [scope, requestPreference],
  );
  const beginCalibration = useCallback(
    (
      screen: StreamDesktopScreen | undefined,
      quality: DesktopQualityCapability | undefined,
      canMeasure: () => boolean,
    ) => {
      if (
        !seeded ||
        owner.current.scope !== scope ||
        useDesktopQualityPreferences.getState().byHost[hostId] ||
        useDesktopQualityPreferences.getState().fallbackByHost[hostId]
      )
        return null;
      const preference = initialDesktopQuality(screen, quality);
      if (!preference || !screen) return null;
      const release = claimDesktopCalibration(hostId);
      if (!release) return null;
      let expectedSaved: DesktopQualityPreference | undefined;
      const isCurrent = () =>
        owner.current.scope === scope &&
        owner.current.requestPreference === requestPreference &&
        useDesktopQualityPreferences.getState().byHost[hostId] === expectedSaved;
      const save = (choice: DesktopQualityPreference, reconnect: boolean) => {
        if (!isCurrent()) return;
        // A measured fallback serves this app run; only full quality is saved.
        if (reconnect) useDesktopQualityPreferences.getState().fallBack(hostId, choice);
        else useDesktopQualityPreferences.getState().update(hostId, choice);
        expectedSaved = useDesktopQualityPreferences.getState().byHost[hostId];
        const next = {
          ...owner.current,
          preference: choice,
          requestPreference: reconnect ? choice : requestPreference,
        };
        owner.current = next;
        setState(next);
      };
      const calibration = createDesktopQualityCalibration({
        preference,
        screen,
        canMeasure: () => isCurrent() && canMeasure(),
        onConnected: () => save(preference, false),
        onFinish: (choice, reconnect) => {
          save(choice, reconnect);
          release();
        },
      });
      return {
        ...calibration,
        dispose: () => {
          calibration.dispose();
          release();
        },
      };
    },
    [hostId, scope, requestPreference, seeded],
  );
  return {
    preference: current.preference,
    requestPreference,
    ready: current.seeded,
    update,
    saveLiveBitrate,
    getCapturePreference,
    beginCalibration,
  };
}
