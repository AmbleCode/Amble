// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { LYRE_WEBSITE_URL } from "@/features/navigation/branding";
import { useAddHost } from "@/hosts/add-host";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, ScrollView, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import QrCode from "lucide-react-native/icons/qr-code";
import Link2 from "lucide-react-native/icons/link-2";
import ClipboardPaste from "lucide-react-native/icons/clipboard-paste";
import ExternalLink from "lucide-react-native/icons/external-link";
import Settings from "lucide-react-native/icons/settings";
import Terminal from "lucide-react-native/icons/terminal";
import Wifi from "lucide-react-native/icons/wifi";
import Monitor from "lucide-react-native/icons/monitor";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getHostRuntimeStore, isHostRuntimeConnected, useHosts } from "@/runtime/host-runtime";
import { Button } from "@/components/ui/button";
import { resolveAppVersion } from "@/utils/app-version";
import { formatVersionWithPrefix } from "@/desktop/updates/desktop-updates";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { AmbleLogo } from "@/features/navigation/branding/logo";
import { openExternalUrl } from "@/utils/open-external-url";
import { isNative } from "@/constants/platform";
import { useIsCompactFormFactor } from "@/constants/layout";
import { InstallGuide } from "@/components/welcome-install/install-guide";
import { canScanQr, canSearchLocalNetwork } from "@/hosts/add-host";
import { isElectronRuntime } from "@/desktop/host";

interface WelcomeAction {
  key:
    | "scan-qr"
    | "direct-connection"
    | "remote-ssh"
    | "paste-pairing-link"
    | "local-network"
    | "account-computers";
  label: string;
  testID: string;
  primary: boolean;
  icon: typeof QrCode;
  onPress: () => void;
}

const COLUMN_WIDTH = 420;
// On a short phone the logo gives up its room to the install steps.
const SHORT_WINDOW_HEIGHT = 700;

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  scrollView: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    padding: theme.spacing[6],
    paddingBottom: 0,
    alignItems: "center",
  },
  content: {
    width: "100%",
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  copyBlock: {
    alignItems: "center",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[8],
  },
  installGuide: {
    width: "100%",
    maxWidth: COLUMN_WIDTH,
  },
  divider: {
    width: "100%",
    maxWidth: COLUMN_WIDTH,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    marginVertical: theme.spacing[6],
  },
  dividerLine: {
    flex: 1,
    height: theme.borderWidth[1],
    backgroundColor: theme.colors.border,
  },
  dividerText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  // Buttons share a row while their labels fit and stack when they do not.
  actions: {
    width: "100%",
    maxWidth: COLUMN_WIDTH,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  actionButton: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing[4],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  actionButtonPrimary: {
    flexBasis: "100%",
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  actionText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  actionTextPrimary: {
    color: theme.colors.accentForeground,
  },
  setupLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  setupLinkText: {
    color: theme.colors.accent,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  versionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    marginTop: theme.spacing[6],
  },
  settingsButton: {
    alignSelf: "center",
    marginTop: theme.spacing[6],
  },
}));

function useAnyHostOnline(serverIds: string[]): string | null {
  const runtime = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => runtime.subscribeAll(onStoreChange),
    () => {
      let firstOnlineServerId: string | null = null;
      let firstOnlineAt: string | null = null;
      for (const serverId of serverIds) {
        const snapshot = runtime.getSnapshot(serverId);
        const lastOnlineAt = snapshot?.lastOnlineAt ?? null;
        if (!isHostRuntimeConnected(snapshot) || !lastOnlineAt) {
          continue;
        }
        if (!firstOnlineAt || lastOnlineAt < firstOnlineAt) {
          firstOnlineAt = lastOnlineAt;
          firstOnlineServerId = serverId;
        }
      }
      return firstOnlineServerId;
    },
    () => {
      let firstOnlineServerId: string | null = null;
      let firstOnlineAt: string | null = null;
      for (const serverId of serverIds) {
        const snapshot = runtime.getSnapshot(serverId);
        const lastOnlineAt = snapshot?.lastOnlineAt ?? null;
        if (!isHostRuntimeConnected(snapshot) || !lastOnlineAt) {
          continue;
        }
        if (!firstOnlineAt || lastOnlineAt < firstOnlineAt) {
          firstOnlineAt = lastOnlineAt;
          firstOnlineServerId = serverId;
        }
      }
      return firstOnlineServerId;
    },
  );
}

