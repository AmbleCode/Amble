// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { View } from "react-native";
import { PairDeviceAccessSection } from "@/features/pairing/pair-device";

export interface PairDeviceModalProps {
  serverId: string;
  visible: boolean;
  onClose: () => void;
  testID?: string;
}

const hiddenStyle = { display: "none" as const };

/**
 * "Pair a device" opens the same Add a device sheet as Settings. The access section owns the
 * sheet, so it mounts only while the sheet is wanted; its device list stays hidden.
 */
export function PairDeviceModal({ serverId, visible, onClose, testID }: PairDeviceModalProps) {
  if (!visible) return null;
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
