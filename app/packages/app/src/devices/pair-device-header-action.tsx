// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useOperatorFeatureDisabled } from "@/runtime/operator-features";
import { useCallback, useMemo, useState } from "react";
import Plus from "lucide-react-native/icons/plus";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ConnectionSettingsPanel, requestAddDevice } from "@/features/pairing/pair-device";
import type { Theme } from "@/styles/theme";
import { PairDeviceSection } from "./pair-device-section";
import { DaemonPasswordFormContent } from "./daemon-password-sheet";
import { WaysToConnect } from "./ways-to-connect";

const SNAP_POINTS: string[] = ["80%", "92%"];
const ThemedPlus = withUnistyles(Plus);
const iconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foreground,
});
const plusIcon = <ThemedPlus uniProps={iconProps} />;

type PairStep = "ways" | "relay" | "password" | "vpn";

export function PairDeviceHeaderAction({ serverId }: { serverId: string }) {
  const disabled = useOperatorFeatureDisabled(serverId, "devices.pair");
  if (disabled) return null;
  return <PairDeviceHeaderActionEnabled serverId={serverId} />;
}

function PairDeviceHeaderActionEnabled({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<PairStep>("ways");

  const handleOpen = useCallback(() => {
    setStep("ways");
    setVisible(true);
  }, []);
  const handleClose = useCallback(() => {
    setVisible(false);
  }, []);
  const handleDismiss = useCallback(() => {
    setStep("ways");
  }, []);
  const handleOpenRelay = useCallback(() => setStep("relay"), []);
  const handleOpenVpn = useCallback(() => setStep("vpn"), []);
  const handleBackToWays = useCallback(() => setStep("ways"), []);
  // The Devices page under this sheet owns Add a device.
  const handleAddDevice = useCallback(() => {
    setVisible(false);
    requestAddDevice(serverId);
  }, [serverId]);
  const handleOpenPassword = useCallback(() => setStep("password"), []);
  const handleBackToRelay = useCallback(() => setStep("relay"), []);

  const header = useMemo<SheetHeader>(() => {
    if (step === "password") {
      return {
        title: t("devices.password.setTitle"),
        back: {
          onPress: handleBackToRelay,
          label: t("common.actions.back"),
        },
      };
    }
    if (step === "relay" || step === "vpn") {
      return {
        title: step === "relay" ? t("devices.relay.title") : t("phoneAudit.connect.ownVpn"),
        back: {
          onPress: handleBackToWays,
          label: t("common.actions.back"),
        },
      };
    }
    return {
      title: t("settings.host.pairDevices.rowTitle"),
    };
  }, [handleBackToRelay, handleBackToWays, step, t]);

  let sheetTestID = "devices-pair-sheet";
  if (step === "relay") sheetTestID = "devices-relay-pairing";
  else if (step === "password") sheetTestID = "devices-pair-password-step";
  else if (step === "vpn") sheetTestID = "devices-own-vpn-sheet";

  let sheetContent: React.ReactNode;
  if (step === "password") {
    sheetContent = (
      <DaemonPasswordFormContent
        key={`${serverId}:pair-password`}
        serverId={serverId}
        initialMode="set"
        onCancel={handleBackToRelay}
        onCompleted={handleBackToRelay}
      />
    );
  } else if (step === "vpn") {
    sheetContent = <ConnectionSettingsPanel />;
  } else if (step === "relay") {
    sheetContent = (
      <PairDeviceSection
        serverId={serverId}
        onClose={handleClose}
        onOpenPassword={handleOpenPassword}
        turnOnRelay
      />
    );
  } else {
    sheetContent = (
      <WaysToConnect
        serverId={serverId}
        onOpenRelay={handleOpenRelay}
        onOpenVpn={handleOpenVpn}
        onAddDevice={handleAddDevice}
      />
    );
  }

  return (
    <>
      <Button
        variant="secondary"
        leftIcon={plusIcon}
        onPress={handleOpen}
        testID="devices-pair-button"
      >
        {t("settings.host.pairDevices.rowTitle")}
      </Button>
      <AdaptiveModalSheet
        header={header}
        visible={visible}
        onClose={handleClose}
        onDismiss={handleDismiss}
        snapPoints={SNAP_POINTS}
        desktopMaxWidth={480}
        desktopHeight={560}
        testID={sheetTestID}
      >
        {sheetContent}
      </AdaptiveModalSheet>
    </>
  );
}
