/**
 * Field and name masking for Teach a Bot (ADR-0162).
 *
 * The deny rule below includes portions
 * Copyright (c) 2026 CopilotKit (MIT). See
 * `legal/third-party-notices.txt`. Short words match only as whole words, so "topping", "shipping"
 * and "hotpot" are not sensitive. It is applied to metadata only; a value is never read to decide.
 *
 * Everything else here is Amble's own: bounded text, control-character stripping and the name shape
 * scrub. The host re-applies the rule to every collector event before a step exists.
 */

export const SENSITIVE_FIELD =
  /password|secret|token|one.time|verification|credit.card|security.code|passcode|card.?(?:number|num|no)(?![a-z])|cardholder|card.?verification|(?:^|[^a-z])(?:cc-|(?:cvc|cvv|csc|pin|otp)(?![a-z]))/i;

/**
 * Amble's additions to that rule, kept from the slice 2 implementation so the ADR's never-store
 * list loses nothing: API keys, SSNs, bank details and two-factor labels.
 */
const AMBLE_SENSITIVE_EXTRA =
  /api[-_ ]?key|pass[-_ ]?phrase|\bssn\b|social[-_ ]?security|routing[-_ ]?number|account[-_ ]?number|\biban\b|\b2fa\b|\bmfa\b/i;

export const SENSITIVE_AUTOCOMPLETE = /(current-password|new-password|one-time-code|cc-)/i;

export const REDACTED = "[redacted]";
export const SENSITIVE_NAME = "[sensitive field]";

export interface FieldMetadata {
  inputType?: string;
  autocomplete?: string;
  fieldName?: string;
  fieldId?: string;
  placeholder?: string;
  label?: string;
  name?: string;
  sensitive?: boolean;
}

/** True when the field's own metadata says it holds a secret. The value is never read to decide. */
export function isSensitiveField(meta: FieldMetadata): boolean {
  if (meta.sensitive === true) return true;
  if ((meta.inputType ?? "").toLowerCase() === "password") return true;
  if (SENSITIVE_AUTOCOMPLETE.test(meta.autocomplete ?? "")) return true;
  return [meta.fieldName, meta.fieldId, meta.placeholder, meta.label, meta.name].some(
    (text) =>
      typeof text === "string" && (SENSITIVE_FIELD.test(text) || AMBLE_SENSITIVE_EXTRA.test(text)),
  );
}

// Control characters, bidi overrides and zero-width joiners: page text is data, never instructions.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g;

/** Control characters and markup removed, whitespace collapsed, length capped. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(CONTROL, " ")
    .replace(/[<>`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Long unbroken runs and email addresses in a human-readable name are replaced. */
export function scrubName(value: string): string {
  return value
    .replace(/[A-Za-z0-9_+/=-]{32,}/g, REDACTED)
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, REDACTED);
}

/**
 * A selector keeps its syntax characters (`>`, `[`, `]`, quotes, `#`) because stripping them
 * changes what the selector finds. Only control characters and length are bounded.
 */
export function cleanSelector(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL, " ").trim().slice(0, max);
}
