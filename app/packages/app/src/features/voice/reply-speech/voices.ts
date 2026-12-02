/** An on-device text-to-speech voice a bot can read replies with. */
export interface DeviceVoice {
  /** `voiceURI` on the web, the engine's identifier on native. Stored on the bot. */
  id: string;
  label: string;
  language?: string;
}

/** Fallback with no speech engine (Node/tests). Native and web have their own files. */
export function useDeviceVoices(): DeviceVoice[] {
  return [];
}
