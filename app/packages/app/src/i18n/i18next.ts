// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createInstance, type BackendModule } from "i18next";
import { initReactI18next } from "react-i18next";
import { observeI18nInit } from "./init";
import { enLocalized, readBundledOverlayLocale } from "@/features/navigation/i18n-overlay";
import type { SupportedLocale } from "./locales";

const bundledTranslations: BackendModule = {
  type: "backend",
  init() {},
  read(language, _namespace, deliver) {
    const resources = readBundledOverlayLocale(language);
    // Web returns a promise for non-English catalogs so they stay out of the
    // entry chunk. A failed fetch is reported and the language does not change.
    if (resources && typeof (resources as Promise<unknown>).then === "function") {
      void (resources as Promise<unknown>).then(
        (value) => deliver(null, value as never),
        (error: unknown) => {
          console.error("[i18n] Failed to load the selected language", error);
          deliver(error as Error, undefined);
        },
      );
      return;
    }
    // Native catalogs are read synchronously. Deliver them on a later tick so the language never
    // changes before its catalog has loaded, as on web.
    void Promise.resolve().then(() => deliver(null, resources as never));
  },
};

const i18n = createInstance();

observeI18nInit(
  i18n
    .use(bundledTranslations)
    .use(initReactI18next)
    .init({
      compatibilityJSON: "v4",
      fallbackLng: "en",
      lng: "en",
      partialBundledLanguages: true,
      resources: {
        en: { translation: enLocalized },
      },
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false,
      },
    }),
);

// The app loads a locale itself before selecting it. i18next remembers a failed backend read for
// the life of the page, so going through it would make one dropped download permanent. A bundle
// already in the store is never read through the backend. The backend still serves callers that
// select a language directly, such as tests.
export async function loadLocale(locale: SupportedLocale): Promise<void> {
  if (locale === "en" || i18n.hasResourceBundle(locale, "translation")) {
    return;
  }
  const resources = (await readBundledOverlayLocale(locale)) as object;
  i18n.addResourceBundle(locale, "translation", resources, true, true);
}

export { i18n };
