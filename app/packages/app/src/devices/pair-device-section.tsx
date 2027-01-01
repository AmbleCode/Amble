// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as QRCode from "qrcode";
import { SvgXml } from "react-native-svg";
import { useMutation } from "@tanstack/react-query";
import Check from "lucide-react-native/icons/check";
import Copy from "lucide-react-native/icons/copy";
import Network from "lucide-react-native/icons/network";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useRelayNeedsPaidPlan } from "@/features/account-billing/onboarding-plan-gate";
import { RelayLinkPlanNotice } from "@/features/account-billing/onboarding-plan-gate/relay-link-notice";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/external-link";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useFetchQuery } from "@/data/query";
import { daemonPairingOfferQueryKey } from "@/data/daemon-pairing";
import { parseConnectionOfferFromUrl } from "@getpaseo/protocol/connection-offer";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { SELF_HOSTED_REMOTE_DOCS_URL } from "@/features/remote-desktop/remote-viewing-allowance";
import { useHostRuntimeClient, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore, type DaemonServerInfo } from "@/stores/session-store";
import { useOperatorFeatureDisabled } from "@/runtime/operator-features";
import type { Theme } from "@/styles/theme";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";

const RELAY_DOCS_URL = "https://www.amblecode.com/docs/security.html";
export const CONNECTIVITY_DOCS_URL = "https://www.amblecode.com/docs/connectivity.html";
export const TAILSCALE_DOCS_URL = `${CONNECTIVITY_DOCS_URL}#tailscale`;
const FLEX_ONE_STYLE = { flex: 1 } as const;
const OFFER_REFRESH_MS = 4 * 60 * 1000;

/** An older computer ignores the approval and returns a code without an invitation. */
function isCodelessOffer(url: string): boolean {
  try {
    const offer = parseConnectionOfferFromUrl(url);
    return offer !== null && !offer.enrollment;
  } catch {
    return false;
  }
}
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedShieldCheck = withUnistyles(ShieldCheck);
const ThemedNetwork = withUnistyles(Network);
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const accentBrightColorMapping = (theme: Theme) => ({ color: theme.colors.accentBright });

function canOfferSetPassword(
  serverInfo: DaemonServerInfo | null,
  serverFeatures: DaemonServerInfo["features"] | undefined,
  onOpenPassword: (() => void) | undefined,
): boolean {
  if (!onOpenPassword) return false;
  // COMPAT(daemonPasswordManagement): added in v0.19.x, remove gate after 2027-06-15.
  if (serverFeatures?.daemonPasswordManagement !== true) return false;
  if (serverInfo?.passwordManagedByEnv === true) return false;
  const permissions = serverInfo?.permissions;
  if (!permissions) return true;
  return permissions.includes("daemon.manage") && permissions.includes("access.manage");
}

export interface PairDeviceSectionProps {
  serverId: string;
  onClose: () => void;
  onOpenPassword?: () => void;
  /** The person chose the relay link, so turn Relay on. Never set for merely opening a screen. */
  turnOnRelay?: boolean;
}

export function PairDeviceSection(props: PairDeviceSectionProps) {
  const disabled = useOperatorFeatureDisabled(props.serverId, "devices.pair");
  if (disabled) return null;
  return <PairDeviceSectionEnabled {...props} />;
}

