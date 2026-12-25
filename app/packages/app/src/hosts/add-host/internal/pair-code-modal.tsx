import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import KeyRound from "lucide-react-native/icons/key-round";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { HostProfile } from "@/types/host-connection";
import { useHosts, useHostMutations } from "@/runtime/host-runtime";
import { getOwnerEnrollmentClient } from "@/features/remote-routes/remote-access";
import {
  discoverNearbyHosts,
  fetchOwnerInvitationForCode,
  normalizePairingCode,
  pairingFailure,
  stopNearbyDiscovery,
  subscribeNearbyHosts,
  type NearbyHost,
} from "@/features/pairing/pair-device";
import {
  AdaptiveModalSheet,
  AdaptiveTextInput,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";

const FLEX_ONE_STYLE = { flex: 1 } as const;
const PairIcon = withUnistyles(KeyRound, (theme) => ({ color: theme.colors.accentForeground }));
const RefreshIcon = withUnistyles(RefreshCw, (theme) => ({ color: theme.colors.foregroundMuted }));

const styles = StyleSheet.create((theme) => ({
  helper: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  field: { gap: theme.spacing[2] },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  input: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  nearbyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nearbyList: { gap: theme.spacing[2] },
  nearbyRow: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  nearbyName: { color: theme.colors.foreground, fontWeight: theme.fontWeight.medium },
  nearbyAddress: { color: theme.colors.foregroundMuted, marginTop: theme.spacing[1] },
  refresh: { padding: theme.spacing[2] },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
  actions: { flexDirection: "row", gap: theme.spacing[3], marginTop: theme.spacing[2] },
}));

export interface PairCodeModalProps {
  visible: boolean;
  initialCode?: string;
  onClose: () => void;
  onDismiss?: () => void;
  onCancel?: () => void;
  onSaved?: (result: {
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    isNewHost: boolean;
  }) => void;
}

interface NearbyHostRowProps {
  item: NearbyHost;
  onSelect: (baseUrl: string) => void;
}

function NearbyHostRow({ item, onSelect }: NearbyHostRowProps) {
  const select = useCallback(() => onSelect(item.baseUrl), [item.baseUrl, onSelect]);
  return (
    <PressHighlight
      style={styles.nearbyRow}
      onPress={select}
      accessibilityRole="button"
      accessibilityLabel={`Use ${item.name}`}
      testID={`pair-code-nearby-${item.baseUrl.replace(/[^a-z0-9]/gi, "-")}`}
    >
      <Text style={styles.nearbyName}>{item.name}</Text>
      <Text style={styles.nearbyAddress}>{item.baseUrl}</Text>
    </PressHighlight>
  );
}

export function PairCodeModal({
  visible,
  initialCode = "",
  onClose,
  onDismiss,
  onCancel,
  onSaved,
}: PairCodeModalProps) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const { enrollHost } = useHostMutations();
  const ownerClient = getOwnerEnrollmentClient();
  const [code, setCode] = useState(initialCode);
  const [host, setHost] = useState("");
  const [nearby, setNearby] = useState<NearbyHost[]>([]);
  const [status, setStatus] = useState("");
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [inputResetKey, bumpInputResetKey] = useState(0);
  const discoveryGeneration = useRef(0);

  const header = useMemo<SheetHeader>(() => ({ title: t("phoneAudit.pairCode.title") }), [t]);
  const pairIcon = useMemo(() => <PairIcon size={16} />, []);
  const selectHost = useCallback((baseUrl: string) => {
    setHost(baseUrl);
    bumpInputResetKey((key) => key + 1);
  }, []);

  const clear = useCallback(() => {
    discoveryGeneration.current += 1;
    void stopNearbyDiscovery();
    setCode("");
    setHost("");
    setNearby([]);
    setStatus("");
    setIsDiscovering(false);
    bumpInputResetKey((key) => key + 1);
  }, []);

  const close = useCallback(() => {
    if (isSaving) return;
    clear();
    onClose();
  }, [clear, isSaving, onClose]);

  const cancel = useCallback(() => {
    if (isSaving) return;
    clear();
    (onCancel ?? onClose)();
  }, [clear, isSaving, onCancel, onClose]);

  const discover = useCallback(
    async (force = false) => {
      const current = ++discoveryGeneration.current;
      setIsDiscovering(true);
      setStatus("");
      try {
        const result = await discoverNearbyHosts({ force });
        if (current === discoveryGeneration.current) setNearby(result);
      } catch {
        if (current === discoveryGeneration.current) {
          setNearby([]);
          setStatus(t("phoneAudit.pairCode.nearbyUnavailable"));
        }
      } finally {
        if (current === discoveryGeneration.current) setIsDiscovering(false);
      }
    },
    [t],
  );
  const refresh = useCallback(() => {
    void discover(true);
  }, [discover]);

  useEffect(() => {
    if (!visible) return;
    return subscribeNearbyHosts((found) => setNearby(found));
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    void discover();
    return () => {
      discoveryGeneration.current += 1;
      void stopNearbyDiscovery();
    };
  }, [discover, visible]);

  useEffect(() => {
    if (!visible || !initialCode) return;
    setCode(initialCode);
    bumpInputResetKey((key) => key + 1);
  }, [initialCode, visible]);

  const handleSave = useCallback(async () => {
    if (isSaving) return;
    let normalizedCode: string;
    try {
      normalizedCode = normalizePairingCode(code);
    } catch {
      setStatus(t("phoneAudit.pairCode.enterCode"));
      return;
    }
    const baseUrl = host.trim();
    if (!baseUrl) {
      setStatus(t("phoneAudit.pairCode.chooseNearby"));
      return;
    }
    if (!ownerClient) {
      setStatus(t("phoneAudit.pairCode.fullAccessUnavailable"));
      return;
    }
    setIsSaving(true);
    setStatus("");
    try {
      const invitation = await fetchOwnerInvitationForCode(baseUrl, normalizedCode);
      const profile = await enrollHost({
        invitation,
        enroll: () => ownerClient.enroll(invitation),
      });
      const selected = nearby.find((item) => item.baseUrl === baseUrl);
      onSaved?.({
        profile,
        serverId: invitation.offer.serverId,
        hostname: selected?.name ?? null,
        isNewHost: !hosts.some((item) => item.serverId === invitation.offer.serverId),
      });
      close();
    } catch (error) {
      setStatus(pairingFailure(error));
    } finally {
      setIsSaving(false);
    }
  }, [close, code, enrollHost, host, hosts, isSaving, nearby, onSaved, ownerClient, t]);

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={close}
      onDismiss={onDismiss}
      testID="pair-code-modal"
    >
      <Text style={styles.helper}>{t("phoneAudit.pairCode.helper")}</Text>

      <View style={styles.field}>
        <Text style={styles.label}>{t("phoneAudit.pairCode.code")}</Text>
        <AdaptiveTextInput
          testID="pair-code-input"
          nativeID="pair-code-input"
          accessibilityLabel={t("phoneAudit.pairCode.code")}
          initialValue={code}
          resetKey={inputResetKey}
          onChangeText={setCode}
          placeholder="123456"
          style={styles.input}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="number-pad"
          editable={!isSaving}
        />
      </View>

      <View style={styles.field}>
        <View style={styles.nearbyHeader}>
          <Text style={styles.label}>{t("phoneAudit.pairCode.nearby")}</Text>
          <PressHighlight
            style={styles.refresh}
            onPress={refresh}
            disabled={isDiscovering || isSaving}
            accessibilityRole="button"
            accessibilityLabel={t("phoneAudit.pairCode.refreshNearby")}
            testID="pair-code-discover"
          >
            <RefreshIcon size={17} />
          </PressHighlight>
        </View>
        {nearby.length ? (
          <View style={styles.nearbyList}>
            {nearby.map((item) => (
              <NearbyHostRow key={item.baseUrl} item={item} onSelect={selectHost} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{t("phoneAudit.pairCode.hostAddress")}</Text>
        <AdaptiveTextInput
          testID="pair-code-host-input"
          nativeID="pair-code-host-input"
          accessibilityLabel={t("phoneAudit.pairCode.hostAddress")}
          initialValue={host}
          resetKey={inputResetKey}
          onChangeText={setHost}
          placeholder="http://192.168.1.20:6777"
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          editable={!isSaving}
        />
      </View>

      {status ? <Text style={styles.error}>{status}</Text> : null}
      <View style={styles.actions}>
        <Button style={FLEX_ONE_STYLE} variant="secondary" onPress={cancel} disabled={isSaving}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          style={FLEX_ONE_STYLE}
          variant="default"
          onPress={handleSave}
          disabled={isSaving}
          leftIcon={pairIcon}
          testID="pair-code-submit"
        >
          {isSaving ? t("phoneAudit.pairCode.pairing") : t("phoneAudit.pairCode.pair")}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}
