import type { TFunction } from "i18next";

/** Names the variable that locks a setting, except ones that carry the old product name. */
export function setByHint(t: TFunction, name: string): string {
  if (name.startsWith("PASEO_")) return t("settings.voice.setByEnvironment");
  return t("settings.voice.setBy", { name });
}
