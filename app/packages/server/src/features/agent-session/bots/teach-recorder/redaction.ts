import {
  SONG_LIVE_RECORD_MAX_STEPS,
  SONG_LIVE_SELECTOR_BY,
  type SongLiveRecordedStep,
  type SongLiveSelector,
} from "@getpaseo/protocol/song-live-browser";
import { containsPassphrase, redactSecrets } from "../../../safety/secret-redaction/index.js";
import {
  SENSITIVE_NAME,
  cleanSelector,
  cleanText,
  isSensitiveField,
  scrubName,
  type FieldMetadata,
} from "./masking.js";

/**
 * Host-side rules for Teach-by-recording (ADR-0162, ADR-0182). The page-side collector already withholds
 * values of sensitive fields; everything here runs again on what it sent, deny by default, before a step
 * exists. The field deny rule has its MIT notice in `masking.ts`.
 */

export const NAME_MAX = 80;
export const HINT_MAX = 120;
export const VALUE_MAX = 200;
export const URL_MAX = 200;
export const REDACTED_TEXT = "[redacted]";
/** The whole recording, as JSON, stays under this size. */
export const RECORDING_MAX_BYTES = 24 * 1024;

export type RawFieldMeta = FieldMetadata;
export { cleanText, isSensitiveField };

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

const CREDENTIAL_SHAPES: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:password|passwd|pwd|secret|token|api[_-]?key|auth)\s*[:=]\s*\S+/i,
];

/** Credential-shaped text: key and token shapes, JWTs, key headers, card numbers that pass Luhn, long mixed tokens. */
export function looksCredential(text: string): boolean {
  if (CREDENTIAL_SHAPES.some((shape) => shape.test(text)) || containsPassphrase(text)) return true;
  for (const run of text.match(/\d(?:[ -]?\d){12,18}/g) ?? []) {
    const digits = run.replace(/\D/g, "");
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return true;
  }
  for (const token of text.match(/[A-Za-z0-9+/_=-]{32,}/g) ?? []) {
    if (/[A-Za-z]/.test(token) && /\d/.test(token)) return true;
  }
  return false;
}

/** Descriptive text (a name, a hint, a title): credential-shaped text is replaced, long runs and emails removed. */
export function safeDescription(value: unknown, max: number): string {
  const text = cleanText(value, max * 2);
  if (!text) return "";
  if (looksCredential(text)) return REDACTED_TEXT;
  const scrubbed = scrubName(redactSecrets(text)).replace(/\d{9,}/g, REDACTED_TEXT);
  return scrubbed.slice(0, max);
}

/**
 * A selector candidate. Selector text comes from attributes the page controls, so it is bounded and
 * dropped when it carries a credential shape. A selector never contains a field value.
 */
export function safeSelectors(raw: unknown): SongLiveSelector[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: SongLiveSelector[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as { by?: unknown; selector?: unknown };
    if (typeof record.by !== "string" || typeof record.selector !== "string") continue;
    if (!SONG_LIVE_SELECTOR_BY.includes(record.by as SongLiveSelector["by"])) continue;
    const selector = cleanSelector(record.selector, VALUE_MAX);
    if (!selector || selector.length < 2) continue;
    if (looksCredential(selector)) continue;
    out.push({ by: record.by as SongLiveSelector["by"], selector });
    if (out.length >= 8) break;
  }
  return out.length > 0 ? out : undefined;
}

/** Origin and path only: no credentials, query values or fragment; token-like path segments become `:id`. */
export function scrubUrl(raw: unknown): { url: string; origin: string; path: string } | null {
  if (typeof raw !== "string") return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const path = parsed.pathname
    .split("/")
    .map((segment) => {
      if (/^[A-Za-z0-9_-]{24,}$/.test(segment) && /\d/.test(segment)) return ":id";
      return looksCredential(segment) ? ":id" : segment;
    })
    .join("/");
  const origin = parsed.origin;
  return { url: `${origin}${path}`.slice(0, URL_MAX), origin, path };
}

const AUTH_PATH =
  /(^|\/)(log-?in|sign-?in|signin|sign-?on|auth|oauth2?|sso|password|passwords|reset-password|2fa|mfa|verify|verification|checkout\/payment|payment)(\/|$|\.)/i;

/** A sign-in or payment page: no typed text, selections or keys are kept while the Owner is on it. */
export function isAuthPage(path: string, hasPasswordField: boolean): boolean {
  return hasPasswordField || AUTH_PATH.test(path);
}

export interface RawEvent {
  t: "click" | "type" | "select" | "check" | "key" | "scroll" | "wait";
  role?: string;
  name?: string;
  hint?: string;
  value?: string;
  key?: string;
  checked?: boolean;
  inputType?: string;
  selectors?: unknown;
  /** Collector clock (epoch ms); the host uses it to infer a wait between actions. */
  at?: number;
  meta?: RawFieldMeta;
}

const KEYS = new Set(["Enter", "Escape", "Tab"]);

