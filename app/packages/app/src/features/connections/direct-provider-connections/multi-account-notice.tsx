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

/** Provider-neutral caution beside the controls that attach several accounts. */
export function MultiAccountNotice({ provider }: { provider: string }) {
  const { t } = useTranslation();
  const url = providerTermsUrl(provider);
  const name = isNativeAccountProvider(provider) ? NATIVE_ACCOUNT_LABELS[provider] : provider;
  const open = useCallback(() => {
    if (url) void openExternalUrl(url);
  }, [url]);
  return (
    <View style={styles.wrap} testID={`${provider}-multi-account-notice`}>
      <Text style={[settingsStyles.rowHint, styles.notice]}>
        {t(
          provider === "opencode" ? "multiAccountNotice.noticeStrict" : "multiAccountNotice.notice",
        )}
      </Text>
      {url ? (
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
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrap: { gap: theme.spacing[1], alignItems: "flex-start" },
  notice: { marginTop: 0, flexShrink: 1 },
}));
