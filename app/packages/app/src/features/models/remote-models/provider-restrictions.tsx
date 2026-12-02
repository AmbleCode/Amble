import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/utils/open-external-url";
import { sharingTermsUrl } from "@/utils/provider-terms";

/** Advisory warning for sharing/lending models. Does not block or change permissions. */
export function ProviderRestrictionsWarning({ testID }: { testID: string }) {
  const { t } = useTranslation();
  return (
    <Alert
      variant="warning"
      size="sm"
      title={t("providerRestrictions.title")}
      description={t("providerRestrictions.body")}
      testID={testID}
    />
  );
}

/** Small "Restricted" tag plus provider terms link for a sharing-restricted provider. */
export function ProviderRestrictedTag({
  provider,
  providerLabel,
}: {
  provider: string;
  providerLabel: string;
}) {
  const { t } = useTranslation();
  const url = sharingTermsUrl(provider);
  const open = useCallback(() => {
    if (url) void openExternalUrl(url);
  }, [url]);
  if (!url) return null;
  return (
    <View style={styles.wrap} testID={`${provider}-restricted-tag`}>
      <Text
        style={styles.tag}
        accessibilityLabel={t("providerRestrictions.restrictedHint", { provider: providerLabel })}
      >
        {t("providerRestrictions.restricted")}
      </Text>
      <Button
        size="sm"
        variant="ghost"
        accessibilityRole="link"
        accessibilityLabel={t("providerRestrictions.termsLabel", { provider: providerLabel })}
        testID={`${provider}-sharing-terms-link`}
        onPress={open}
      >
        {t("providerRestrictions.termsLink")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrap: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], flexWrap: "wrap" },
  tag: {
    color: theme.colors.palette.amber[500],
    borderColor: theme.colors.palette.amber[500],
    borderWidth: 1,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing[1],
    fontSize: theme.fontSize.sm,
  },
}));
