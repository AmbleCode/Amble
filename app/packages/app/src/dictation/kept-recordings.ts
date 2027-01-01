/**
 * Recordings that still have no transcript after their composer let go of them (closed, computer
 * changed, access changed). The next composer for the same chat takes the recording back.
 *
 * Follows Paseo's dictation store (getpaseo/paseo, Apache-2.0), where a recording belongs to its
 * target, not to the composer. Held in memory only, never written out or sent by itself.
 */
const kept = new Map<string, string[]>();

/** A recording belongs to one chat on one computer, so it can never be sent to another. */
export function keptRecordingKey(
  serverId: string | null | undefined,
  recordingKey: string | undefined,
): string | null {
  return serverId && recordingKey ? `${serverId}\n${recordingKey}` : null;
}

/** Holds the array itself, so audio that arrives while the microphone closes still lands in it. */
export function keepRecording(key: string, segments: string[]): void {
  kept.set(key, segments);
}

export function takeKeptRecording(key: string): string[] | null {
  const segments = kept.get(key) ?? null;
  kept.delete(key);
  return segments;
}
