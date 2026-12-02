import { OfficeReadError, OFFICE_LIMITS } from "../model";
import { validateOle } from "../ole-container";

export interface LegacyActivity {
  signal?: AbortSignal;
  isActive?: () => boolean;
}
export function legacyActive(activity: LegacyActivity) {
  if (activity.signal?.aborted || activity.isActive?.() === false) {
    const error = new Error("Document rendering was cancelled");
    error.name = "AbortError";
    throw error;
  }
}
export function legacyInvalid(): never {
  throw new OfficeReadError("OFFICE_INVALID");
}
export function legacyRange(bytes: Uint8Array, offset: number, length: number): Uint8Array {
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(length) ||
    offset < 0 ||
    length < 0 ||
    length > bytes.length - offset
  )
    legacyInvalid();
  return bytes.subarray(offset, offset + length);
}
export const legacyView = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export function legacyBound(value: number, maximum: number) {
  if (!Number.isSafeInteger(value) || value < 0) legacyInvalid();
  if (value > maximum) throw new OfficeReadError("OFFICE_LIMIT");
}
export class LegacyBudget {
  records = 0;
  text = 0;
  work = 0;
  partial = 0;
  private output: string[] = [];
  private length = 0;
  readonly limitations = new Set<string>();
  constructor(readonly activity: LegacyActivity = {}) {}
  step(count = 1) {
    legacyActive(this.activity);
    legacyBound((this.work += count), 2_000_000);
  }
  record(count = 1) {
    this.step(count);
    legacyBound((this.records += count), OFFICE_LIMITS.nodes);
  }
  characters(count: number) {
    legacyBound((this.text += count), OFFICE_LIMITS.text);
  }
  unsupported(kind: string) {
    this.partial++;
    this.limitations.add(kind);
  }
  append(value: string) {
    this.step();
    legacyBound(this.length + value.length, 24 * 1024 * 1024);
    this.length += value.length;
    this.output.push(value);
  }
  finish() {
    legacyActive(this.activity);
    return this.output.join("");
  }
}
export function legacyEscape(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
}
export const legacyFont = (value: string) => value.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 80);
export function legacyUnicode(text: string) {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code >= 0xdc00 && code <= 0xdfff) legacyInvalid();
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) legacyInvalid();
    }
  }
  return text;
}

/** The existing exclusive-sector/chain/allocation admission MUST precede CFB. */
export async function openLegacyContainer(bytes: Uint8Array, activity: LegacyActivity = {}) {
  legacyActive(activity);
  validateOle(bytes);
  legacyActive(activity);
  const { CFB } = await import("xlsx");
  legacyActive(activity);
  const container = CFB.read(bytes, { type: "array" });
  legacyActive(activity);
  const streams = new Map<string, Uint8Array>();
  const root = container.FullPaths[0];
  if (!root) legacyInvalid();
  for (let index = 1; index < container.FullPaths.length; index++) {
    const item = container.FileIndex[index];
    if (item.type !== 2) continue;
    const full = container.FullPaths[index];
    if (!full.startsWith(root)) legacyInvalid();
    const name = full.slice(root.length);
    if (name.includes("/")) continue; // Embedded storages are never executed or interpreted as document roots.
    const key = name.toLowerCase();
    if (streams.has(key)) legacyInvalid();
    const data =
      item.content instanceof Uint8Array ? item.content : Uint8Array.from(item.content ?? []);
    legacyBound(data.length, OFFICE_LIMITS.memberBytes);
    streams.set(key, data);
  }
  if (streams.has("encryptedpackage") || streams.has("encryptioninfo"))
    throw new OfficeReadError("OFFICE_ENCRYPTED");
  return {
    get(name: string, optional = false): Uint8Array {
      const data = streams.get(name.toLowerCase());
      if (!data && !optional) legacyInvalid();
      return data ?? new Uint8Array();
    },
  };
}
export type LegacyContainer = Awaited<ReturnType<typeof openLegacyContainer>>;
