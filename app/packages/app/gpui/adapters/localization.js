import Desktop from "../desktop/src/NativeAmbleDesktop";
export function getLocales() {
  const languageTag = Desktop.locale().split(".")[0].replaceAll("_", "-");
  return [{ languageTag, languageCode: languageTag.split("-")[0] }];
}
