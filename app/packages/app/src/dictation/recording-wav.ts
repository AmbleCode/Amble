// Adapted from Paseo (getpaseo/paseo, Apache-2.0), packages/app/src/dictation/recording-wav.ts.
import { Buffer } from "buffer";

const WAV_HEADER_BYTES = 44;
const SAMPLE_RATE = 16000;

function buildPcm16WavHeader(dataBytes: number): Uint8Array {
  const header = new Uint8Array(WAV_HEADER_BYTES);
  const view = new DataView(header.buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);
  return header;
}

/** A mono 16 kHz PCM16 WAV file from the recording's base64 segments. */
export function buildDictationRecordingWav(segments: readonly string[]): Uint8Array {
  const chunks = segments.map((segment) => Buffer.from(segment, "base64"));
  const dataBytes = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  const file = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
  file.set(buildPcm16WavHeader(dataBytes), 0);
  let offset = WAV_HEADER_BYTES;
  for (const chunk of chunks) {
    file.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return file;
}

export function dictationRecordingFileName(now: Date = new Date()): string {
  const pad = (value: number) => value.toString().padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `dictation-${date}-${time}.wav`;
}
