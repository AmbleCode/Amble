import log from "electron-log/main";

/**
 * A WebRTC receiver holds video back to smooth playback, which adds directly to
 * the delay of controlling a desktop. A sender that states a playout delay with
 * a zero minimum, and a maximum of 500 ms or less, makes every viewer show
 * frames as they arrive, including viewers released before this host.
 *
 * libwebrtc reads this from a field trial, so it applies to all video this app
 * sends and must be set before Chromium starts.
 */
const TRIAL = "WebRTC-ForceSendPlayoutDelay";
/** `off` restores the receiver's own buffering; 1-500 sets the maximum delay. */
export const REMOTE_PLAYOUT_ENV = "AMBLE_REMOTE_PLAYOUT_MAX_MS";
const LOW_LATENCY_LIMIT_MS = 500;

interface ChromiumSwitches {
  getSwitchValue(name: string): string;
  appendSwitch(name: string, value?: string): void;
}

function requestedMaximum(setting: string | undefined): number | null {
  const value = setting?.trim();
  if (!value) return LOW_LATENCY_LIMIT_MS;
  const maximum = Number(value);
  return Number.isInteger(maximum) && maximum >= 1 && maximum <= LOW_LATENCY_LIMIT_MS
    ? maximum
    : null;
}

/** Returns the maximum applied, or null when the app's switches were left alone. */
export function applyRemotePlayoutDelay(
  commandLine: ChromiumSwitches,
  env: Readonly<Record<string, string | undefined>>,
): number | null {
  const maximum = requestedMaximum(env[REMOTE_PLAYOUT_ENV]);
  // A field trial already given on the command line wins over this default.
  const existing = commandLine.getSwitchValue("force-fieldtrials");
  if (maximum === null || existing.includes(`${TRIAL}/`)) {
    log.info("[stream-relay] playout delay left to Chromium");
    return null;
  }
  const prefix = existing && !existing.endsWith("/") ? `${existing}/` : existing;
  commandLine.appendSwitch("force-fieldtrials", `${prefix}${TRIAL}/min_ms:0,max_ms:${maximum}/`);
  log.info("[stream-relay] playout delay", { maximumMs: maximum });
  return maximum;
}
