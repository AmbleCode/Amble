/* eslint-disable @typescript-eslint/no-require-imports -- literal requires keep the selected catalog in this platform bundle */
// Native (and non-web) locale lookup. Literal requires keep every locale bundled
// for offline use while evaluating its resource module only when selected.
export function readBundledOverlayLocale(language: string): unknown {
  switch (language) {
    case "en":
      return require("./locales/en").enLocalized;
    case "ar":
      return require("./locales/ar").arLocalized;
    case "de":
      return require("./locales/de").deLocalized;
    case "es":
      return require("./locales/es").esLocalized;
    case "fr":
      return require("./locales/fr").frLocalized;
    case "id":
      return require("./locales/id").idLocalized;
    case "it":
      return require("./locales/it").itLocalized;
    case "ja":
      return require("./locales/ja").jaLocalized;
    case "ko":
      return require("./locales/ko").koLocalized;
    case "pl":
      return require("./locales/pl").plLocalized;
    case "pt-BR":
      return require("./locales/pt-BR").ptBRLocalized;
    case "ru":
      return require("./locales/ru").ruLocalized;
    case "tr":
      return require("./locales/tr").trLocalized;
    case "zh-CN":
      return require("./locales/zh-CN").zhCNLocalized;
    case "zh-TW":
      return require("./locales/zh-TW").zhTWLocalized;
    case "uk":
      return require("./locales/uk").ukLocalized;
    default:
      return undefined;
  }
}
