import { useCallback, useMemo, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useOpenOnboarding } from "@/onboarding/use-open-onboarding";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import {
  productRatingDestination,
  shareProduct,
  type GuideContext,
  type ProductSharePorts,
  type ProductShareStatus,
} from "./model";
import { createProductSharePorts } from "./platform";
import { getFirstLoadWalkthroughOffer } from "./first-load-owner";
import { ProductShareMenu } from "./share-menu";

export function ProductHelpSection({
  ports: injectedPorts,
  platform = Platform.OS,
  referralCode = null,
}: {
  context: GuideContext;
  ports?: ProductSharePorts;
  platform?: string;
  /** The caller's billing-owned referral code, or null to share the plain link. */
  referralCode?: string | null;
}) {
  const { t } = useTranslation();
  const openSetup = useOpenOnboarding();
  const message = t("productHelp.shareMessage");
  const ports = useMemo(
    () => injectedPorts ?? createProductSharePorts(message, referralCode),
    [injectedPorts, message, referralCode],
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [status, setStatus] = useState<{
    key:
      | ProductShareStatus
      | "productHelp.copied"
      | "productHelp.copyFailed"
      | "productHelp.ratingOpened"
      | "productHelp.ratingFailed"
      | "productHelp.feedbackFailed";
    store?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const rating = productRatingDestination(platform);
  const ratingStore = rating?.storeName;
  const run = useCallback(
    async (action: "share" | "copy" | "rate" | "feedback") => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      setStatus(null);
      try {
        if (action === "share") setStatus({ key: await shareProduct(ports) });
        else if (action === "feedback") await ports.feedback();
        else if (action === "copy") {
          await ports.copy();
          setStatus({ key: "productHelp.copied" });
        } else {
          await ports.rate();
          setStatus({ key: "productHelp.ratingOpened", store: ratingStore });
        }
      } catch {
        const failures = {
          share: "productHelp.ratingFailed",
          rate: "productHelp.ratingFailed",
          copy: "productHelp.copyFailed",
          feedback: "productHelp.feedbackFailed",
        } as const;
        setStatus({ key: failures[action], store: ratingStore });
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [ports, ratingStore],
  );
  const helpAccessibility = useMemo(() => ({ expanded: helpOpen }), [helpOpen]);
  const toggleHelp = useCallback(() => setHelpOpen((value) => !value), []);
  const openGuide = useCallback(() => {
    getFirstLoadWalkthroughOffer().dismiss();
    openSetup?.();
  }, [openSetup]);
  const rate = useCallback(() => void run("rate"), [run]);
  const feedback = useCallback(() => void run("feedback"), [run]);
  const share = useCallback(() => void run("share"), [run]);
  const copy = useCallback(() => void run("copy"), [run]);
  return (
    <SettingsSection title={t("productHelp.title")}>
      <SettingsCard>
        <SettingsRow label={t("productHelp.faq")} hint={t("productHelp.faqHint")} stackOnCompact>
          <Button
            variant="outline"
            testID="product-help-toggle"
            accessibilityLabel={t("productHelp.faq")}
            accessibilityState={helpAccessibility}
            onPress={toggleHelp}
          >
            {t(helpOpen ? "productHelp.closeFaq" : "productHelp.openFaq")}
          </Button>
        </SettingsRow>
        {helpOpen ? (
          <View style={styles.content}>
            <Text style={settingsStyles.rowTitle}>{t("productHelp.accountQuestion")}</Text>
            <Text style={settingsStyles.rowHint}>{t("productHelp.accountAnswer")}</Text>
            <Text style={settingsStyles.rowTitle}>{t("productHelp.viewerQuestion")}</Text>
            <Text style={settingsStyles.rowHint}>{t("productHelp.viewerAnswer")}</Text>
            <Text style={settingsStyles.rowTitle}>{t("productHelp.previewQuestion")}</Text>
            <Text style={settingsStyles.rowHint}>{t("productHelp.previewAnswer")}</Text>
            <Text style={settingsStyles.rowTitle}>{t("productHelp.shareQuestion")}</Text>
            <Text style={settingsStyles.rowHint}>{t("productHelp.shareAnswer")}</Text>
          </View>
        ) : null}
        {openSetup ? (
          <SettingsRow
            label={t("productHelp.walkthrough")}
            hint={t("productHelp.walkthroughHint")}
            stackOnCompact
          >
            <Button
              variant="outline"
              testID="product-walkthrough-open"
              accessibilityLabel={t("productHelp.walkthrough")}
              onPress={openGuide}
            >
              {t("productHelp.openGuide")}
            </Button>
          </SettingsRow>
        ) : null}
        {rating ? (
          <SettingsRow
            label={t("productHelp.rate")}
            hint={t("productHelp.rateHint", { store: ratingStore })}
            stackOnCompact
          >
            <Button variant="outline" testID="product-rate" disabled={busy} onPress={rate}>
              {t("productHelp.rate")}
            </Button>
          </SettingsRow>
        ) : null}
        {rating ? (
          // Static Settings text only: stores forbid a custom message with the rating sheet.
          <SettingsRow
            label={t("productHelp.developerNoteTitle")}
            hint={t("productHelp.developerNote")}
            stackOnCompact
          >
            <Button variant="outline" testID="product-feedback" disabled={busy} onPress={feedback}>
              {t("productHelp.sendComments")}
            </Button>
          </SettingsRow>
        ) : null}
        <SettingsRow
          label={t("productHelp.share")}
          hint={t("productHelp.shareHint")}
          stackOnCompact
        >
          <ProductShareMenu busy={busy} onShare={share} onCopy={copy} />
        </SettingsRow>
        {status ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[settingsStyles.rowHint, styles.content]}
            testID="product-engagement-status"
          >
            {t(status.key, { store: status.store })}
          </Text>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
