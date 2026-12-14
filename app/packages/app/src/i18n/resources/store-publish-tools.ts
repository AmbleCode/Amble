import type { SupportedLocale } from "../locales";
import { storePublishToolsLocalResources } from "./store-publish-tools-local";
import { storePublishToolsScriptsResources } from "./store-publish-tools-scripts";
import { storePublishToolsToolkitResources } from "./store-publish-tools-toolkit";
import { storePublishToolsWebResources } from "./store-publish-tools-web";

const locales = [
  "ar",
  "de",
  "en",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt-BR",
  "ru",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
] as const satisfies readonly SupportedLocale[];

type Merged<L extends SupportedLocale> =
  (typeof storePublishToolsToolkitResources)[L] &
    (typeof storePublishToolsWebResources)[L] &
    (typeof storePublishToolsLocalResources)[L] &
    (typeof storePublishToolsScriptsResources)[L];

/** Secondary Publish panels (desktop/custom/tools, web, local), composed from per-panel bundles. */
export const storePublishToolsResources = Object.fromEntries(
  locales.map((locale) => [
    locale,
    {
      ...storePublishToolsToolkitResources[locale],
      ...storePublishToolsWebResources[locale],
      ...storePublishToolsLocalResources[locale],
      ...storePublishToolsScriptsResources[locale],
    },
  ]),
) as { [L in SupportedLocale]: Merged<L> };

export function withStorePublishTools<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return { ...resource, storePublishTools: storePublishToolsResources[locale] };
}
