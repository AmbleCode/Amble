import { useMemo } from "react";
import { Text, View } from "react-native";
import QRCode from "qrcode";
import Svg, { Rect } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";

const QR_SIZE = 220;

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
  const modules = useMemo(() => {
    try {
      const qr = QRCode.create(link, { errorCorrectionLevel: "M" });
      const cells = Array.from(qr.modules.data).flatMap((dark, offset) => {
        if (dark !== 1) return [];
        const x = offset % qr.modules.size;
        const y = Math.floor(offset / qr.modules.size);
        return [{ x, y, id: `${x}:${y}` }];
      });
      return { size: qr.modules.size, cells };
    } catch (error) {
      console.warn("[pair-device] PAIR_DEVICE_QR_UNAVAILABLE", error);
      return null;
    }
  }, [link]);
  return (
    <View testID={testID} style={styles.card}>
      {modules ? (
        // White behind the code so it scans on dark themes too. Scanner
        // contrast, not a theme color.
        <View style={styles.code}>
          <Svg
            width={QR_SIZE}
            height={QR_SIZE}
            viewBox={`-4 -4 ${modules.size + 8} ${modules.size + 8}`}
            accessibilityLabel={label}
          >
            <Rect x={-4} y={-4} width={modules.size + 8} height={modules.size + 8} fill="white" />
            {modules.cells.map((cell) => (
              <Rect key={cell.id} x={cell.x} y={cell.y} width={1} height={1} fill="black" />
            ))}
          </Svg>
        </View>
      ) : (
        <Text style={styles.error}>{t("deviceList.add.qrUnavailable")}</Text>
      )}
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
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
  caption: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 21,
    textAlign: "center",
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