function PairDeviceSectionEnabled({
  serverId,
  onClose,
  onOpenPassword,
  turnOnRelay,
}: PairDeviceSectionProps) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const runtimeSnapshot = useHostRuntimeSnapshot(serverId);
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo ?? null);
  const isConnected = runtimeSnapshot?.connectionStatus === "online";
  const isDisconnected =
    runtimeSnapshot?.connectionStatus === "offline" ||
    runtimeSnapshot?.connectionStatus === "error";
  const { patchConfig } = useDaemonConfig(serverId);
  const [copied, setCopied] = useState(false);
  const serverFeatures = serverInfo?.features ?? client?.getLastServerInfoMessage()?.features;
  const supportsPairingRpc = serverFeatures?.daemonStatusRpc === true;
  const canConfigureRelay = supportsPairingRpc && serverFeatures?.relayConfig === true;
  const passwordConfigured = serverInfo?.passwordConfigured === true;
  const canSetPassword = canOfferSetPassword(serverInfo, serverFeatures, onOpenPassword);

  const pairingQuery = useFetchQuery({
    queryKey: daemonPairingOfferQueryKey(serverId),
    queryFn: async () => {
      if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
      // Without an approval the computer returns a code that no device can redeem.
      return client.getDaemonPairingOffer({
        approval: { label: "Paired device", permissions: [...FULL_ACCESS_PERMISSIONS] },
      });
    },
    enabled: supportsPairingRpc && Boolean(client && isConnected),
    dataShape: "value",
    // The code lasts five minutes; replace it before it runs out.
    staleTimeMs: OFFER_REFRESH_MS,
    refetchInterval: OFFER_REFRESH_MS,
    retry: 1,
  });

  const enableRelay = useMutation({
    mutationFn: async () => {
      if (client?.getLastServerInfoMessage()?.features?.relayConfig !== true) {
        throw new Error(t("pairing.device.updateRequired"));
      }
      let config;
      try {
        config = await patchConfig({ relay: { enabled: true } });
      } catch (error) {
        // The host reports launch overrides with a developer-facing message; say what to do.
        if (error instanceof Error && error.message.includes("daemon launch override")) {
          throw new Error(
            t("pairing.device.relayLockedByLaunch", {
              defaultValue:
                "This computer was started with relay forced on or off (AMBLE_RELAY_ENABLED or a relay flag). Remove it, restart the host, then try again. Local-network pairing still works.",
            }),
            { cause: error },
          );
        }
        throw error;
      }
      if (!config) throw new Error(t("workspace.terminal.hostDisconnected"));
      return pairingQuery.refetch();
    },
  });

  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  const relayOff = pairingQuery.data?.relayEnabled === false;
  const turnedOn = useRef(false);
  const { mutate: turnOn } = enableRelay;
  useEffect(() => {
    // Once per visit: a failure leaves the Enable button to try again.
    if (!turnOnRelay || !relayOff || !canConfigureRelay || needsPaidPlan || turnedOn.current)
      return;
    turnedOn.current = true;
    turnOn();
  }, [turnOnRelay, relayOff, canConfigureRelay, needsPaidPlan, turnOn]);

  const qrQuery = useFetchQuery({
    queryKey: ["daemon-pairing-offer-qr", pairingQuery.data?.url],
    queryFn: () =>
      QRCode.toString(pairingQuery.data?.url ?? "", {
        type: "svg",
        errorCorrectionLevel: "M",
        margin: 1,
      }),
    enabled: Boolean(pairingQuery.data?.url),
    dataShape: "value",
    staleTimeMs: 5 * 60 * 1000,
  });

  const handleCopyLink = useCallback(async () => {
    if (!pairingQuery.data?.url) return;
    await Clipboard.setStringAsync(pairingQuery.data.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [pairingQuery.data?.url]);
  const handleCopyPress = useCallback(() => {
    void handleCopyLink();
  }, [handleCopyLink]);
  const handleRetry = useCallback(() => {
    void pairingQuery.refetch();
  }, [pairingQuery]);
  const handleEnableRelay = useCallback(() => {
    enableRelay.mutate();
  }, [enableRelay]);

  const qrSvg = useMemo(() => qrQuery.data ?? null, [qrQuery.data]);

  return (
    <View testID="pair-device-content">
      <RelayLinkPlanNotice serverId={serverId} />
      <PairDeviceBody
        isPending={supportsPairingRpc && pairingQuery.isPending}
        isDisconnected={isDisconnected}
        error={pairingQuery.error}
        offer={pairingQuery.data}
        canConfigureRelay={canConfigureRelay}
        enablePending={enableRelay.isPending}
        enableError={enableRelay.error}
        qrSvg={qrSvg}
        qrError={qrQuery.isError}
        copied={copied}
        onRetry={handleRetry}
        onEnableRelay={handleEnableRelay}
        onClose={onClose}
        onCopy={handleCopyPress}
        passwordConfigured={passwordConfigured}
        canSetPassword={canSetPassword}
        onOpenPassword={onOpenPassword}
      />
    </View>
  );
}

interface PairDeviceBodyProps {
  isPending: boolean;
  isDisconnected: boolean;
  error: Error | null;
  offer: { relayEnabled: boolean; url: string } | undefined;
  canConfigureRelay: boolean;
  enablePending: boolean;
  enableError: Error | null;
  qrSvg: string | null;
  qrError: boolean;
  copied: boolean;
  onRetry: () => void;
  onEnableRelay: () => void;
  onClose: () => void;
  onCopy: () => void;
  passwordConfigured: boolean;
  canSetPassword: boolean;
  onOpenPassword?: () => void;
}

function PairDeviceBody(props: PairDeviceBodyProps) {
  const { t } = useTranslation();
  if (props.isDisconnected) {
    return (
      <OfferLoadError message={t("workspace.terminal.hostDisconnected")} onRetry={props.onRetry} />
    );
  }
  if (props.isPending) {
    return <Text style={styles.stateLine}>{t("pairing.device.loadingOffer")}</Text>;
  }
  if (props.error) {
    return <OfferLoadError message={props.error.message} onRetry={props.onRetry} />;
  }
  if (!props.offer?.relayEnabled) {
    return <RelayConsent {...props} />;
  }
  if (!props.offer.url) {
    return <Text style={styles.stateLine}>{t("pairing.device.unavailable")}</Text>;
  }
  if (isCodelessOffer(props.offer.url)) {
    return <OfferLoadError message={t("pairing.device.updateRequired")} onRetry={props.onRetry} />;
  }
  return <PairingOffer {...props} offer={props.offer} />;
}

function OfferLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Alert size="sm" variant="error" description={message}>
      <Button variant="outline" leftIcon={RotateCw} onPress={onRetry}>
        {t("pairing.device.retry")}
      </Button>
    </Alert>
  );
}

