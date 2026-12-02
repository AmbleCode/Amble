import { useCallback, useEffect, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/external-link";
import { remoteViewingNoticeCopy } from "./copy";
import { registerRemoteViewingSources } from "./facts";
import { liveRemoteViewingSources, openAccountPlans } from "./live-sources";
import { openPlans, registerPlansOpener } from "./open-plans";
import { useRemoteViewingNotice } from "./notice-store";

/**
 * Mounted once in the app shell. Dismiss only closes the notice: it stops nothing, keeps
 * drafts and selected work, and the next denial shows it again. Upgrade opens the
 * existing Settings > Account plan cards; it neither purchases nor retries anything.
 */
export function RemoteViewingNoticeHost() {
  const { t } = useTranslation();
  useEffect(() => {
    const unregisterSources = registerRemoteViewingSources(liveRemoteViewingSources);
    const unregisterOpener = registerPlansOpener(openAccountPlans);
    return () => {
      unregisterSources();
      unregisterOpener();
    };
  }, []);
  const denial = useRemoteViewingNotice((state) => state.denial);
  const dismiss = useRemoteViewingNotice((state) => state.dismiss);
  const copy = denial ? remoteViewingNoticeCopy(denial) : null;
  const header = useMemo<SheetHeader>(() => ({ title: copy?.title ?? "" }), [copy?.title]);
  const upgrade = useCallback(() => {
    dismiss();
    openPlans();
  }, [dismiss]);
  return (
    <AdaptiveModalSheet
      visible={denial !== null}
      onClose={dismiss}
      header={header}
      testID="remote-viewing-notice"
    >
      <View style={styles.body}>
        <Text style={styles.text} testID="remote-viewing-notice-body">
          {copy?.body}
        </Text>
        {copy?.selfConnectHref ? (
          <ExternalLink
            href={copy.selfConnectHref}
            label={t("remoteViewingAllowance.selfConnect")}
            accessibilityLabel={t("remoteViewingAllowance.selfConnectAccessibility")}
            testID="remote-viewing-notice-self-connect"
          />
        ) : null}
        {denial ? (
          <Text style={styles.code} selectable testID="remote-viewing-notice-code">
            {t("remoteViewingAllowance.code", { code: denial.code })}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {copy?.canUpgradeHere ? (
            <Button variant="default" onPress={upgrade} testID="remote-viewing-notice-upgrade">
              {t("remoteViewingAllowance.upgrade")}
            </Button>
          ) : null}
          <Button
            variant={copy?.canUpgradeHere ? "secondary" : "default"}
            onPress={dismiss}
            testID="remote-viewing-notice-dismiss"
          >
            {t("remoteViewingAllowance.dismiss")}
          </Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base, lineHeight: 22 },
  code: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { gap: theme.spacing[2], marginTop: theme.spacing[2] },
}));