function compact(step: SongLiveRecordedStep): SongLiveRecordedStep {
  return Object.fromEntries(
    Object.entries(step).filter(([, v]) => v !== undefined && v !== ""),
  ) as unknown as SongLiveRecordedStep;
}

function clickStep(event: RawEvent, sensitive: boolean, role: string | undefined) {
  const name = safeDescription(event.name, NAME_MAX);
  if (!name && !role) return null;
  return compact({
    kind: "click",
    role,
    name: sensitive ? undefined : name,
    hint: sensitive ? undefined : safeDescription(event.hint, HINT_MAX),
    inputType: safeDescription(event.inputType ?? event.meta?.inputType, 40) || undefined,
    selectors: safeSelectors(event.selectors),
  });
}

/** type, select and check carry a value, so every deny rule applies. */
function valueStep(event: RawEvent, sensitive: boolean, role: string | undefined) {
  const kind = event.t as "type" | "select" | "check";
  const selectors = safeSelectors(event.selectors);
  const inputType = safeDescription(event.inputType ?? event.meta?.inputType, 40) || undefined;
  if (sensitive)
    return compact({
      kind,
      role,
      name: SENSITIVE_NAME,
      redacted: "sensitive_field",
      inputType,
      selectors,
    });
  const name = safeDescription(event.name, NAME_MAX);
  const hint = safeDescription(event.hint, HINT_MAX);
  if (kind === "check")
    return compact({
      kind,
      role,
      name,
      hint,
      inputType,
      selectors,
      value: event.checked ? "checked" : "unchecked",
    });
  const raw = cleanText(event.value, VALUE_MAX * 2);
  if (!raw) return compact({ kind, role, name, hint, inputType, selectors });
  if (looksCredential(raw))
    return compact({
      kind,
      role,
      name,
      hint,
      inputType,
      selectors,
      entered: true,
      redacted: "credential_text",
    });
  // ADR-0162 owner decision 2026-11-25: the value is never kept, only the fact it was entered.
  return compact({ kind, role, name, hint, inputType, selectors, entered: true });
}

/**
 * A typed or chosen value, kept only in memory long enough to scrub echoes from names, titles and
 * selectors. It is never added to a step or a draft, and it is not returned to a client.
 */
export function typedValueOf(event: RawEvent): string | null {
  if (event.t !== "type" && event.t !== "select") return null;
  const raw = cleanText(event.value, VALUE_MAX);
  return raw || null;
}

/**
 * Remove an entered value from every descriptive field of a step. Names, hints and URLs lose the
 * value (long values by substring, short ones only when the whole field is the value); a selector
 * that contains it is dropped. The value itself is never added to the step.
 */
export function scrubStepValues(
  step: SongLiveRecordedStep,
  values: readonly string[],
): SongLiveRecordedStep {
  if (values.length === 0) return step;
  const scrub = (text: string | undefined): string | undefined => {
    if (!text) return text;
    let next = text;
    for (const value of values) {
      if (!value) continue;
      if (value.length >= 3) next = next.split(value).join(REDACTED_TEXT);
      else if (next === value) next = REDACTED_TEXT;
    }
    return next;
  };
  const selectors = step.selectors?.filter(
    (selector) =>
      !values.some(
        (value) =>
          value.length > 0 &&
          (value.length >= 3 ? selector.selector.includes(value) : selector.selector === value),
      ),
  );
  return compact({
    ...step,
    name: scrub(step.name),
    hint: scrub(step.hint),
    url: scrub(step.url),
    ...(selectors && selectors.length > 0 ? { selectors } : { selectors: undefined }),
  });
}

/** A scroll distance, relative to where the page was when the step was built. */
function scrollStep(event: RawEvent): SongLiveRecordedStep | null {
  const raw = cleanText(event.value, 12);
  if (!/^-?\d{1,6}$/.test(raw)) return null;
  const delta = Number(raw);
  if (!Number.isFinite(delta) || delta === 0) return null;
  const bounded = Math.max(-20_000, Math.min(20_000, Math.trunc(delta)));
  return compact({
    kind: "scroll",
    value: `${bounded > 0 ? "down" : "up"}:${Math.abs(bounded)}`,
  });
}

/**
 * One step from one raw page event, or null when nothing may be kept. Never throws: a failure here drops the event.
 * `authPage` drops everything that carries a value.
 */
export function buildStep(event: RawEvent, authPage: boolean): SongLiveRecordedStep | null {
  try {
    const sensitive = isSensitiveField(event.meta ?? {});
    const role = cleanText(event.role, 40) || undefined;
    if (event.t === "key") {
      if (sensitive || authPage || !KEYS.has(event.key ?? "")) return null;
      return compact({ kind: "key", value: event.key });
    }
    if (event.t === "scroll") return scrollStep(event);
    if (event.t === "click") return clickStep(event, sensitive, role);
    return authPage ? null : valueStep(event, sensitive, role);
  } catch {
    return null;
  }
}

export function stepsBytes(steps: readonly SongLiveRecordedStep[]): number {
  return JSON.stringify(steps).length;
}

export const MAX_STEPS = SONG_LIVE_RECORD_MAX_STEPS;
