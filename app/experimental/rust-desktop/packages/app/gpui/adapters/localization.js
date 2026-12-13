// Modified by Amble Contributors. See experimental/rust-desktop/NOTICE.md.
import Desktop from "../desktop/src/NativePaseoDesktop";
import { systemLocale } from "./system-locale";

export function getLocales() {
  const languageTag = systemLocale(Desktop.locale());
  return [{ languageTag, languageCode: languageTag.split("-")[0] }];
}
