import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  botsLocaleOf,
  interpolate,
  translateSource,
  type BotsLocale,
  type TranslateOptions,
} from "./catalogue";

let current: BotsLocale = "en";

/** The locale the layout is showing now, for text drawn outside a component (alerts, labels). */
export function currentBotsLocale(): BotsLocale {
  return current;
}

/** Tests and the layout's own root set it; components follow the app's language through the hook. */
export function setBotsLocale(locale: BotsLocale) {
  current = locale;
}

/** `text` in the language the layout is showing. */
export function translateNow(text: string, options?: TranslateOptions): string {
  return translateSource(text, current, options);
}

/**
 * The language the app shows, as one the Bots catalogue knows. It follows the app's language
 * setting and re-renders when it changes. Where nothing reports a language (a bare test), the
 * last one set stays.
 */
export function useBotsLocale(): BotsLocale {
  const translation = useTranslation() as { i18n?: { language?: string } };
  const language = translation.i18n?.language;
  if (language) current = botsLocaleOf(language);
  return current;
}

const DOTTED_KEY = /^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)+$/;

/**
 * `t` for the new layout. The text itself is the key: a phrase in the catalogue is translated,
 * any other text is shown as written, and a dotted key (`botsActions.deleteSpecialistTitle`) is
 * one of Amble's own catalogue keys and goes to the app's translator. Source text is never handed
 * to i18next: its separators (`.` and `:`) would cut a sentence in two.
 */
export function useBotsStrings() {
  const translation = useTranslation();
  const locale = useBotsLocale();
  const appT = translation.t;
  const t = useCallback(
    (key: string, values?: Record<string, unknown>): string => {
      if (DOTTED_KEY.test(key)) return String(appT(key, values as never));
      return interpolate(translateSource(key, locale, { written: true }), values);
    },
    [appT, locale],
  );
  return { locale, t };
}

/** The `t` the new layout hands to helpers. */
export type BotsT = ReturnType<typeof useBotsStrings>["t"];
