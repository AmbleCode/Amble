import type { SupportedLocale } from "../locales";
import { storePublishAr } from "./store-publish-ar";
import { storePublishEn } from "./store-publish-en";
import { storePublishEs } from "./store-publish-es";
import { storePublishFr } from "./store-publish-fr";
import { storePublishJa } from "./store-publish-ja";
import { storePublishKo } from "./store-publish-ko";
import { storePublishPtBr } from "./store-publish-pt-BR";
import { storePublishRu } from "./store-publish-ru";
import { storePublishUk } from "./store-publish-uk";
import { storePublishZhCn } from "./store-publish-zh-CN";

/** Mobile (Google Play / App Store) Publish workflow copy, composed beside each locale. */
export const storePublishResources = {
  ar: storePublishAr,
  en: storePublishEn,
  es: storePublishEs,
  fr: storePublishFr,
  ja: storePublishJa,
  ko: storePublishKo,
  "pt-BR": storePublishPtBr,
  ru: storePublishRu,
  uk: storePublishUk,
  "zh-CN": storePublishZhCn,
} as const;

export function withStorePublish<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return { ...resource, storePublish: storePublishResources[locale] };
}
