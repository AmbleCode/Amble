import { describe, expect, it } from 'vitest';
import { applyLocalStreamPlayback, streamHasAudio } from './stream-playback';

describe('local stream playback', () => {
  const video = (audio: boolean) => ({
    muted: true,
    volume: 1,
    srcObject: { getAudioTracks: () => (audio ? [{ readyState: 'live' }] : []) },
  });

  it('keeps video-only streams silent', () => {
    const element = video(false);
    expect(applyLocalStreamPlayback(element, { active: true, muted: false, volume: 1 })).toEqual({
      hasAudio: false,
      playingAudio: false,
    });
    expect(element.muted).toBe(true);
  });

  it('respects panel activity, mute, volume and a retired audio track', () => {
    const element = video(true);
    expect(applyLocalStreamPlayback(element, { active: true, muted: false, volume: 0.4 })).toEqual({
      hasAudio: true,
      playingAudio: true,
    });
    expect(element.volume).toBe(0.4);
    expect(
      applyLocalStreamPlayback(element, { active: false, muted: false, volume: 0 }).playingAudio,
    ).toBe(false);
    expect(element.muted).toBe(true);
    element.srcObject = { getAudioTracks: () => [{ readyState: 'ended' }] };
    expect(streamHasAudio(element.srcObject)).toBe(false);
  });

  it('clamps invalid volume without touching remote state', () => {
    const element = video(true);
    applyLocalStreamPlayback(element, { active: true, muted: false, volume: Number.NaN });
    expect(element.volume).toBe(0);
    expect(element.muted).toBe(true);
  });
});
