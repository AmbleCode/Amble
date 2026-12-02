import { expandLegacyGzip } from "./legacy-gzip.js";
import { readLegacyXml } from "./legacy-xml.js";
export function legacyText(
  bytes: Uint8Array,
  compressed: boolean,
  budget = { expanded: 0 },
): string[] {
  const data = compressed ? expandLegacyGzip(bytes, budget) : bytes;
  return readLegacyXml(new TextDecoder("utf-8", { fatal: true }).decode(data));
}
