import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import QRCode from "qrcode";
import Svg, { Rect } from "react-native-svg";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import { ownerInvitationLink } from "./owner-invitation";

const containerStyle = { alignItems: "center" } as const;
const captionStyle = { textAlign: "center" } as const;

export function OwnerInvitationQr({
  invitation,
  compact = false,
}: {
  invitation: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const size = compact ? 220 : 280;
  // The QR carries the https landing link: a scan always has a usable page
  // (browser + download) even when the app is not installed. The in-app
  // scanner reads the same fragment and enrolls without leaving the app; the
  // landing page offers the `amble://` hand-off when the app is present.
  const link = shareableInvitationLink(ownerInvitationLink(invitation));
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
    } catch {
      return null;
    }
  }, [link]);
  return (
    <View style={containerStyle}>
      {modules ? (
        <Svg
          width={size}
          height={size}
          viewBox={`-4 -4 ${modules.size + 8} ${modules.size + 8}`}
          accessibilityLabel={
            link.startsWith("amble://owner-lan#pin=")
              ? t("deviceList.hostQr.label")
              : t("deviceList.add.qrLabel")
          }
        >
          <Rect x={-4} y={-4} width={modules.size + 8} height={modules.size + 8} fill="white" />
          {modules.cells.map((cell) => (
            <Rect key={cell.id} x={cell.x} y={cell.y} width={1} height={1} fill="black" />
          ))}
        </Svg>
      ) : null}
      {!compact ? (
        <Text style={captionStyle}>
          {link.startsWith("amble://owner-lan#pin=")
            ? t("deviceList.hostQr.caption")
            : t("deviceList.add.qrCaption")}
        </Text>
      ) : null}
    </View>
  );
}
