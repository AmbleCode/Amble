import { enLocalized } from "./locales/en";

// Web keeps English in the entry chunk and fetches another language's catalog
// only when it is selected. i18next accepts an asynchronous backend read, so a
// saved non-English locale swaps in after the chunk arrives; until then the
// English resources remain the fallback. A failed fetch keeps English rather
// than blocking startup.
export function readBundledOverlayLocale(language: string): unknown | Promise<unknown> {
  switch (language) {
    case "en":
      return enLocalized;
    case "ar":
      return import("./locales/ar").then((module) => module.arLocalized);
    case "es":
      return import("./locales/es").then((module) => module.esLocalized);
    case "fr":
      return import("./locales/fr").then((module) => module.frLocalized);
    case "ja":
      return import("./locales/ja").then((module) => module.jaLocalized);
    case "ko":
      return import("./locales/ko").then((module) => module.koLocalized);
    case "pt-BR":
      return import("./locales/pt-BR").then((module) => module.ptBRLocalized);
    case "ru":
      return import("./locales/ru").then((module) => module.ruLocalized);
    case "zh-CN":
      return import("./locales/zh-CN").then((module) => module.zhCNLocalized);
    case "uk":
      return import("./locales/uk").then((module) => module.ukLocalized);
    default:
      return undefined;
  }
}
