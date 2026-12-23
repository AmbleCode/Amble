import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_DAEMON_PORT } from "@getpaseo/protocol/daemon-endpoints";
import { OwnerLanOfferSchema } from "@getpaseo/protocol/owner-lan";
import { Platform, Text, View } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import type { Theme } from "@/styles/theme";
import type { HostProfile } from "@/types/host-connection";
import { AdaptiveModalSheet, AdaptiveTextInput } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { isNative } from "@/constants/platform";
import { isElectronRuntime } from "@/desktop/host";
import {
  discoverNearbyHosts,
  stopNearbyDiscovery,
  subscribeNearbyHosts,
  DirectPairingDialog,
  BrowserAccountComputers,
  type NearbyHost,
  NearbyHostRow,
} from "@/features/pairing/pair-device";

const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedRefreshCw = withUnistyles(RefreshCw);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface NearbySearchModalProps {
  visible: boolean;
  /** Manual address only, inline on a page that already owns nearby discovery. */
  inline?: boolean;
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

function shouldEmbedPairing(
  inline: boolean,
  native: boolean,
  platform: typeof Platform.OS,
): boolean {
  return !inline && native && platform === "ios";
}

function discoveryStatusMessage(
  unavailable: boolean,
  searching: boolean,
  hostCount: number,
): string {
  if (unavailable)
    return "Nearby search is unavailable. Enter the address manually. (NET_DISCOVERY_BLOCKED)";
  if (searching && !hostCount) return "Searching your local network…";
  if (hostCount) return "Select a computer to pair with its six-digit code.";
  return "No nearby computers found. Make sure Amble is running with local network access enabled on the same network.";
}

/** Discovery and manual routing stay here; code entry belongs to its own dismissible dialog. */
export function NearbySearchModal({
  visible,
  inline = false,
  onClose,
  onDismiss,
  onCancel,
  onSaved,
}: NearbySearchModalProps) {
  const [hosts, setHosts] = useState<NearbyHost[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  // Kept separate from `error` (manual-address validation) so a discovery failure shows one
  // message, never "unavailable" next to "none found".
  const [discoveryUnavailable, setDiscoveryUnavailable] = useState(false);
  const [manual, setManual] = useState(false);
  const [address, setAddress] = useState("");
  const [port, setPort] = useState(String(DEFAULT_DAEMON_PORT));
  const [formRevision, setFormRevision] = useState(0);
  const [selected, setSelected] = useState<NearbyHost | null>(null);
  // Wide iOS layouts present AdaptiveModalSheet as a native Modal. Presenting
  // another Modal above it leaves the pairing step invisible on iPad.
  const embedPairing = shouldEmbedPairing(inline, isNative, Platform.OS);
  const generation = useRef(0);
  const invalidateDiscovery = useCallback(() => {
    generation.current++;
  }, []);
  const browserOnly = !isNative && !isElectronRuntime();
  // The hosted browser lists account computers only. The sheet's Close and the picker's own
  // Continue leave it, so it has no Cancel and no manual-address feedback of its own.
  const accountPickerOnly = browserOnly && !inline;
  const header = useMemo(
    () => ({ title: browserOnly ? "Connect" : "Nearby Search" }),
    [browserOnly],
  );
  const discover = useCallback(async (force = false) => {
    const operation = ++generation.current;
    setSearching(true);
    setError("");
    setDiscoveryUnavailable(false);
    try {
      const found = await discoverNearbyHosts({ force });
      if (operation === generation.current) setHosts(found);
    } catch {
      if (operation === generation.current) setDiscoveryUnavailable(true);
    } finally {
      if (operation === generation.current) setSearching(false);
    }
  }, []);
  const refresh = useCallback(() => {
    void discover(true);
  }, [discover]);
  useEffect(() => {
    if (!visible || inline) return;
    // Render each host as the search finds it instead of waiting for the scan
    // deadline; the request below still resolves with the complete list.
    return subscribeNearbyHosts((found) => setHosts(found));
  }, [visible, inline]);
  useEffect(() => {
    if (!visible) {
      setSelected(null);
      return;
    }
    setManual(inline);
    setError("");
    setAddress("");
    setPort(String(DEFAULT_DAEMON_PORT));
    // These inputs own their displayed text. Reopen with the new draft values.
    setFormRevision((value) => value + 1);
    setHosts([]);
    if (!inline && (isNative || isElectronRuntime())) void discover();
    return () => {
      invalidateDiscovery();
      if (!inline) void stopNearbyDiscovery().catch(() => undefined);
    };
  }, [visible, inline, discover, invalidateDiscovery]);
  const closePairing = useCallback(() => {
    setSelected(null);
  }, []);
  const selectHost = useCallback((host: NearbyHost) => {
    setSelected(host);
  }, []);
  const close = useCallback(() => {
    setSelected(null);
    onClose();
  }, [onClose]);
  const cancel = useCallback(() => {
    setSelected(null);
    (onCancel ?? onClose)();
  }, [onCancel, onClose]);
  const toggleManual = useCallback(() => setManual((value) => !value), []);
  const manualState = useMemo(() => ({ expanded: manual }), [manual]);
  const enterAddress = useCallback(() => {
    const parsed = OwnerLanOfferSchema.shape.endpoint.safeParse({
      address: address.trim(),
      port: Number(port.trim()),
    });
    if (!parsed.success) {
      setError(
        "Enter the computer's local IPv4 address and a valid port. (PAIRING_REQUEST_FAILED)",
      );
      return;
    }
    setError("");
    selectHost({
      name: parsed.data.address,
      baseUrl: `http://${parsed.data.address}:${parsed.data.port}`,
      transport: "http",
    });
  }, [address, port, selectHost]);
  const saved = useCallback<NonNullable<NearbySearchModalProps["onSaved"]>>(
    (result) => {
      setSelected(null);
      onSaved?.(result);
      onClose();
    },
    [onSaved, onClose],
  );
  const AddressIcon = manual ? ThemedChevronDown : ThemedChevronRight;
  const sheetHeader = useMemo(
    () => (selected && embedPairing ? { title: `Pair with ${selected.name}` } : header),
    [selected, embedPairing, header],
  );
  const discoveryMessage = discoveryStatusMessage(discoveryUnavailable, searching, hosts.length);
  let content: ReactNode;
  if (selected && embedPairing) {
    content = (
      <DirectPairingDialog
        key={selected.baseUrl}
        host={selected}
        onClose={closePairing}
        onSaved={saved}
        embedded
      />
    );
  } else if (accountPickerOnly) {
    content = <BrowserAccountComputers onSaved={saved} onContinue={close} active={visible} />;
  } else {
    content = (
      <>
        {!inline ? (
          <>
            <Text style={styles.helper}>Choose an Amble computer on your local network.</Text>
            <View style={styles.heading}>
              <Text style={styles.label}>Nearby computers</Text>
              <PressHighlight
                onPress={refresh}
                disabled={searching}
                style={styles.refresh}
                accessibilityRole="button"
                accessibilityLabel="Refresh nearby computers"
              >
                <ThemedRefreshCw size={18} uniProps={mutedIconMapping} />
              </PressHighlight>
            </View>
            <View style={styles.list}>
              {hosts.map((host) => (
                <NearbyHostRow key={host.baseUrl} host={host} onSelect={selectHost} />
              ))}
            </View>
            <Text style={styles.helper} accessibilityLiveRegion="polite">
              {discoveryMessage}
            </Text>
            <PressHighlight
              onPress={toggleManual}
              style={styles.manualToggle}
              accessibilityRole="button"
              accessibilityLabel="Enter the address of an Amble server"
              accessibilityState={manualState}
            >
              <AddressIcon size={18} uniProps={mutedIconMapping} />
              <Text style={styles.manualText}>
                Not listed? Enter the address of an Amble server
              </Text>
            </PressHighlight>
          </>
        ) : null}
        {manual || inline ? (
          <View key={formRevision} style={styles.list} testID="direct-address-form">
            <Text style={styles.label}>Host</Text>
            <AdaptiveTextInput
              testID="direct-host-input"
              accessibilityLabel="Host"
              initialValue={address}
              onChangeText={setAddress}
              placeholder="192.168.1.20"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="decimal-pad"
              style={styles.input}
            />
            <Text style={styles.label}>Port</Text>
            <AdaptiveTextInput
              testID="direct-port-input"
              accessibilityLabel="Port"
              initialValue={port}
              onChangeText={setPort}
              keyboardType="number-pad"
              style={styles.input}
              onSubmitEditing={enterAddress}
            />
            <Button onPress={enterAddress}>Continue</Button>
          </View>
        ) : null}
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button variant="secondary" onPress={cancel}>
          Cancel
        </Button>
      </>
    );
  }
  let hostPicker: ReactNode = null;
  if (inline) {
    if (visible) hostPicker = <View style={styles.list}>{content}</View>;
  } else {
    hostPicker = (
      <AdaptiveModalSheet
        header={sheetHeader}
        visible={visible}
        onClose={selected && embedPairing ? closePairing : close}
        onDismiss={onDismiss}
        testID="add-host-nearby-modal"
      >
        {content}
      </AdaptiveModalSheet>
    );
  }
  return (
    <>
      {hostPicker}
      {visible && selected && !embedPairing ? (
        <DirectPairingDialog
          key={selected.baseUrl}
          host={selected}
          onClose={closePairing}
          onSaved={saved}
        />
      ) : null}
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  helper: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  refresh: { padding: theme.spacing[3] },
  list: { gap: theme.spacing[2] },
  manualToggle: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  manualText: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  input: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
}));
