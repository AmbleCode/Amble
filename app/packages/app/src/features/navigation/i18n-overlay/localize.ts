import { brandResources } from "@/features/navigation/product-name";
import type { SupportedLocale } from "@/i18n/locales";
import { botSettingsSentenceResources } from "@/i18n/resources/bot-settings-sentences";
import { chatAppsResources } from "@/i18n/resources/chat-apps";
import { connectionListsResources } from "@/i18n/resources/connection-lists";
import { withContextTools } from "@/i18n/resources/context-tools";
import { withPhoneAudit } from "@/i18n/resources/phone-audit";
import { withPlanCard } from "@/i18n/resources/plan-card";
import { reportExportSentenceResources } from "@/i18n/resources/report-export-sentences";
import { reportReadSentenceResources } from "@/i18n/resources/report-read-sentences";
import { reportDeleteSentenceResources } from "@/i18n/resources/report-delete-sentences";
import { screenshotSentenceResources } from "@/i18n/resources/screenshot-sentences";
import { gallerySentenceResources } from "@/i18n/resources/gallery-sentences";
import { keepPictureSentenceResources } from "@/i18n/resources/keep-picture-sentences";
import { sharedContentResources } from "@/i18n/resources/shared-content";
import { sharedInventoryEnglish } from "@/i18n/resources/shared-inventory";
import { withReaderChrome } from "@/i18n/resources/reader-chrome";
import { withServiceConnections } from "@/i18n/resources/service-connections";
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
  return withPlanCard(
    withStorePublishTools(
      withStorePublish(
        withServiceConnections(
          withContextTools(
            withPhoneAudit(
              withWorkspaceChrome(
                withReaderChrome(
                  {
                    ...brandResources(resource),
                    ...botSettingsSentenceResources[locale],
                    ...reportExportSentenceResources[locale],
                    ...reportReadSentenceResources[locale],
                    ...reportDeleteSentenceResources[locale],
                    ...screenshotSentenceResources[locale],
                    ...gallerySentenceResources[locale],
                    ...keepPictureSentenceResources[locale],
                    sharedContent: sharedContentResources[locale],
                    ...(locale === "en" ? { sharedInventory: sharedInventoryEnglish } : {}),
                    chatApps: chatAppsResources[locale],
                    connectionLists: connectionListsResources[locale],
                  },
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
      ),
      locale,
    ),
    locale,
  );
}
