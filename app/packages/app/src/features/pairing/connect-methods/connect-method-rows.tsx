import { useEffect, useState } from "react";
import ClipboardPaste from "lucide-react-native/icons/clipboard-paste";
import Link2 from "lucide-react-native/icons/link-2";
import Monitor from "lucide-react-native/icons/monitor";
import QrCode from "lucide-react-native/icons/qr-code";
import Search from "lucide-react-native/icons/search";
import Terminal from "lucide-react-native/icons/terminal";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { SettingsDetailRow } from "@/components/settings";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { isNative } from "@/constants/platform";
import { isElectronRuntime } from "@/desktop/host";
import { canScanQr, canSearchLocalNetwork, useAddHost } from "@/hosts/add-host";
import { ICON_SIZE } from "@/styles/theme";

const ThemedQrCode = withUnistyles(QrCode);
const ThemedSearch = withUnistyles(Search);
const ThemedMonitor = withUnistyles(Monitor);
const ThemedClipboardPaste = withUnistyles(ClipboardPaste);
const ThemedLink2 = withUnistyles(Link2);
const ThemedTerminal = withUnistyles(Terminal);
const SCAN_ICON = <ThemedQrCode size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
const NEARBY_ICON = <ThemedSearch size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
const LINK_ICON = <ThemedClipboardPaste size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
const DIRECT_ICON = <ThemedLink2 size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
const SSH_ICON = <ThemedTerminal size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;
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
 * The Add connection methods offered beside Relay in "Ways to connect", split into the same
 * network and everything further away. Each row opens the Add host flow at that method. Returned
 * as lists so each settings card divides its rows.
 */
export function useConnectMethodRows({ withVpnAddress }: { withVpnAddress: boolean }) {
  const { t } = useTranslation();
  const scan = useAddHost({ method: "scan" });
  const nearby = useAddHost({ method: "nearby" });
  const link = useAddHost({ method: "link" });
  const direct = useAddHost({ method: "direct" });
  const ssh = useAddHost({ method: "ssh" });
  const computers = useAddHost({ method: "computers" });
  const canScan = useCanScan();
  return {
    local: [
      canScan ? (
        <SettingsDetailRow
          key="scan"
          leading={SCAN_ICON}
          label={t("pairing.connectionMethods.scanQr.title")}
          hint={t("deviceList.connect.scanRowHint")}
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
        key="direct"
        leading={DIRECT_ICON}
        label={t("pairing.connectionMethods.direct.title")}
        hint={t("deviceList.connect.directRowHint")}
        onPress={direct}
        testID="devices-direct"
      />,
    ],
    remote: [
      <SettingsDetailRow
        key="link"
        leading={LINK_ICON}
        label={t("pairing.connectionMethods.pasteLink.title")}
        hint={t("deviceList.connect.pasteRowHint")}
        onPress={link}
        testID="devices-paste-link"
      />,
      <SettingsDetailRow
        key="computers"
        leading={COMPUTERS_ICON}
        label={t("phoneAudit.connect.yourComputers")}
        hint={t("phoneAudit.connect.yourComputersHint")}
        onPress={computers}
        testID="devices-your-computers"
      />,
      // The computer's own "Own VPN" row covers this when it is there.
      withVpnAddress ? (
        <SettingsDetailRow
          key="vpn"
          leading={DIRECT_ICON}
          label={t("deviceList.connect.vpnTitle")}
          hint={t("deviceList.connect.vpnRowHint")}
          onPress={direct}
          testID="devices-vpn-address"
        />
      ) : null,
      // Remote SSH starts the connection from the desktop app, as in the Add host sheet.
      isElectronRuntime() ? (
        <SettingsDetailRow
          key="ssh"
          leading={SSH_ICON}
          label={t("pairing.connectionMethods.remoteSsh.title")}
          hint={t("pairing.connectionMethods.remoteSsh.description")}
          onPress={ssh}
          testID="devices-remote-ssh"
        />
      ) : null,
    ],
  };
}
