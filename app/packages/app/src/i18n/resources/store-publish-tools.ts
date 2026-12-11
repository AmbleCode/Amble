import type { SupportedLocale } from "../locales";
import { publishSetupAssistantResources } from "./publish-setup-assistant";
import { storePublishToolsLocalResources } from "./store-publish-tools-local";
import { storePublishToolsScriptsResources } from "./store-publish-tools-scripts";
import { storePublishToolsToolkitResources } from "./store-publish-tools-toolkit";
import { storePublishToolsWebResources } from "./store-publish-tools-web";

const locales = [
  "ar",
  "en",
  "es",
  "fr",
  "ja",
  "ko",
  "pt-BR",
  "ru",
  "uk",
  "zh-CN",
] as const satisfies readonly SupportedLocale[];

type Merged<L extends SupportedLocale> = (typeof storePublishToolsToolkitResources)[L] &
  (typeof storePublishToolsWebResources)[L] &
  (typeof storePublishToolsLocalResources)[L] &
  (typeof storePublishToolsScriptsResources)[L] &
  (typeof publishSetupAssistantResources)[L];

/** Secondary Publish panels (desktop/custom/tools, web, local), composed from per-panel bundles. */
// Generic so the spreads stay one locale each instead of every combination of locales.
function bundle<L extends SupportedLocale>(locale: L) {
  const panels = {
    ...storePublishToolsToolkitResources[locale],
    ...storePublishToolsWebResources[locale],
    ...storePublishToolsLocalResources[locale],
    ...storePublishToolsScriptsResources[locale],
    ...publishSetupAssistantResources[locale],
  };
  return [locale, panels] as const;
}

export const storePublishToolsResources = Object.fromEntries(
  locales.map((locale) => bundle(locale)),
) as { [L in SupportedLocale]: Merged<L> };

export function withStorePublishTools<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return { ...resource, storePublishTools: storePublishToolsResources[locale] };
}
