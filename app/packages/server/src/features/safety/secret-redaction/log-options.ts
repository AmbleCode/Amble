import { redactForArchive } from "./index.js";

/**
 * Pino options that route log text through the shared redactor, so the daemon log never keeps a
 * credential-shaped string that a call site forgot to mask. Applies to the message, to string
 * fields of the logged object (two levels), and to serialized errors. Pino's own path redaction
 * (`REDACT_PATHS`) still runs on top.
 */
const MAX_DEPTH = 2;
const MAX_STRING = 64 * 1024;

function redactString(value: string): string {
  // Bound the work: very long strings are cut before matching, never skipped.
  const text = value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}...[truncated]` : value;
  return redactForArchive(text);
}

/** Plain data, including pino's serialized errors (a bare `{}` prototype with no constructor). */
function isPlainObject(value: object): boolean {
  let prototype = Object.getPrototypeOf(value);
  while (prototype !== null && prototype !== Object.prototype) {
    if (Object.prototype.hasOwnProperty.call(prototype, "constructor")) return false;
    prototype = Object.getPrototypeOf(prototype);
  }
  return true;
}

function redactValue(value: unknown, depth: number): unknown {
  if (typeof value === "string") return redactString(value);
  if (depth >= MAX_DEPTH || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((entry) => redactValue(entry, depth + 1));
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) out[key] = redactValue(entry, depth + 1);
  return out;
}

export interface RedactingLogOptions {
  hooks: { logMethod: (args: unknown[], method: (...args: unknown[]) => void) => void };
  serializers: { err: (error: unknown) => unknown };
}

export function redactingLogOptions(
  serializeError: (error: Error) => unknown,
): RedactingLogOptions {
  return {
    hooks: {
      logMethod(args, method) {
        let safe: unknown[];
        try {
          // A logged Error stays an Error so pino's `err` serializer can still format it.
          safe = args.map((arg) => (arg instanceof Error ? arg : redactValue(arg, 0)));
        } catch {
          safe = args;
        }
        method.apply(this, safe);
      },
    },
    serializers: {
      err(error) {
        const serialized = error instanceof Error ? serializeError(error) : error;
        return redactValue(serialized, 0);
      },
    },
  };
}
