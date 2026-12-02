import { SESSION_REFERENCE_FORMATS } from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import { maskPassphrases } from "@/features/safety/secret-redaction";
import {
  portableKnowledgeSchema,
  sealKnowledgeRecord,
  validKnowledgeIdentity,
} from "./knowledge-format";

export const SESSION_BUNDLE_MAX_BYTES = 2 * 1024 * 1024;
export const SESSION_BUNDLE_MAX_ENTRIES = 100;
export const SESSION_BUNDLE_MAX_TEXT_LENGTH = 64_000;
const text = z.string().max(SESSION_BUNDLE_MAX_TEXT_LENGTH);
const entry = z
  .object({ kind: z.string().max(100), timestamp: z.string().max(100), text })
  .strict();
const sessionBundleV1Schema = z
  .object({
    format: z.enum(SESSION_REFERENCE_FORMATS),
    version: z.literal(1),
    purpose: z.literal("human-review-only"),
    exportedAt: z.string().datetime(),
    title: z.string().max(1000),
    provider: z.string().max(100),
    model: z.string().max(1000).nullable(),
    transcript: z.array(entry).max(SESSION_BUNDLE_MAX_ENTRIES),
    selection: z.object({ partial: z.boolean(), description: z.string().max(1000) }).strict(),
    workingTreeDiff: z.string().max(750_000).nullable(),
    verification: z.array(text).max(100),
    redactions: z.number().int().nonnegative(),
  })
  .strict();
export const sessionBundleSchema = z.union([
  sessionBundleV1Schema,
  sessionBundleV1Schema
    .extend({ version: z.literal(2), knowledge: portableKnowledgeSchema })
    .strict(),
]);
export type SessionBundle = z.infer<typeof sessionBundleSchema>;

export class SessionBundleError extends Error {
  constructor(
    public readonly code:
      | "SESSION_BUNDLE_INVALID"
      | "SESSION_BUNDLE_TOO_LARGE"
      | "SESSION_BUNDLE_READ_FAILED"
      | "SESSION_BUNDLE_SUMMARY_FAILED"
      | "SESSION_BUNDLE_SUMMARY_UNAVAILABLE",
  ) {
    const messages = {
      SESSION_BUNDLE_TOO_LARGE: "Session bundle exceeds the supported size.",
      SESSION_BUNDLE_READ_FAILED:
        "Could not read this conversation. Check access and the computer connection.",
      SESSION_BUNDLE_INVALID: "Invalid session bundle or unsupported version.",
      SESSION_BUNDLE_SUMMARY_FAILED:
        "Could not generate this handoff. Check the summary task and try again.",
      SESSION_BUNDLE_SUMMARY_UNAVAILABLE:
        "Summary generation is unavailable on this connection. Use Transcript reference or update the computer.",
    };
    super(messages[code]);
  }
}

export function utf8Bytes(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0)!;
    if (code < 128) bytes++;
    else if (code < 2048) bytes += 2;
    else if (code < 65536) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/** Scan every string, including diff, metadata and tool output. Never return matched secrets. */
