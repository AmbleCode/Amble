/** Pure observations only. Callers own source admission, complete reads/hashes and lifetime checks. */
const version = "https://git-lfs.github.com/spec/v1";
const versions = new Set([version, "https://hawser.github.com/spec/v1", "http://git-media.io/v/2"]);
const digestPattern = /^[a-f0-9]{64}$/;
const maxSize = 9223372036854775807n;
export const LFS_POINTER_BYTE_LIMIT = 1024;

export interface LfsPointer {
  readonly kind: "pointer";
  readonly oid: string;
  /** Decimal string preserves values above Number.MAX_SAFE_INTEGER without rounding. */
  readonly size: string;
  readonly canonical: boolean;
  readonly extensions: readonly { key: string; oid: string }[];
}
export type LfsPointerObservation =
  | LfsPointer
  | { readonly kind: "empty" | "not-pointer" }
  | {
      readonly kind: "unverified-pointer";
      readonly reason:
        | "incomplete"
        | "oversized"
        | "encoding"
        | "syntax"
        | "version"
        | "hash"
        | "size"
        | "extension";
    };
type UnverifiedPointer = Extract<LfsPointerObservation, { kind: "unverified-pointer" }>;
const unknown = (reason: UnverifiedPointer["reason"]): UnverifiedPointer => ({
  kind: "unverified-pointer",
  reason,
});

function decimalSize(text: string): string | null {
  if (!/^\d{1,19}$/.test(text)) return null;
  const value = BigInt(text);
  return value <= maxSize ? value.toString() : null;
}

function pointerFields(
  lines: string[],
): { fields: Map<string, string>; extensions: { key: string; oid: string }[] } | UnverifiedPointer {
  const fields = new Map<string, string>();
  const extensions: { key: string; oid: string }[] = [];
  const priorities = new Set<string>();
  const coreKeys = ["oid", "size"];
  let nextCore = 0;
  for (const line of lines) {
    if (nextCore === coreKeys.length) return unknown("syntax");
    const split = line.indexOf(" ");
    if (split < 1 || line.includes("\r") || line.includes("\0")) return unknown("syntax");
    const key = line.slice(0, split),
      value = line.slice(split + 1);
    if (fields.has(key)) return unknown("syntax");
    if (key === "oid" || key === "size") {
      if (key !== coreKeys[nextCore]) return unknown("syntax");
      nextCore += 1;
      fields.set(key, value);
      continue;
    }
    const extension = /^ext-([0-9])-([a-z0-9.-]+)$/.exec(key);
    if (
      !extension ||
      priorities.has(extension[1]) ||
      !value.startsWith("sha256:") ||
      !digestPattern.test(value.slice(7))
    )
      return unknown("extension");
    priorities.add(extension[1]);
    extensions.push({ key, oid: value.slice(7) });
    fields.set(key, value);
  }
  return { fields, extensions };
}

/** The complete encoded blob must be smaller than 1024 bytes; a prefix is never a verified pointer. */
export function parseLfsPointer(bytes: Uint8Array, complete = true): LfsPointerObservation {
  if (!complete) return unknown("incomplete");
  if (bytes.byteLength >= LFS_POINTER_BYTE_LIMIT) return unknown("oversized");
  if (bytes.byteLength === 0) return { kind: "empty" };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return unknown("encoding");
  }
  // The reference parser trims Unicode whitespace, but a UTF-8 BOM is not whitespace.
  if (text.includes("\uFEFF")) return unknown("encoding");
  const lines = text
    .replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "")
    .split(/\r?\n/)
    .filter(Boolean);
  if (!lines[0]?.startsWith("version ")) return { kind: "not-pointer" };
  if (!versions.has(lines[0].slice(8))) return unknown("version");
  const parsed = pointerFields(lines.slice(1));
  if ("kind" in parsed) return parsed;
  const { fields, extensions } = parsed;
  const rawOid = fields.get("oid");
  if (!rawOid?.startsWith("sha256:") || !digestPattern.test(rawOid.slice(7)))
    return unknown("hash");
  const rawSize = fields.get("size");
  const size = rawSize === undefined ? null : decimalSize(rawSize);
  if (size === null) return unknown("size");
  extensions.sort((left, right) => {
    if (left.key < right.key) return -1;
    return left.key > right.key ? 1 : 0;
  });
  const oid = rawOid.slice(7);
  const canonical =
    size === "0"
      ? ""
      : `version ${version}\n${extensions.map((item) => `${item.key} sha256:${item.oid}\n`).join("")}oid sha256:${oid}\nsize ${size}\n`;
  return { kind: "pointer", oid, size, extensions, canonical: text === canonical };
}

export interface LfsWorkingObservation {
  readonly pointer: LfsPointerObservation;
  readonly byteLength: string;
  /** Only a complete content hash from the admitted read owner belongs here. */
  readonly completeSha256: string | null;
}
export type LfsContentState =
  | "ordinary"
  | "pointer-like"
  | "pointer"
  | "hydrated"
  | "modified"
  | "missing"
  | "unverified";

function classifyPointerContent(
  recorded: LfsPointer,
  working: LfsWorkingObservation,
  length: string,
): LfsContentState {
  const plain = recorded.extensions.length === 0;
  const hash = working.completeSha256;
  if (plain && hash === recorded.oid && length === recorded.size) return "hydrated";
  if (working.pointer.kind === "pointer") {
    return recorded.oid === working.pointer.oid &&
      recorded.size === working.pointer.size &&
      JSON.stringify(recorded.extensions) === JSON.stringify(working.pointer.extensions)
      ? "pointer"
      : "unverified";
  }
  // Extensions can transform both size and hash. Never run them or assume storage bytes are output bytes.
  if (!plain) return "unverified";
  if (length !== recorded.size) return "modified";
  if (!hash || !digestPattern.test(hash)) return "unverified";
  return "modified";
}

/** Neither attributes nor a non-pointer prefix alone proves that the LFS payload is hydrated. */
export function classifyLfsContent(
  attribute: "lfs" | "other" | "unknown",
  recorded: LfsPointerObservation,
  working: LfsWorkingObservation | null,
): LfsContentState {
  if (attribute !== "lfs") {
    if (recorded.kind === "pointer" || working?.pointer.kind === "pointer") return "pointer-like";
    return attribute === "other" ? "ordinary" : "unverified";
  }
  if (working === null) return "missing";
  const length = decimalSize(working.byteLength);
  if (length === null) return "unverified";
  if (recorded.kind === "empty") {
    return length === "0" && working.pointer.kind === "empty" ? "hydrated" : "modified";
  }
  if (recorded.kind !== "pointer") return "unverified";
  return classifyPointerContent(recorded, working, length);
}
