export {
  botsLocaleOf,
  interpolate,
  translateSource,
  TRANSLATED_LOCALES,
  type BotsLocale,
  type TranslateOptions,
} from "./catalogue";
export { forgetOwnWords, keepAsWritten } from "./own-words";
export { SOURCES, type Source } from "./sources";
export {
  currentBotsLocale,
  setBotsLocale,
  translateNow,
  useBotsLocale,
  useBotsStrings,
  type BotsT,
} from "./use-strings";
export { translateChildren, translateLabel } from "./children";
