// Adapted from Notification sounds, a Paseo plugin (MIT),
// github.com/BenKlingner/notification-sounds, client/synth.ts at 56c6059.
// Copyright (c) 2026 Ben Klingner
// Changes for Amble: six of its synthesized tones, no volume setting, a data URL as output.
// Only the synthesized tones are taken. The plugin's recorded sounds are under another licence.
// No Hermes Conduit audio is used.

type Wave = "sine" | "triangle";

interface Note {
  /** Start time in seconds. */
  at: number;
  /** Frequency in Hz; `to` glides linearly to a second frequency over the note. */
  freq: number;
  to?: number;
  /** Length in seconds, including the decay tail. */
  dur: number;
  gain: number;
  wave?: Wave;
  attack?: number;
  /** Decay time constant in seconds; smaller is more percussive. */
  decay: number;
  /** Extra partials as [frequency ratio, relative gain, decay multiplier]. */
  partials?: [number, number, number][];
}

const BELL: [number, number, number][] = [
  [2.0, 0.35, 0.6],
  [2.76, 0.25, 0.45],
  [5.4, 0.12, 0.25],
];
const MARIMBA: [number, number, number][] = [
  [4.0, 0.3, 0.2],
  [9.2, 0.08, 0.1],
];

const TONE_NOTES = {
  chime: [
    { at: 0, freq: 1046.5, dur: 0.6, gain: 0.5, decay: 0.22, partials: BELL },
    { at: 0.13, freq: 1568, dur: 0.9, gain: 0.45, decay: 0.3, partials: BELL },
  ],
  ding: [{ at: 0, freq: 880, dur: 1.2, gain: 0.55, decay: 0.4, partials: BELL }],
  bell: [
    {
      at: 0,
      freq: 659.3,
      dur: 1.6,
      gain: 0.5,
      decay: 0.55,
      partials: [
        [2.0, 0.5, 0.7],
        [3.01, 0.3, 0.5],
        [4.17, 0.2, 0.4],
        [5.43, 0.12, 0.3],
      ],
    },
  ],
  marimba: [
    { at: 0, freq: 880, dur: 0.45, gain: 0.55, decay: 0.12, partials: MARIMBA },
    { at: 0.1, freq: 1108.7, dur: 0.45, gain: 0.5, decay: 0.12, partials: MARIMBA },
    { at: 0.2, freq: 1318.5, dur: 0.6, gain: 0.5, decay: 0.16, partials: MARIMBA },
  ],
  bubble: [
    { at: 0, freq: 380, to: 900, dur: 0.09, gain: 0.5, attack: 0.004, decay: 0.05 },
    { at: 0.11, freq: 480, to: 1150, dur: 0.11, gain: 0.5, attack: 0.004, decay: 0.06 },
  ],
  soft: [
    {
      at: 0,
      freq: 587.3,
      dur: 0.9,
      gain: 0.45,
      attack: 0.06,
      decay: 0.3,
      partials: [[2, 0.15, 0.6]],
    },
  ],
} satisfies Record<string, Note[]>;

export type ToneId = keyof typeof TONE_NOTES;

export const TONE_IDS = Object.keys(TONE_NOTES) as ToneId[];

export function isToneId(value: unknown): value is ToneId {
  return typeof value === "string" && Object.hasOwn(TONE_NOTES, value);
}

const SAMPLE_RATE = 22050;

function oscillator(wave: Wave, phase: number): number {
  if (wave === "sine") return Math.sin(phase);
  const cycle = phase / (2 * Math.PI);
  return 1 - 4 * Math.abs(cycle - Math.floor(cycle) - 0.5);
}

function render(notes: readonly Note[]): Int16Array {
  const length = Math.max(...notes.map((note) => note.at + note.dur)) + 0.02;
  const samples = new Float32Array(Math.ceil(length * SAMPLE_RATE));
  for (const note of notes) {
    const start = Math.floor(note.at * SAMPLE_RATE);
    const count = Math.floor(note.dur * SAMPLE_RATE);
    const attack = note.attack ?? 0.008;
    const wave = note.wave ?? "sine";
    const voices: [number, number, number][] = [[1, 1, 1], ...(note.partials ?? [])];
    const phases = voices.map(() => 0);
    for (let i = 0; i < count; i++) {
      const t = i / SAMPLE_RATE;
      const progress = i / count;
      const freq = note.to === undefined ? note.freq : note.freq + (note.to - note.freq) * progress;
      // Short fade at the very end keeps every note click-free.
      const tail = Math.min(1, (count - i) / (0.01 * SAMPLE_RATE));
      const rise = Math.min(1, t / attack);
      let value = 0;
      voices.forEach(([ratio, level, decayScale], index) => {
        phases[index] += (2 * Math.PI * freq * ratio) / SAMPLE_RATE;
        const envelope = rise * Math.exp(-t / (note.decay * decayScale)) * tail;
        value += oscillator(index === 0 ? wave : "sine", phases[index]) * level * envelope;
      });
      samples[start + i] += value * note.gain;
    }
  }
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)));
  }
  return pcm;
}

function wavBytes(pcm: Int16Array): Uint8Array {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i], true);
  return bytes;
}

const urls = new Map<ToneId, string>();

/** The tone as a playable WAV data URL, synthesized on first use. */
export function toneDataUrl(id: ToneId): string {
  let url = urls.get(id);
  if (!url) {
    const bytes = wavBytes(render(TONE_NOTES[id]));
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    url = `data:audio/wav;base64,${btoa(binary)}`;
    urls.set(id, url);
  }
  return url;
}
