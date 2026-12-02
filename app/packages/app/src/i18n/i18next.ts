// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createInstance, type BackendModule } from "i18next";
import { initReactI18next } from "react-i18next";
import { observeI18nInit } from "./init";
import { enLocalized, readBundledOverlayLocale } from "@/features/navigation/i18n-overlay";

const bundledTranslations: BackendModule = {
  type: "backend",
  init() {},
  read(language, _namespace, callback) {
    const resources = readBundledOverlayLocale(language);
    // Web returns a promise for non-English catalogs so they stay out of the
    // entry chunk. Until it settles i18next keeps the English fallback; a
    // failed fetch is reported and startup continues in English.
    if (resources && typeof (resources as Promise<unknown>).then === "function") {
      void (resources as Promise<unknown>).then(
        (value) => callback(null, value as never),
        (error: unknown) => {
          console.error("[i18n] Failed to load the selected language", error);
          callback(error as Error, undefined);
        },
      );
      return;
    }
    callback(null, resources as never);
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

export { i18n };
