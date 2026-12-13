import type { ReactNode } from "react";
import { translateSource, type BotsLocale, type TranslateOptions } from "./catalogue";

/**
 * Text children in `locale`. A piece of text, or a run of text and numbers a screen built from
 * parts (`{count} {noun}`), is read as one phrase; anything else (elements, a Bot's own text
 * mixed with markup) is left as it is.
 */
export function translateChildren(
  children: ReactNode,
  locale: BotsLocale,
  options?: TranslateOptions,
): ReactNode {
  if (locale === "en") return children;
  if (typeof children === "string") return translateSource(children, locale, options);
  if (
    Array.isArray(children) &&
    children.length > 1 &&
    children.every((part) => typeof part === "string" || typeof part === "number")
  ) {
    const whole = children.join("");
    const translated = translateSource(whole, locale, options);
    return translated === whole ? children : translated;
  }
  return children;
}

/** A label or hint for a screen reader or a field, in `locale`; anything else is returned as is. */
export function translateLabel<Value>(value: Value, locale: BotsLocale): Value {
  if (typeof value !== "string" || locale === "en") return value;
  return translateSource(value, locale, { label: true }) as Value;
}
