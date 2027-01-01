// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { DaemonPasswordFormContent } from "@/devices/daemon-password-sheet";
import { PairDeviceAccessSection, useCanAddDevice } from "@/features/pairing/pair-device";
import { PairDeviceSection } from "./pair-device-section";

export interface PairDeviceModalProps {
  serverId: string;
  visible: boolean;
  onClose: () => void;
  testID?: string;
  /** Set when the person chose Relay to get here. */
  turnOnRelay?: boolean;
}

const hiddenStyle = { display: "none" as const };
const RELAY_SNAP_POINTS: string[] = ["80%", "92%"];

/**
 * "Pair a device" opens the same Add a device sheet as Settings. The access section owns the
 * sheet, so it mounts only while the sheet is wanted; its device list stays hidden.
 *
 * Only the host computer can add devices. A browser or phone gets the host's relay pairing code
 * instead, as Settings > Devices offers it, so the press never does nothing.
 */
export function PairDeviceModal({
  serverId,
  visible,
  onClose,
  testID,
  turnOnRelay,
}: PairDeviceModalProps) {
  const { t } = useTranslation();
  const canAddDevice = useCanAddDevice(serverId);
  const [step, setStep] = useState<"relay" | "password">("relay");

  const handleOpenPassword = useCallback(() => setStep("password"), []);
  const handleBackToRelay = useCallback(() => setStep("relay"), []);
  const handleDismiss = useCallback(() => setStep("relay"), []);

  const relayHeader = useMemo<SheetHeader>(
    () =>
      step === "password"
        ? {
            title: t("devices.password.setTitle"),
            back: {
              onPress: handleBackToRelay,
              label: t("common.actions.back"),
            },
          }
        : { title: t("devices.relay.title") },
    [handleBackToRelay, step, t],
  );
  if (!visible) return null;
  if (!canAddDevice) {
    return (
      <AdaptiveModalSheet
        header={relayHeader}
        visible
        onClose={onClose}
        onDismiss={handleDismiss}
        snapPoints={RELAY_SNAP_POINTS}
        desktopMaxWidth={480}
        desktopHeight={520}
        testID={testID}
      >
        {step === "password" ? (
          <DaemonPasswordFormContent
            key={`${serverId}:modal-password`}
            serverId={serverId}
            initialMode="set"
            onCancel={handleBackToRelay}
            onCompleted={handleBackToRelay}
          />
        ) : (
          <PairDeviceSection
            serverId={serverId}
            onClose={onClose}
            onOpenPassword={handleOpenPassword}
            turnOnRelay={turnOnRelay}
          />
        )}
      </AdaptiveModalSheet>
    );
  }
  return (
    <View style={hiddenStyle} testID={testID}>
      <PairDeviceAccessSection
        serverId={serverId}
        includeRemoteUsers={false}
        openAddOnMount
        onAddClosed={onClose}
      />
    </View>
  );
}
