import type { TFunction } from "i18next";
import { i18n } from "@/i18n/i18next";
import type { ModelCostTier } from "@getpaseo/protocol/agent-types";

/**
 * What the catalogue says about a model that a person should weigh: a lower or higher cost than
 * the usual tier, and when it retires. A standard cost says nothing. Null when there is nothing
 * to add.
 */
export function modelCatalogueLabel(
  model: { costTier?: ModelCostTier; retiresAt?: string },
  now = Date.now(),
  t: TFunction = i18n.t,
): string | null {
  const parts: string[] = [];
  if (model.costTier === "low") parts.push(t("modelCatalogue.costLow"));
  if (model.costTier === "high") parts.push(t("modelCatalogue.costHigh"));
  const retiresAt = model.retiresAt ? Date.parse(model.retiresAt) : Number.NaN;
  if (Number.isFinite(retiresAt)) {
    if (retiresAt <= now) {
      parts.push(t("modelCatalogue.retired"));
    } else {
      const date = new Date(retiresAt).toLocaleDateString(i18n.language, {
        month: "short",
        day: "numeric",
      });
      parts.push(t("modelCatalogue.retiresOn", { date }));
    }
  }
  return parts.length ? parts.join(" · ") : null;
}
