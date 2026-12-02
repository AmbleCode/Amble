import { useRef } from "react";
export interface ReaderSource {
  bytes: Uint8Array;
  fileName: string;
}
export function equivalentReaderBytes(previous: Uint8Array, next: Uint8Array) {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  for (let offset = 0; offset < next.length; offset++)
    if (previous[offset] !== next[offset]) return false;
  return true;
}
/** Owner-scoped identity for fresh equivalent buffers; never caches bytes globally. */
export function useReaderSource(bytes: Uint8Array, fileName: string): ReaderSource {
  const source = useRef({ bytes, fileName });
  if (source.current.fileName !== fileName || !equivalentReaderBytes(source.current.bytes, bytes))
    source.current = { bytes, fileName };
  return source.current;
}
