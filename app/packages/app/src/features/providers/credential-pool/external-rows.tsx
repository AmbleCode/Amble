import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { PoolRunResult } from "./pool-controller";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

type Run = (input: {
  operation: "set-adopt";
  enabled: boolean;
  allowKeychainCopy?: boolean;
}) => Promise<PoolRunResult | null>;

type KeychainCopy = "needs-approval" | "allowed" | undefined;

/** The warning shown before a Mac host may copy its Keychain sign-in. True when allowed. */
function useKeychainWarning(): () => Promise<boolean> {
  const { t } = useTranslation();
  return useCallback(
    () =>
      confirmDialog({
        title: t("credentialPool.keychain.confirmTitle"),
        message: t("credentialPool.keychain.confirmMessage"),
        confirmLabel: t("credentialPool.keychain.confirm"),
        cancelLabel: t("credentialPool.keychain.decline"),
      }),
    [t],
  );
}

export function AdoptRow({
  enabled,
  keychainCopy,
  disabled,
  run,
}: {
  enabled: boolean;
  keychainCopy?: KeychainCopy;
  disabled: boolean;
  run: Run;
}) {
  const { t } = useTranslation();
  const warn = useKeychainWarning();
  const toggle = useCallback(
    async (next: boolean) => {
      if (!next) {
        await run({ operation: "set-adopt", enabled: false });
        return;
      }
      const ok = await confirmDialog({
        title: t("credentialPool.adopt.confirmTitle"),
        message: t("credentialPool.adopt.confirmMessage"),
        confirmLabel: t("credentialPool.adopt.confirm"),
      });
      if (!ok) return;
      // Declining the copy still turns on every other login.
      const allow = keychainCopy === "needs-approval" && (await warn());
      await run({
        operation: "set-adopt",
        enabled: true,
        ...(allow ? { allowKeychainCopy: true } : {}),
      });
    },
    [keychainCopy, run, t, warn],
  );
  return (
    <View style={settingsStyles.row} testID="credential-pool-adopt">
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("credentialPool.adopt.title")}</Text>
        <Text style={settingsStyles.rowHint}>{t("credentialPool.adopt.body")}</Text>
      </View>
      <Switch
        value={enabled}
        disabled={disabled}
        onValueChange={toggle}
        accessibilityLabel={t("credentialPool.adopt.title")}
        testID="credential-pool-adopt-switch"
      />
    </View>
  );
}

/**
 * Under the switch, on a Mac host with adoption on: asks for the approval that is still missing, or
 * says that a copy may be kept.
 */
export function KeychainRow({
  keychainCopy,
  disabled,
  run,
}: {
  keychainCopy: Exclude<KeychainCopy, undefined>;
  disabled: boolean;
  run: Run;
}) {
  const { t } = useTranslation();
  const warn = useKeychainWarning();
  const review = useCallback(async () => {
    if (await warn()) await run({ operation: "set-adopt", enabled: true, allowKeychainCopy: true });
  }, [run, warn]);
  const allowed = keychainCopy === "allowed";
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]} testID="credential-pool-keychain">
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("credentialPool.keychain.title")}</Text>
        <Text style={settingsStyles.rowHint}>
          {t(allowed ? "credentialPool.keychain.allowed" : "credentialPool.keychain.body")}
        </Text>
      </View>
      {allowed ? null : (
        <Button size="sm" variant="outline" disabled={disabled} onPress={review}>
          {t("credentialPool.keychain.allow")}
        </Button>
      )}
    </View>
  );
}
