import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import QRCode from "qrcode";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import { ownerInvitationLink } from "./owner-invitation";

const imageStyle = { width: 280, height: 280 };
const compactImageStyle = { width: 220, height: 220 };
const containerStyle = { alignItems: "center" } as const;

export function OwnerInvitationQr({
  invitation,
  compact = false,
}: {
  invitation: string;
  compact?: boolean;
}) {
  const [image, setImage] = useState<{ uri: string } | null>(null);
  useEffect(() => {
    let active = true;
    setImage(null);
    // https so a scan without the app still lands on a usable page.
    const link = shareableInvitationLink(ownerInvitationLink(invitation));
    void QRCode.toDataURL(link, { width: 560, margin: 4 })
      .then((uri) => {
        if (active) setImage({ uri });
        return undefined;
      })
      .catch(() => {
        if (active) setImage(null);
      });
    return () => {
      active = false;
    };
  }, [invitation]);
  return (
    <View style={containerStyle}>
      {image && (
        <Image
          source={image}
          style={compact ? compactImageStyle : imageStyle}
          accessibilityLabel={
            invitation.startsWith("amble://owner-lan#pin=")
              ? "Host verification QR code"
              : "Full Access invitation QR code"
          }
        />
      )}
    </View>
  );
}