function RelayConsent(props: PairDeviceBodyProps) {
  const { t } = useTranslation();
  let enableButtonLabel = t("pairing.device.enableRelay");
  if (props.enablePending) {
    enableButtonLabel = t("pairing.device.enablingRelay");
  } else if (props.enableError) {
    enableButtonLabel = t("pairing.device.retry");
  }
  return (
    <View style={styles.consent}>
      <View style={styles.hero}>
        <RelayHeroBadge />
        <Text style={styles.consentTitle}>{t("pairing.device.enableTitle")}</Text>
        <Text style={styles.consentDescription}>{t("pairing.device.enableDescription")}</Text>
        <ExternalLink
          href={RELAY_DOCS_URL}
          label={t("pairing.device.relayDocs")}
          accessibilityLabel={t("pairing.device.relayDocsAccessibility")}
        />
      </View>
      {props.enableError ? (
        <Alert size="sm" variant="error" description={props.enableError.message} />
      ) : null}
      {!props.canConfigureRelay ? (
        <Alert size="sm" variant="warning" description={t("pairing.device.updateRequired")} />
      ) : null}
      <View style={styles.actions}>
        <Button variant="secondary" style={FLEX_ONE_STYLE} onPress={props.onClose}>
          {t("pairing.device.notNow")}
        </Button>
        {props.canConfigureRelay ? (
          <Button
            variant="default"
            style={FLEX_ONE_STYLE}
            loading={props.enablePending}
            onPress={props.onEnableRelay}
          >
            {enableButtonLabel}
          </Button>
        ) : null}
      </View>
      <View style={styles.directRow}>
        <ThemedNetwork size={14} style={styles.directIcon} />
        <View style={styles.directContent}>
          <Text style={styles.directHint}>{t("pairing.device.directConnectionHint")}</Text>
          <ExternalLink
            href={TAILSCALE_DOCS_URL}
            label={t("pairing.device.tailscaleDocs")}
            accessibilityLabel={t("pairing.device.tailscaleDocsAccessibility")}
          />
          <ExternalLink
            href={SELF_HOSTED_REMOTE_DOCS_URL}
            label={t("remoteViewingAllowance.selfConnect")}
            accessibilityLabel={t("remoteViewingAllowance.selfConnectAccessibility")}
          />
        </View>
      </View>
    </View>
  );
}

