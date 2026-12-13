import { i18n } from "./i18next";

/**
 * Tests that build fixed translators for other languages (`i18n.getFixedT("fr")`) do not select
 * a language, so the lazily loaded resources must be requested first. The bundled backend reads
 * synchronously, so every locale is registered before the importing test module evaluates.
 * Import this for its side effect from such tests; production code never needs it.
 */
await i18n.loadLanguages([
  "ar",
  "de",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt-BR",
  "ru",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
]);
