/* eslint-disable @typescript-eslint/no-require-imports -- literal requires keep the selected catalog in this platform bundle */
// Native (and non-web) locale lookup. Literal requires keep every locale bundled
// for offline use while evaluating its resource module only when selected.
export function readBundledOverlayLocale(language: string): unknown {
  switch (language) {
    case "en":
      return require("./locales/en").enLocalized;
    case "ar":
      return require("./locales/ar").arLocalized;
    case "es":
      return require("./locales/es").esLocalized;
    case "fr":
      return require("./locales/fr").frLocalized;
    case "ja":
      return require("./locales/ja").jaLocalized;
    case "ko":
      return require("./locales/ko").koLocalized;
    case "pt-BR":
      return require("./locales/pt-BR").ptBRLocalized;
    case "ru":
      return require("./locales/ru").ruLocalized;
    case "zh-CN":
      return require("./locales/zh-CN").zhCNLocalized;
    case "uk":
      return require("./locales/uk").ukLocalized;
    default:
      return undefined;
  }
}
