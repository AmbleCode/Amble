import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { botsCorrectionsResources } from "@/i18n/resources/bots-corrections";

export type CorrectionsKey = keyof (typeof botsCorrectionsResources)["en"];

/** Namespaced, English-defaulted text; every locale ships the same keys. */
export function useCorrectionsText() {
  const { t } = useTranslation();
  return useCallback(
    (key: CorrectionsKey, values?: Record<string, string | number>): string => {
      const text = t(`botsCorrections.${key}`, {
        defaultValue: botsCorrectionsResources.en[key],
        ...values,
      });
      // i18next fills placeholders itself; this covers a bare English default before it is ready.
      return values
        ? text.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
            name in values ? String(values[name]) : match,
          )
        : text;
    },
    [t],
  );
}
