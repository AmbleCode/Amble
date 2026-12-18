import type { useTranslation } from "react-i18next";
import {
  botsReviewDelegateResources,
  type BotsReviewDelegateKey,
} from "@/i18n/resources/bots-review-delegate";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsReviewDelegateResources.en;

/**
 * The words for handing a chat to a Bot and for reviewing what a Bot proposed. They live in one
 * i18next namespace of their own so the canonical chat can use them without the Bots layout's
 * sentence-lookup, and English stays the source the translations are keyed by.
 */
export function tx(t: T, key: BotsReviewDelegateKey, values?: Record<string, string>): string {
  return t(`botsReviewDelegate.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });
}
