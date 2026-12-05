/** Local receiver policy only. It never changes the host's audio device. */
export function streamHasAudio(stream: unknown): boolean {
  if (!stream || typeof stream !== "object") return false;
  const getAudioTracks = (stream as { getAudioTracks?: unknown }).getAudioTracks;
  if (typeof getAudioTracks !== "function") return false;
  const tracks = getAudioTracks.call(stream) as unknown;
  return Array.isArray(tracks) && tracks.some((track) => track && track.readyState !== "ended");
}

export function applyLocalStreamPlayback(
  video: { muted: boolean; volume: number; readonly srcObject: unknown },
  settings: { active: boolean; muted: boolean; volume: number },
): { hasAudio: boolean; playingAudio: boolean } {
  const hasAudio = streamHasAudio(video.srcObject);
  const volume = Number.isFinite(settings.volume) ? Math.max(0, Math.min(1, settings.volume)) : 0;
  video.volume = volume;
  video.muted = !hasAudio || !settings.active || settings.muted || volume === 0;
  return { hasAudio, playingAudio: hasAudio && !video.muted };
}
