import { brandResources } from "@/features/navigation/product-name";
import type { SupportedLocale } from "@/i18n/locales";
import { withContextTools } from "@/i18n/resources/context-tools";
import { withPhoneAudit } from "@/i18n/resources/phone-audit";
import { withReaderChrome } from "@/i18n/resources/reader-chrome";
import { withServiceConnections } from "@/i18n/resources/service-connections";
import { withBotSettingsUiCopy } from "@/i18n/resources/bot-settings-ui-copy";
import { withStorePublish } from "@/i18n/resources/store-publish";
import { withStorePublishTools } from "@/i18n/resources/store-publish-tools";
import { withWorkspaceChrome } from "@/i18n/resources/workspace-chrome";

/**
 * Turns a merged Amble catalog into what the i18next backend serves: the product name applied
 * to every string, then the namespaces that carry their own per-locale bundles.
 */
export function localizeResources<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return withBotSettingsUiCopy(
    withStorePublishTools(
      withStorePublish(
        withServiceConnections(
          withContextTools(
            withPhoneAudit(
              withWorkspaceChrome(withReaderChrome(brandResources(resource), locale), locale),
              locale,
            ),
            locale,
          ),
          locale,
        ),
        locale,
      ),
      locale,
    ),
    locale,
  );
}
