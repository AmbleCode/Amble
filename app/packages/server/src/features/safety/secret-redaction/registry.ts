import { REDACTED } from "./redact.js";

const MIN_VALUE_CHARS = 8;
/** Shortest line of a multi-line secret worth registering alone (the scrub is a substring match). */
const MIN_LINE_CHARS = 24;
const MAX_VALUES = 512;
const PEM_ARMOR = "-----BEGIN ";
const KEY_BODY_LINE = /^[A-Za-z0-9+/=]{16,}$/;

/** Every PEM-bearing text in `value`: itself, and each string inside it when it is JSON. */
function pemTexts(value: string): string[] {
  if (!value.includes(PEM_ARMOR)) return [];
  const texts = [value];
  if (!value.includes("\\n")) return texts;
  let stack: unknown[];
  try {
    stack = [JSON.parse(value)];
  } catch {
    stack = [value.replaceAll("\\n", "\n")];
  }
  while (stack.length) {
    const item = stack.pop();
    if (Array.isArray(item)) stack.push(...item);
    else if (item && typeof item === "object") stack.push(...Object.values(item));
    else if (typeof item === "string" && item.includes(PEM_ARMOR)) texts.push(item);
  }
  return texts;
}

/** The forms a secret can resurface in once something has split, joined or encoded it. */
export function secretFragments(value: string): string[] {
  const fragments = new Set<string>();
  const whole = value.trim();
  if (whole.length >= MIN_VALUE_CHARS) fragments.add(whole);
  if (/[\r\n]/.test(whole)) {
    const joined = whole.replace(/[\r\n]/g, "");
    // `us\neu` -> `useu` would scrub ordinary words, so a short joined form is not registered.
    if (joined.length >= MIN_VALUE_CHARS * 2) fragments.add(joined);
    for (const line of whole.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length >= MIN_LINE_CHARS) fragments.add(trimmed);
    }
  }
  for (const text of pemTexts(value)) {
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (KEY_BODY_LINE.test(line)) fragments.add(line);
    }
  }
  if (whole.length >= MIN_VALUE_CHARS && !/[\r\n]/.test(whole)) {
    const encoded = encodeURIComponent(whole);
    if (encoded !== whole) fragments.add(encoded);
  }
  return [...fragments];
}

/**
 * Exact-value scrub for secrets the process itself applied (saved keys, configured headers): once a
 * multi-line value is split by a pipe or an env dump the `KEY=value` shape is gone, so shape-based
 * passes miss its body lines. Values live only in memory and are never returned or listed.
 */
export class SecretValueRegistry {
  private fragments = new Set<string>();

  register(value: string | undefined): void {
    if (!value) return;
    for (const fragment of secretFragments(value)) {
      if (this.fragments.size >= MAX_VALUES && !this.fragments.has(fragment)) {
        const oldest = this.fragments.values().next().value;
        if (oldest !== undefined) this.fragments.delete(oldest);
      }
      this.fragments.add(fragment);
    }
  }

  redact(text: string): string {
    if (!text || this.fragments.size === 0) return text;
    let out = text;
    for (const fragment of [...this.fragments].sort((a, b) => b.length - a.length)) {
      if (out.includes(fragment)) out = out.split(fragment).join(REDACTED);
    }
    return out;
  }

  clear(): void {
    this.fragments.clear();
  }
}

/** Process-wide registry fed by the owners that apply secrets. */
export const appliedSecrets = new SecretValueRegistry();
