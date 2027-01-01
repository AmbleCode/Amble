import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  RELAY_DESKTOP_DOWNLOAD_URL,
  RELAY_RELEASES_URL,
  isMobileBrowser,
  parseRelayLinkParam,
  type RelayInvitationLink,
} from "./relay-link";

type DesktopAttempt = "idle" | "opening" | "not-installed";

const KIND_HEADING_KEY: Record<RelayInvitationLink["kind"], string> = {
  owner: "phoneAudit.invite.hostHeading",
  viewer: "phoneAudit.invite.appHeading",
  team: "phoneAudit.invite.teamHeading",
  member: "phoneAudit.invite.memberHeading",
};

const KIND_DESCRIPTION_KEY: Record<RelayInvitationLink["kind"], string> = {
  owner: "phoneAudit.invite.ownerBody",
  viewer: "phoneAudit.invite.viewerBody",
  team: "phoneAudit.invite.teamBody",
  member: "phoneAudit.invite.memberBody",
};

/**
 * The public landing route for a relay link. It never enrolls on its own: the
 * person chooses the browser or the desktop app, and the existing invitation
 * handlers do the work once a choice is made.
 *
 * The two destinations are the whole decision, so they are the only emphasized
 * controls. Getting the app is a disclosure, because it is a follow-up rather
 * than a third way to accept.
 */
export function RelayLinkLandingScreen({
  fragment,
  onContinueInBrowser,
  onOpenDesktop,
  onOpenDownload,
  onLeave,
  detectionDelayMs = 1500,
  now,
}: {
  fragment: string | string[] | undefined;
  onContinueInBrowser(webLink: string): void | Promise<void>;
  onOpenDesktop(deepLink: string): void;
  onOpenDownload(url: string): void;
  onLeave(): void;
  detectionDelayMs?: number;
  now?: number;
}) {
  const { t } = useTranslation();
  const parsed = useMemo(() => parseRelayLinkParam(fragment, now ?? Date.now()), [fragment, now]);
  const [attempt, setAttempt] = useState<DesktopAttempt>("idle");
  const [browserFailed, setBrowserFailed] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mobile = useMemo(
    () => isMobileBrowser(typeof navigator === "undefined" ? undefined : navigator.userAgent),
    [],
  );

  useEffect(() => {
    timer.current = null;
    setAttempt("idle");
    setBrowserFailed(false);
    setDownloadsOpen(false);
  }, [fragment]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const openDesktop = useCallback(() => {
    if (parsed.status !== "valid" && parsed.status !== "expired") return;
    setAttempt("opening");
    onOpenDesktop(parsed.invitation.deepLink);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      // A handled `amble://` link moves focus away from the page. A still-visible
      // page means no handler claimed it, so recommend the download while the
      // browser path stays available.
      const visible = typeof document === "undefined" || document.visibilityState === "visible";
      setAttempt(visible ? "not-installed" : "idle");
    }, detectionDelayMs);
  }, [parsed, onOpenDesktop, detectionDelayMs]);

  const continueInBrowser = useCallback(async () => {
    if (parsed.status !== "valid" && parsed.status !== "expired") return;
    setBrowserFailed(false);
    try {
      await onContinueInBrowser(parsed.invitation.webLink);
    } catch {
      // The host refused the code: expired, already used, or revoked. Say so
      // instead of leaving the click with no feedback.
      setBrowserFailed(true);
    }
  }, [parsed, onContinueInBrowser]);

  const download = useCallback(() => onOpenDownload(RELAY_DESKTOP_DOWNLOAD_URL), [onOpenDownload]);
  const allDownloads = useCallback(() => onOpenDownload(RELAY_RELEASES_URL), [onOpenDownload]);
  const toggleDownloads = useCallback(() => setDownloadsOpen((open) => !open), []);
  const downloadsExpanded = useMemo(() => ({ expanded: downloadsOpen }), [downloadsOpen]);

  if (parsed.status === "missing" || parsed.status === "invalid") {
    return (
      <ScrollView
        testID="relay-link-landing"
        style={styles.root}
        contentContainerStyle={styles.content}
      >
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            {t("phoneAudit.invite.linkHeading")}
          </Text>
          <Text style={styles.text} accessibilityRole="alert">
            {t("phoneAudit.invite.linkInvalid")}
          </Text>
          <Button onPress={onLeave} variant="outline">
            {t("phoneAudit.common.goToAmble")}
          </Button>
        </View>
      </ScrollView>
    );
  }

  const { invitation } = parsed;
  const expired = parsed.status === "expired";

  return (
    <ScrollView
      testID="relay-link-landing"
      style={styles.root}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          {t(KIND_HEADING_KEY[invitation.kind])}
        </Text>
        <Text style={styles.text}>{t(KIND_DESCRIPTION_KEY[invitation.kind])}</Text>

        {expired ? (
          <Text style={styles.text} accessibilityRole="alert">
            {t("phoneAudit.invite.teamExpired")}
          </Text>
        ) : null}

        {!expired && attempt === "opening" ? (
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {t("phoneAudit.invite.opening")}
          </Text>
        ) : null}

        {!expired && attempt === "not-installed" ? (
          <Text style={styles.text} accessibilityRole="alert">
            {mobile
              ? t("phoneAudit.invite.notInstalledMobile")
              : t("phoneAudit.invite.notInstalledDesktop")}
          </Text>
        ) : null}

        {!expired && browserFailed ? (
          <Text style={styles.text} accessibilityRole="alert">
            {t("phoneAudit.invite.connectFailed")}
          </Text>
        ) : null}

        {!expired ? (
          <>
            <Button testID="relay-link-open-app" onPress={openDesktop} variant="default" size="md">
              {t("phoneAudit.invite.openAmble")}
            </Button>
            <Button
              testID="relay-link-continue-browser"
              onPress={continueInBrowser}
              variant="outline"
              size="md"
            >
              {t("phoneAudit.invite.continueBrowser")}
            </Button>
            <Text style={styles.hint}>
              {mobile ? t("phoneAudit.invite.hintMobile") : t("phoneAudit.invite.hintDesktop")}
            </Text>
            {!mobile ? (
              <Button
                testID="relay-link-downloads"
                onPress={toggleDownloads}
                variant="ghost"
                accessibilityState={downloadsExpanded}
              >
                {downloadsOpen
                  ? t("phoneAudit.invite.hideDownloads")
                  : t("phoneAudit.invite.getAmble")}
              </Button>
            ) : null}
            {!mobile && downloadsOpen ? (
              <>
                <Button onPress={download} variant="outline">
                  {t("phoneAudit.common.downloadAmble")}
                </Button>
                <Button onPress={allDownloads} variant="ghost">
                  {t("phoneAudit.invite.allDownloads")}
                </Button>
              </>
            ) : null}
          </>
        ) : (
          <Button onPress={onLeave} variant="outline">
            {t("phoneAudit.common.goToAmble")}
          </Button>
        )}

        <Button onPress={onLeave} variant="ghost">
          {t("phoneAudit.common.leaveInvitation")}
        </Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface1 },
  content: { flexGrow: 1, padding: theme.spacing[4], justifyContent: "center" },
  card: { width: "100%", maxWidth: 560, alignSelf: "center", gap: theme.spacing[3] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
