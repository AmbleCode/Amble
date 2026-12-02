import type { ReplySpeechPort } from "./controller";

/** Fallback with no speech engine (Node/tests). Native uses port.native.ts, web uses port.web.ts. */
export function createDeviceSpeechPort(
  _getVoice?: () => string | undefined,
): ReplySpeechPort | null {
  return null;
}
