import { Buffer } from "buffer";
import { rasterMime, rasterPixels } from "./image-budget";
import {
  legacyBound,
  legacyInvalid,
  legacyRange,
  legacyView,
  type LegacyBudget,
} from "./legacy-container";
import { descendants, legacyRecord, legacyRecords, type LegacyRecord } from "./legacy-records";
export class LegacyImages {
  private count = 0;
  private pixels = 0;
  constructor(private readonly budget: LegacyBudget) {}
  blip(record: LegacyRecord): string | null {
    this.budget.step();
    const png = record.type === 0xf01e,
      jpeg = record.type === 0xf01d;
    if (!png && !jpeg) {
      this.budget.unsupported("metafile-or-bitmap-picture");
      return null;
    }
    const one = png ? [0x6e0] : [0x46a, 0x6e2],
      two = png ? [0x6e1] : [0x46b, 0x6e3];
    if (record.version !== 0 || (!one.includes(record.instance) && !two.includes(record.instance)))
      legacyInvalid();
    const offset = two.includes(record.instance) ? 33 : 17;
    const bytes = legacyRange(record.body, offset, record.body.length - offset);
    legacyBound(bytes.length, 4 * 1024 * 1024);
    const mime = rasterMime(bytes);
    if (mime !== (png ? "image/png" : "image/jpeg")) legacyInvalid();
    legacyBound(++this.count, 100);
    const area = rasterPixels(bytes);
    if (area === null) legacyInvalid();
    legacyBound((this.pixels += area), 32_000_000);
    return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  /** MS-ODRAW OfficeArtFBSE: fixed36 + even cbName; otherwise foDelay addresses Pictures. */
  entry(record: LegacyRecord, pictures: Uint8Array): string | null {
    const data = legacyRange(record.body, 0, 36),
      view = legacyView(data),
      name = data[33];
    if (record.version !== 2 || name % 2 || name > 254) legacyInvalid();
    const begin = 36 + name;
    legacyRange(record.body, 36, name);
    if (record.body.length > begin) {
      const blip = legacyRecord(record.body, begin, this.budget);
      if (
        begin + 8 + blip.body.length !== record.body.length ||
        view.getUint32(20, true) !== 8 + blip.body.length
      )
        legacyInvalid();
      return this.blip(blip);
    }
    if (view.getUint32(24, true) === 0) return null;
    const offset = view.getUint32(28, true);
    if (offset === 0xffffffff) legacyInvalid();
    return this.blip(legacyRecord(pictures, offset, this.budget));
  }
  word(data: Uint8Array, offset: number): { uri: string; width: number; height: number } | null {
    const header = legacyView(legacyRange(data, offset, 68)),
      length = header.getInt32(0, true);
    if (header.getUint16(4, true) !== 68) legacyInvalid();
    const whole = legacyRange(data, offset, length),
      kind = header.getUint16(6, true);
    if (kind !== 0x64 && kind !== 0x66) {
      this.budget.unsupported("field-or-unsupported-picture");
      return null;
    }
    let start = 68;
    if (kind === 0x66) start += 1 + legacyRange(whole, start, 1)[0]; // Saved path is skipped, never resolved.
    const records = legacyRecords(whole.subarray(start), this.budget);
    const direct = descendants(records, 0xf01e)[0] ?? descendants(records, 0xf01d)[0];
    const embedded = descendants(records, 0xf007)[0];
    let uri: string | null = null;
    if (direct) uri = this.blip(direct);
    else if (embedded) uri = this.entry(embedded, new Uint8Array());
    if (!uri) {
      this.budget.unsupported("unsupported-inline-picture");
      return null;
    }
    const w = (header.getInt16(28, true) * header.getUint16(32, true)) / 1000;
    const h = (header.getInt16(30, true) * header.getUint16(34, true)) / 1000;
    if (w < 15 || h < 15 || w > 31680 || h > 31680) legacyInvalid();
    return { uri, width: w / 15, height: h / 15 };
  }
}
