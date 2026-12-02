import { useTranslation } from "react-i18next";
import { Text, type StyleProp, type TextStyle } from "react-native";
import type { AccountStatus } from "@/desktop/host";

/** Set by the desktop app while the account waits for an earlier sign-out to reach the computer. */
export function awaitsSignOut(status: AccountStatus | null): boolean {
  return (status as { awaitingSignOut?: unknown } | null)?.awaitingSignOut === true;
}

export function SignOutWaitingNotice({ style }: { style: StyleProp<TextStyle> }) {
  const { t } = useTranslation();
  return (
    <Text style={style} accessibilityLiveRegion="polite">
      {t("phoneAudit.connect.accountWaitingForSignOut")}
    </Text>
  );
}
