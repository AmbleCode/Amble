// A bot's read-aloud voice is a device voice id or a voice on the computer running Amble. Host
// voices are stored as `host-kokoro:<speakerId>` (local Kokoro) or `host-openai:<voice>` (the
// OpenAI voice set in Settings > Voice), so older saved ids keep meaning a device voice.

const KOKORO_PREFIX = "host-kokoro:";
const OPENAI_PREFIX = "host-openai:";

export type HostVoice =
  | { engine: "local"; speakerId: number }
  | { engine: "openai"; voice: string };

export function encodeHostVoice(voice: HostVoice): string {
  return voice.engine === "local"
    ? `${KOKORO_PREFIX}${voice.speakerId}`
    : `${OPENAI_PREFIX}${voice.voice}`;
}

/** The host voice a saved id names, or null for a device voice, an empty id or a malformed one. */
export function parseHostVoice(saved: string | undefined): HostVoice | null {
  if (!saved) return null;
  if (saved.startsWith(KOKORO_PREFIX)) {
    const speakerId = Number(saved.slice(KOKORO_PREFIX.length));
    return Number.isInteger(speakerId) && speakerId >= 0 ? { engine: "local", speakerId } : null;
  }
  if (saved.startsWith(OPENAI_PREFIX)) {
    const voice = saved.slice(OPENAI_PREFIX.length);
    return /^[A-Za-z0-9_-]{1,40}$/.test(voice) ? { engine: "openai", voice } : null;
  }
  return null;
}