function RelayHeroBadge() {
  return (
    <View style={styles.heroBadge}>
      <ThemedShieldCheck size={20} uniProps={accentBrightColorMapping} />
    </View>
  );
}

function PairingOffer(props: PairDeviceBodyProps & { offer: { url: string } }) {
  const { t } = useTranslation();
  const inputRef = useRef<EditingTextInputHandle>(null);
  useEffect(() => inputRef.current?.replaceText(props.offer.url), [props.offer.url]);
  return (
    <View style={styles.offer}>
      <Text style={styles.offerHint}>{t("pairing.device.hint")}</Text>
      <Text style={styles.offerHint}>{t("deviceList.add.linkOnce")}</Text>
      <View style={styles.qrTile}>
        <PairingQr svg={props.qrSvg} isError={props.qrError} />
      </View>
      <View style={styles.linkRow}>
        <FormTextInput
          ref={inputRef}
          frameStyle={styles.linkFrame}
          inputStyle={styles.linkInput}
          initialValue={props.offer.url}
          readOnly
          monospace
          selectTextOnFocus
          accessibilityLabel={t("pairing.link.label")}
        />
        <Button variant="outline" leftIcon={props.copied ? Check : Copy} onPress={props.onCopy}>
          {props.copied ? t("pairing.device.copied") : t("pairing.device.copy")}
        </Button>
      </View>
      {props.passwordConfigured ? (
        <Alert
          size="sm"
          variant="info"
          description={t("pairing.device.passwordProtected")}
          testID="pairing-password-protected-alert"
        />
      ) : (
        <Alert
          size="sm"
          variant="warning"
          description={t("pairing.device.securityWarning")}
          testID="pairing-no-password-alert"
        >
          {props.canSetPassword && props.onOpenPassword ? (
            <Button
              variant="secondary"
              size="sm"
              onPress={props.onOpenPassword}
              testID="pairing-set-password-button"
            >
              {t("devices.password.setAction")}
            </Button>
          ) : null}
        </Alert>
      )}
    </View>
  );
}

function PairingQr({ svg, isError }: { svg: string | null; isError: boolean }) {
  const { t } = useTranslation();
  if (svg) {
    return (
      <SvgXml
        xml={svg}
        width="100%"
        height="100%"
        accessibilityRole="image"
        accessibilityLabel={t("pairing.device.qrAccessibility")}
      />
    );
  }
  if (isError) {
    return <Text style={styles.hint}>{t("pairing.device.qrUnavailable")}</Text>;
  }
  return <ThemedLoadingSpinner size="small" uniProps={foregroundMutedColorMapping} />;
}

const styles = StyleSheet.create((theme) => ({
  stateLine: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
    paddingVertical: theme.spacing[6],
  },
  consent: {
    gap: theme.spacing[4],
  },
  hero: {
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  heroBadge: {
    width: 48,
    height: 48,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing[1],
  },
  consentTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  consentDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[3],
  },
  directRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[4],
  },
  directIcon: {
    color: theme.colors.foregroundMuted,
    marginTop: 1, // optical: seats the glyph on the hint's first text line
  },
  directContent: {
    flex: 1,
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  directHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  offer: {
    gap: theme.spacing[3],
  },
  offerHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  qrTile: {
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    width: 224,
    maxWidth: "100%",
    aspectRatio: 1,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.palette.white,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  linkFrame: {
    flex: 1,
    minWidth: 0,
  },
  linkInput: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