export function redactSessionPayload<T>(payload: T): { value: T; redactions: number } {
  let count = 0;
  let unfinishedKey = false;
  const patterns = [
    // A missing END consumes the remainder: exporting a truncated key must fail closed.
    /-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?(?:-----END (?:[A-Z0-9 ]*PRIVATE KEY)-----|$)/g,
    /\b(?:sk-[A-Za-z0-9_-]{12,}|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[A-Z0-9]{16})\b/g,
    /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    /(?:authorization["']?\s*[:=]\s*["']?\s*(?:bearer|basic)\s+)[^\s"'\\,}]+/gi,
    /\b(?:[\w-]{0,64}(?:api[_-]?key|token|secret|password|passwd|credential|private[_-]?key)[\w-]{0,64})["']?\s*[:=]\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\r\n,}]+)/gi,
    /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+:[^\s/@]+@/gi,
    /(?:-----BEGIN PGP PRIVATE KEY BLOCK-----)[\s\S]*?(?:-----END PGP PRIVATE KEY BLOCK-----|$)/g,
  ];
  const secretField =
    /api[_-]?key|token|secret|password|passwd|pass[_-]?phrase|credential|private[_-]?key|authorization/i;
  const scan = (value: unknown, depth = 0, decodeJson = true): unknown => {
    if (depth > 32) {
      count++;
      return "[REDACTED]";
    }
    if (typeof value === "string") {
      // Tool events are exported as inert JSON text. Decode one layer to scan
      // credential values without losing commas/escaped quotes or nested fields.
      if (decodeJson && /^\s*[[{]/.test(value)) {
        try {
          const json: unknown = JSON.parse(value);
          if (json && typeof json === "object") return JSON.stringify(scan(json, depth + 1, false));
        } catch {
          /* Ordinary transcript text is scanned below. */
        }
      }
      let result = value;
      // Provider events can split a PEM block over several transcript entries.
      if (unfinishedKey) {
        const end = /-----END (?:[A-Z0-9 ]*PRIVATE KEY|PGP PRIVATE KEY BLOCK)-----/.exec(result);
        result = end ? "[REDACTED]" + result.slice(end.index + end[0].length) : "[REDACTED]";
        unfinishedKey = !end;
        count++;
      }
      for (const marker of result.matchAll(
        /-----(BEGIN|END) (?:[A-Z0-9 ]*PRIVATE KEY|PGP PRIVATE KEY BLOCK)-----/g,
      ))
        unfinishedKey = marker[1] === "BEGIN";
      result = maskPassphrases(result, () => {
        count++;
        return "[REDACTED]";
      });
      for (const pattern of patterns)
        result = result.replace(pattern, () => {
          count++;
          return "[REDACTED]";
        });
      return result;
    }
    if (Array.isArray(value)) return value.map((item) => scan(item, depth + 1, decodeJson));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => {
          const scanned = scan(item, depth + 1, decodeJson);
          // Only embedded tool JSON has arbitrary keys. Keep the bundle's schema keys fixed.
          const scannedKey = decodeJson ? key : (scan(key, depth + 1, false) as string);
          if (!decodeJson && secretField.test(key) && item !== null && item !== "[REDACTED]") {
            count++;
            return [scannedKey, "[REDACTED]"];
          }
          return [scannedKey, scanned];
        }),
      );
    return value;
  };
  return { value: scan(payload) as T, redactions: count };
}

export function redactBundle(bundle: SessionBundle): SessionBundle {
  const scanned = redactSessionPayload(bundle);
  // Redaction changes content; bind the exact redacted export, never its earlier private text.
  if (scanned.value.version === 2)
    scanned.value.knowledge.records = scanned.value.knowledge.records.map(
      ({ identity: _identity, ...value }) => sealKnowledgeRecord(value),
    );
  return { ...scanned.value, redactions: bundle.redactions + scanned.redactions };
}

export function parseSessionBundle(raw: string): SessionBundle {
  if (raw.length > SESSION_BUNDLE_MAX_BYTES || utf8Bytes(raw) > SESSION_BUNDLE_MAX_BYTES)
    throw new SessionBundleError("SESSION_BUNDLE_TOO_LARGE");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new SessionBundleError("SESSION_BUNDLE_INVALID");
  }
  const parsed = sessionBundleSchema.safeParse(value);
  if (!parsed.success) throw new SessionBundleError("SESSION_BUNDLE_INVALID");
  if (parsed.data.version === 2 && !parsed.data.knowledge.records.every(validKnowledgeIdentity))
    throw new SessionBundleError("SESSION_BUNDLE_INVALID");
  const redacted = redactBundle(parsed.data);
  // An unterminated key may consume later metadata. Refuse that final shape;
  // arbitrary private fields must not be restored merely to make it parse.
  if (!sessionBundleSchema.safeParse(redacted).success)
    throw new SessionBundleError("SESSION_BUNDLE_INVALID");
  return redacted;
}

/** The exact displayed preview is the export payload; never reread after approval. */
export function serializeSessionBundle(bundle: SessionBundle): string {
  const validated = sessionBundleSchema.safeParse(bundle);
  if (!validated.success)
    throw new SessionBundleError(
      validated.error.issues.some((issue) => issue.code === "too_big")
        ? "SESSION_BUNDLE_TOO_LARGE"
        : "SESSION_BUNDLE_INVALID",
    );
  if (
    validated.data.version === 2 &&
    !validated.data.knowledge.records.every(validKnowledgeIdentity)
  )
    throw new SessionBundleError("SESSION_BUNDLE_INVALID");
  const redacted = redactBundle(validated.data);
  if (!sessionBundleSchema.safeParse(redacted).success)
    throw new SessionBundleError("SESSION_BUNDLE_INVALID");
  const raw = JSON.stringify(redacted, null, 2);
  if (utf8Bytes(raw) > SESSION_BUNDLE_MAX_BYTES)
    throw new SessionBundleError("SESSION_BUNDLE_TOO_LARGE");
  return raw;
}
