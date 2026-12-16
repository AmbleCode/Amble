import { useEffect, useState, type ReactNode } from "react";
import { Image, Text, View } from "react-native";
import QRCode from "qrcode";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { Theme } from "@/styles/theme";

const QR_SIZE = 220;

const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function PairingLinkQr({
  link,
  testID,
  caption,
  accessibilityLabel,
}: {
  link: string;
  testID?: string;
  caption?: string;
  accessibilityLabel?: string;
}) {
  const { t } = useTranslation();
  const label = accessibilityLabel ?? t("deviceList.qr.label");
  const [source, setSource] = useState<{ uri: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setSource(null);
    setFailed(false);
    void QRCode.toDataURL(link, { width: QR_SIZE * 2, margin: 2 })
      .then((value) => {
        if (active) setSource({ uri: value });
        return undefined;
      })
      .catch((error) => {
        console.warn("[pair-device] PAIR_DEVICE_QR_UNAVAILABLE", error);
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [link]);
  let code: ReactNode;
  if (source) {
    code = <Image source={source} style={styles.image} accessibilityLabel={label} />;
  } else if (failed) {
    code = null;
  } else {
    code = (
      <View style={styles.loading}>
        <ThemedSpinner size={16} uniProps={spinnerMapping} />
      </View>
    );
  }
  let footer: ReactNode = null;
  if (failed) {
    footer = <Text style={styles.error}>{t("deviceList.add.qrUnavailable")}</Text>;
  } else if (caption) {
    footer = <Text style={styles.caption}>{caption}</Text>;
  }
  return (
    <View testID={testID} style={styles.card}>
      {/* White behind the code so it scans on dark themes too. Scanner
          contrast, not a theme color. The loading box holds the QR size so
          the card does not shift when the image arrives. */}
      <View style={styles.code}>{code}</View>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: { alignItems: "center", gap: theme.spacing[2] },
  code: {
    backgroundColor: "white",
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
  },
  image: { width: QR_SIZE, height: QR_SIZE },
  loading: { width: QR_SIZE, height: QR_SIZE, alignItems: "center", justifyContent: "center" },
  caption: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 21,
    textAlign: "center",
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
