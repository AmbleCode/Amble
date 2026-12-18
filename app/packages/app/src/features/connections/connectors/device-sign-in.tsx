import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorAccountSummary } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import { openExternalUrl } from "@/utils/open-external-url";
import { connectorLinkHost, connectorText } from "./model";

type Prompt = NonNullable<NonNullable<ConnectorAccountSummary["deviceSignIn"]>["prompt"]>;

const COPIED_MS = 2000;

/** The code to enter at the vendor. Works from any device, not only the selected computer. */
export function ConnectorDeviceCode({ prompt }: { prompt: Prompt }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = useCallback(() => {
    void copyToClipboard(prompt.userCode).then(() => {
      setCopied(true);
      return undefined;
    });
  }, [prompt.userCode]);
  const open = useCallback(
    () => void openExternalUrl(prompt.verificationUri),
    [prompt.verificationUri],
  );
  const host = connectorLinkHost(prompt.verificationUri);
  return (
    <View style={styles.card} testID="connector-device-code">
      <Text style={styles.muted}>{connectorText(t, "deviceEnterCode", { host })}</Text>
      <Text selectable style={styles.code} testID="connector-device-user-code">
        {prompt.userCode}
      </Text>
      <View style={styles.actions}>
        <Button size="sm" variant="outline" onPress={copy} testID="connector-device-copy">
          {connectorText(t, copied ? "copied" : "copy")}
        </Button>
        <Button size="sm" onPress={open} testID="connector-device-open">
          {connectorText(t, "openConsole", { host })}
        </Button>
      </View>
    </View>
  );
}

/** A GitHub App sees only the repositories it was installed on, so the way to add them is shown. */
export function ConnectorRepositoryAccess({ url }: { url: string }) {
  const { t } = useTranslation();
  const open = useCallback(() => void openExternalUrl(url), [url]);
  return (
    <View style={styles.access} testID="connector-device-repositories">
      <Text style={styles.muted}>{connectorText(t, "deviceRepositoriesHint")}</Text>
      <Button size="sm" variant="outline" onPress={open}>
        {connectorText(t, "deviceRepositories")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[3],
    alignItems: "center",
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  code: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: 28,
    letterSpacing: 3,
  },
  actions: { flexDirection: "row", gap: theme.spacing[2] },
  access: { gap: theme.spacing[2], alignItems: "flex-start" },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
}));
