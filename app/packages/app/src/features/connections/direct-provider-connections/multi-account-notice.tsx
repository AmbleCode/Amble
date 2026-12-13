import { useCallback } from "react";
import { View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import {
  NATIVE_ACCOUNT_LABELS,
  isNativeAccountProvider,
} from "@getpaseo/protocol/native-cli-accounts";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/utils/open-external-url";
import { settingsStyles } from "@/styles/settings";
import { providerTermsUrl } from "@/utils/provider-terms";

/** The provider-neutral caution, written once for a screen that lists several providers. */
export function MultiAccountCaution() {
  const { t } = useTranslation();
  return (
    <Text style={[settingsStyles.rowHint, styles.notice]} testID="multi-account-caution">
      {t("multiAccountNotice.notice")}
    </Text>
  );
}

/** A provider's terms, right-aligned under its accounts. Nothing for a provider without terms. */
export function ProviderTermsLink({ provider }: { provider: string }) {
  const { t } = useTranslation();
  const url = providerTermsUrl(provider);
  const name = isNativeAccountProvider(provider) ? NATIVE_ACCOUNT_LABELS[provider] : provider;
  const open = useCallback(() => {
    if (url) void openExternalUrl(url);
  }, [url]);
  if (!url) return null;
  return (
    <View style={styles.link} testID={`${provider}-provider-terms`}>
      <Button
        size="sm"
        variant="ghost"
        accessibilityRole="link"
        accessibilityLabel={t("multiAccountNotice.termsLabel", { provider: name })}
        testID={`${provider}-provider-terms-link`}
        onPress={open}
      >
        {t("multiAccountNotice.termsLink")}
      </Button>
    </View>
  );
}

/** Provider-neutral caution beside the controls that attach several accounts. */
export function MultiAccountNotice({ provider }: { provider: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap} testID={`${provider}-multi-account-notice`}>
      <Text style={[settingsStyles.rowHint, styles.notice]}>
        {t(
          provider === "opencode" ? "multiAccountNotice.noticeStrict" : "multiAccountNotice.notice",
        )}
      </Text>
      <ProviderTermsLink provider={provider} />
    </View>
  );
}

/**
 * What sits under one provider on a list that states the caution once at its top: the terms link,
 * right-aligned. A provider whose own terms forbid it keeps its stricter statement, which is not
 * the shared one.
 */
export function ProviderGroupFooter({ provider }: { provider: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.footer} testID={`${provider}-multi-account-notice`}>
      {provider === "opencode" ? (
        <Text style={[settingsStyles.rowHint, styles.notice]}>
          {t("multiAccountNotice.noticeStrict")}
        </Text>
      ) : null}
      <ProviderTermsLink provider={provider} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrap: { gap: theme.spacing[1], alignItems: "flex-start" },
  footer: { gap: theme.spacing[1], alignItems: "stretch" },
  link: { alignSelf: "flex-end", maxWidth: "100%" },
  notice: { marginTop: 0, flexShrink: 1 },
}));
