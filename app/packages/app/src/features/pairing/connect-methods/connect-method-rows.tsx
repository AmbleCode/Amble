import { useEffect, useState } from "react";
import Monitor from "lucide-react-native/icons/monitor";
import QrCode from "lucide-react-native/icons/qr-code";
import Search from "lucide-react-native/icons/search";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { SettingsDetailRow } from "@/components/settings";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { isNative } from "@/constants/platform";
import { canScanQr, canSearchLocalNetwork, useAddHost } from "@/hosts/add-host";
import { ICON_SIZE } from "@/styles/theme";

const ThemedQrCode = withUnistyles(QrCode);
const ThemedSearch = withUnistyles(Search);
const ThemedMonitor = withUnistyles(Monitor);
const SCAN_ICON = <ThemedQrCode size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
const NEARBY_ICON = <ThemedSearch size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
const COMPUTERS_ICON = <ThemedMonitor size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;

/**
 * Whether this device can scan a code now. Desktop and browser expose a camera API with no
 * camera attached, so they also need a video input. A list that cannot be read keeps the row:
 * the scan step reports its own failure.
 */
function useCanScan(): boolean {
  const [canScan, setCanScan] = useState(() => isNative && canScanQr());
  useEffect(() => {
    if (isNative || !canScanQr()) return;
    let current = true;
    const settle = (value: boolean) => {
      if (current) setCanScan(value);
    };
    void (async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        settle(devices.some((device) => device.kind === "videoinput"));
      } catch {
        settle(true);
      }
    })();
    return () => {
      current = false;
    };
  }, []);
  return canScan;
}

/**
 * The Add connection methods offered beside Relay in "Ways to connect". Each row opens the Add
 * host flow at that method. Returned as a list so the settings card divides the rows.
 */
export function useConnectMethodRows() {
  const { t } = useTranslation();
  const scan = useAddHost({ method: "scan" });
  const nearby = useAddHost({ method: "nearby" });
  const computers = useAddHost({ method: "computers" });
  const canScan = useCanScan();
  return [
    canScan ? (
      <SettingsDetailRow
        key="scan"
        leading={SCAN_ICON}
        label={t("pairing.connectionMethods.scanQr.title")}
        hint={t("pairing.connectionMethods.scanQr.description")}
        onPress={scan}
        testID="devices-scan-qr"
      />
    ) : null,
    // A hosted browser has no local network search; the account list below covers it.
    canSearchLocalNetwork() ? (
      <SettingsDetailRow
        key="nearby"
        leading={NEARBY_ICON}
        label={t("phoneAudit.connect.nearbySearch")}
        hint={t("phoneAudit.connect.nearbySearchHint")}
        onPress={nearby}
        testID="devices-nearby"
      />
    ) : null,
    <SettingsDetailRow
      key="computers"
      leading={COMPUTERS_ICON}
      label={t("phoneAudit.connect.yourComputers")}
      hint={t("phoneAudit.connect.yourComputersHint")}
      onPress={computers}
      testID="devices-your-computers"
    />,
  ];
}
