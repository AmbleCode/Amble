// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as Localization from "expo-localization";
import { type ReactNode, useEffect, useMemo } from "react";
import { I18nextProvider } from "react-i18next";
import { isWeb } from "@/constants/platform";
import { useAppSettings } from "@/hooks/use-settings";
import { i18n } from "./i18next";
import { resolveSupportedLocale } from "./locales";
import { syncNativeLayoutDirection } from "./rtl";
import { ensureI18nLanguageForRender } from "./sync-language";

interface I18nProviderProps {
  children: ReactNode;
}

function getSystemLocales(): string[] {
  if (isWeb && typeof navigator !== "undefined" && navigator.languages.length > 0) {
    return [...navigator.languages];
  }

  return Localization.getLocales().map((locale) => locale.languageTag);
}

export function I18nProvider({ children }: I18nProviderProps) {
  const { settings, isLoading } = useAppSettings();
  const systemLocales = useMemo(() => getSystemLocales(), []);
  const locale = resolveSupportedLocale(settings.language, systemLocales);

  // Until stored settings load, "system" is only a placeholder; its catalog must not win the race.
  if (!isLoading) ensureI18nLanguageForRender(locale, i18n);

  // Wait for stored settings so the default locale cannot clear a saved Arabic direction.
  useEffect(() => {
    if (!isLoading) {
      syncNativeLayoutDirection(locale);
    }
  }, [isLoading, locale]);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
