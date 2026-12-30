/**
 * The lock screen picture, carried from the elevated input service to the
 * viewing device in sealed frames. The service makes one picture per request;
 * this module builds the request and reassembles the chunks. Mirrors
 * `desktop/src/features/remote-desktop/elevated-input/native/screen_chunks.h`.
 *
 *   [0] 1 (screen chunk)  [1] 0
 *   u32 BE picture number, u16 BE chunk index, u16 BE chunk count,
 *   u16 BE width, u16 BE height, u32 BE lock instance, then JPEG bytes.
 *
 * The lock instance names the lock screen the picture was made of. Input made
 * on the picture carries it back, and the service drops it once that screen is
 * gone.
 * A count of 0 means there is no picture to show; a lock instance of 0 then says
 * the computer is not locked. Everything is bounded, and a
 * chunk out of order discards the picture rather than guessing.
 */
const HEADER = 18;
const MAX_PICTURE = 768 * 1024;
const MAX_CHUNK = 4096;
const MAX_CHUNKS = Math.ceil(MAX_PICTURE / (MAX_CHUNK - HEADER));
const MAX_SIDE = 1600;

export const elevatedScreenRequestPlaintext = (): Uint8Array =>
  new TextEncoder().encode('{"kind":"screen"}');

export interface ElevatedScreenPicture {
  jpeg: Uint8Array;
  width: number;
  height: number;
  /** The lock instance to send back with input made on this picture. */
  lock: number;
}

export type ElevatedScreenStep =
  | { status: "partial" }
  | { status: "picture"; picture: ElevatedScreenPicture }
  | { status: "none"; unlocked: boolean }
  | { status: "invalid" };

export function createElevatedScreenAssembler(): {
  push(plaintext: Uint8Array): ElevatedScreenStep;
  reset(): void;
} {
  let chunks: Uint8Array[] = [];
  let expected: {
    picture: number;
    count: number;
    width: number;
    height: number;
    lock: number;
  } | null = null;
  let total = 0;
  const reset = () => {
    chunks = [];
    expected = null;
    total = 0;
  };
  const invalid = (): ElevatedScreenStep => {
    reset();
    return { status: "invalid" };
  };
  return {
    reset,
    push(plaintext) {
      if (
        plaintext.length < HEADER ||
        plaintext.length > MAX_CHUNK ||
        plaintext[0] !== 1 ||
        plaintext[1] !== 0
      )
        return invalid();
      const view = new DataView(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
      const picture = view.getUint32(2);
      const index = view.getUint16(6);
      const count = view.getUint16(8);
      const width = view.getUint16(10);
      const height = view.getUint16(12);
      const lock = view.getUint32(14);
      if (count === 0) {
        reset();
        return { status: "none", unlocked: lock === 0 };
      }
      if (index === 0) {
        reset();
        if (count > MAX_CHUNKS || width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE)
          return invalid();
        expected = { picture, count, width, height, lock };
      }
      if (
        !expected ||
        expected.picture !== picture ||
        expected.count !== count ||
        expected.width !== width ||
        expected.height !== height ||
        expected.lock !== lock ||
        index !== chunks.length
      )
        return invalid();
      const data = plaintext.slice(HEADER);
      total += data.length;
      if (data.length === 0 || total > MAX_PICTURE) return invalid();
      chunks.push(data);
      if (chunks.length < count) return { status: "partial" };
      const jpeg = new Uint8Array(total);
      let at = 0;
      for (const chunk of chunks) {
        jpeg.set(chunk, at);
        at += chunk.length;
      }
      reset();
      return { status: "picture", picture: { jpeg, width, height, lock } };
    },
  };
}