export function WelcomeScreen() {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const isCompact = useIsCompactFormFactor();
  const { height } = useWindowDimensions();
  const logoSize = isCompact && height < SHORT_WINDOW_HEIGHT ? 48 : 72;
  const router = useRouter();
  const appVersion = resolveAppVersion();
  const appVersionText = formatVersionWithPrefix(appVersion);
  const hosts = useHosts();
  const anyOnlineServerId = useAnyHostOnline(hosts.map((h) => h.serverId));

  useEffect(() => {
    if (!anyOnlineServerId) return;
    router.replace(buildNewWorkspaceRoute({ serverId: anyOnlineServerId }));
  }, [anyOnlineServerId, router]);

  const finishOnboarding = useCallback(
    (serverId?: string) => {
      router.replace(buildNewWorkspaceRoute(serverId ? { serverId } : undefined));
    },
    [router],
  );

  const handleOpenAmbleSite = useCallback(() => {
    void openExternalUrl(LYRE_WEBSITE_URL);
  }, []);

  const handleOpenSettings = useCallback(() => {
    router.push("/settings");
  }, [router]);

  const handleOpenDirect = useAddHost({ method: "direct", onAdded: finishOnboarding });
  const handleOpenRemoteSsh = useAddHost({ method: "ssh", onAdded: finishOnboarding });
  const handleOpenPasteLink = useAddHost({ method: "link", onAdded: finishOnboarding });
  const handleScanQr = useAddHost({ method: "scan", onAdded: finishOnboarding });
  const handleOpenNearby = useAddHost({ method: "nearby", onAdded: finishOnboarding });
  const handleOpenAccountComputers = useAddHost({
    method: "computers",
    onAdded: finishOnboarding,
  });

  // Offer each method only where this runtime can use it: a camera for QR scanning (native and
  // camera-capable browsers, not F-Droid) and network access for local search.
  const actions: WelcomeAction[] = [
    ...(canScanQr()
      ? [
          {
            key: "scan-qr" as const,
            label: t("pairing.connectionMethods.scanQr.title"),
            testID: "welcome-scan-qr",
            primary: true,
            icon: QrCode,
            onPress: handleScanQr,
          },
        ]
      : []),
    {
      key: "direct-connection",
      label: t("pairing.connectionMethods.direct.title"),
      testID: "welcome-direct-connection",
      primary: !canScanQr(),
      icon: Link2,
      onPress: handleOpenDirect,
    },
    {
      key: "paste-pairing-link",
      label: t("pairing.connectionMethods.pasteLink.title"),
      testID: "welcome-paste-pairing-link",
      primary: false,
      icon: ClipboardPaste,
      onPress: handleOpenPasteLink,
    },
  ];

  // Local network search and account computers live in the add-host flow; offer them at startup.
  // The hosted browser cannot scan the LAN, so its "nearby" step lists account computers only.
  const canScanLan = canSearchLocalNetwork();
  const discoveryActions: WelcomeAction[] = [
    {
      key: "local-network",
      label: canScanLan ? "Local network" : "Your computers",
      testID: canScanLan ? "welcome-local-network" : "welcome-account-computers",
      primary: true,
      icon: canScanLan ? Wifi : Monitor,
      onPress: handleOpenNearby,
    },
    ...(canScanLan
      ? [
          {
            key: "account-computers" as const,
            label: "Your computers",
            testID: "welcome-account-computers",
            primary: false,
            icon: Monitor,
            onPress: handleOpenAccountComputers,
          },
        ]
      : []),
  ];
  for (const action of actions) action.primary = false;
  actions.unshift(...discoveryActions);

  if (isElectronRuntime()) {
    actions.splice(discoveryActions.length + 1, 0, {
      key: "remote-ssh",
      label: t("pairing.connectionMethods.remoteSsh.title"),
      testID: "welcome-remote-ssh",
      primary: false,
      icon: Terminal,
      onPress: handleOpenRemoteSsh,
    });
  }

  const scrollContentContainerStyle = useMemo(
    () => [
      styles.container,
      {
        paddingTop: theme.spacing[6] + insets.top,
        paddingBottom: theme.spacing[6] + insets.bottom,
      },
    ],
    [theme.spacing, insets.top, insets.bottom],
  );

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={scrollContentContainerStyle}
        showsVerticalScrollIndicator={false}
        testID="welcome-screen"
      >
        <View style={styles.content}>
          <AmbleLogo size={logoSize} />
          <View style={styles.copyBlock}>
            <Text style={styles.title}>{t("onboarding.title")}</Text>
            <Text style={styles.subtitle}>{t("onboarding.subtitle")}</Text>
            {isNative ? (
              <Pressable style={styles.setupLink} onPress={handleOpenAmbleSite}>
                <Text style={styles.setupLinkText}>amblecode.com</Text>
                <ExternalLink size={14} color={theme.colors.accent} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.installGuide}>
            <InstallGuide />
          </View>
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>{t("welcomeInstall.alreadyRunning")}</Text>
            <View style={styles.dividerLine} />
          </View>

          <View style={styles.actions}>
            {actions.map((action) => (
              <WelcomeActionButton key={action.key} action={action} />
            ))}
          </View>

          <Button
            variant="ghost"
            leftIcon={Settings}
            onPress={handleOpenSettings}
            style={styles.settingsButton}
            testID="welcome-open-settings"
          >
            {t("onboarding.actions.settings")}
          </Button>
        </View>
        <Text style={styles.versionLabel}>{appVersionText}</Text>
      </ScrollView>
    </View>
  );
}

interface WelcomeActionButtonProps {
  action: WelcomeAction;
}

function WelcomeActionButton({ action }: WelcomeActionButtonProps) {
  const { theme } = useUnistyles();
  const Icon = action.icon;
  const buttonStyle = useMemo(
    () => [styles.actionButton, action.primary ? styles.actionButtonPrimary : null],
    [action.primary],
  );
  const textStyle = useMemo(
    () => [styles.actionText, action.primary ? styles.actionTextPrimary : null],
    [action.primary],
  );
  return (
    <Pressable style={buttonStyle} onPress={action.onPress} testID={action.testID}>
      <Icon
        size={18}
        color={action.primary ? theme.colors.accentForeground : theme.colors.foreground}
      />
      <Text style={textStyle}>{action.label}</Text>
    </Pressable>
  );
}
