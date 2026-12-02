import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { ExternalLink } from "@/components/ui/external-link";
import { SELF_HOSTED_REMOTE_DOCS_URL } from "@/features/remote-desktop/remote-viewing-allowance";

/**
 * Unobtrusive pointer to the docs for reaching this computer without Amble's relay. Shown where
 * a person is offered a relay link, so a Free or signed-out user can find the self-made route.
 */
export function SelfHostedRemoteLink({
  lead,
  testID = "pair-device-self-hosted-link",
}: {
  lead: string;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.row} testID={testID}>
      <Text style={styles.lead}>{lead}</Text>
      <ExternalLink
        href={SELF_HOSTED_REMOTE_DOCS_URL}
        label={t("remoteViewingAllowance.selfConnect")}
        accessibilityLabel={t("remoteViewingAllowance.selfConnectAccessibility")}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  lead: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
