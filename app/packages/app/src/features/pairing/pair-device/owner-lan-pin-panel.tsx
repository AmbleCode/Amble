import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { ownerLanPinLink } from "@getpaseo/protocol/owner-lan";
import { getDesktopHost } from "@/desktop/host";
import { OwnerInvitationQr } from "@/features/remote-routes/remote-access/owner-invitation-qr";
import { Button } from "@/components/ui/button";
import { StyleSheet } from "react-native-unistyles";
import { usePairDeviceServices } from "./services";

export function OwnerLanPinPanel({ row = false }: { row?: boolean } = {}) {
  const services = usePairDeviceServices();
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const active = useRef(true);
  const sequence = useRef(0);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const show = useCallback(async () => {
    const current = ++sequence.current;
    setPin("");
    try {
      const offer = await (services?.owner ?? getDesktopHost()?.remoteOwner)?.lanPin?.();
      if (!offer) throw new Error();
      const link = ownerLanPinLink(offer);
      if (active.current && current === sequence.current) {
        setPin(link);
        setMessage("");
      }
    } catch {
      if (active.current && current === sequence.current) {
        setPin("");
        setMessage("Host verification unavailable. OWNER_LAN_UNAVAILABLE");
      }
    }
  }, [services]);
  const copy = useCallback(async () => {
    await Clipboard.setStringAsync(pin);
  }, [pin]);
  const expandedState = useMemo(() => ({ expanded: Boolean(pin) }), [pin]);
  return (
    <View style={styles.panel} testID="host-verification-panel">
      <View style={row ? styles.header : styles.action}>
        {row ? (
          <View style={styles.headerContent}>
            <Text style={styles.title}>Host verification</Text>
            <Text style={styles.rowHint}>For manual address entry</Text>
          </View>
        ) : null}
        <Button
          variant="outline"
          onPress={show}
          accessibilityState={expandedState}
          style={styles.button}
          textStyle={styles.buttonLabel}
          accessibilityLabel="Show host verification QR"
        >
          {row ? "Show QR" : "Show host verification QR"}
        </Button>
      </View>
      {pin ? (
        <>
          <Text style={styles.hint}>
            For manual address entry, scan this verification QR on the device before entering a
            pairing code. The regular pairing QR already includes host verification.
          </Text>
          <OwnerInvitationQr invitation={pin} compact />
          <View style={styles.action}>
            <Button
              variant="outline"
              onPress={copy}
              style={styles.button}
              textStyle={styles.buttonLabel}
            >
              Copy host verification link
            </Button>
          </View>
        </>
      ) : null}
      {message ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  headerContent: { flex: 1, minWidth: 0 },
  title: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  rowHint: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    marginTop: theme.spacing[1],
  },
  panel: { gap: theme.spacing[3], padding: theme.spacing[4] },
  action: { alignSelf: "center", maxWidth: "100%" },
  button: { maxWidth: "100%" },
  buttonLabel: { textAlign: "center", flexShrink: 1 },
  hint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    textAlign: "center",
    alignSelf: "center",
    maxWidth: 560,
  },
}));
