import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { botsKnowledgeResources } from "@/i18n/resources/bots-knowledge";

export type BotsKnowledgeKey = keyof (typeof botsKnowledgeResources)["en"];
export type BotsKnowledgeText = (
  key: BotsKnowledgeKey,
  values?: Record<string, string | number>,
) => string;

/** Namespaced, English-defaulted text for the knowledge panel; every locale ships the same keys. */
export function useBotsKnowledgeText(): BotsKnowledgeText {
  const { t } = useTranslation();
  return useCallback(
    (key, values) => {
      const text = t(`botsKnowledge.${key}`, {
        defaultValue: botsKnowledgeResources.en[key],
        ...values,
      });
      // i18next fills placeholders itself; this only covers a bare English default before it is ready.
      return values
        ? text.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
            name in values ? String(values[name]) : match,
          )
        : text;
    },
    [t],
  );
}
