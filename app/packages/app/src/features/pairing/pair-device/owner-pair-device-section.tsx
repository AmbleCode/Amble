import { useCallback } from "react";
import { OwnPhonePairing } from "./own-phone";

/**
 * The Pair device modal body. The code-less relay offer is rejected by Amble mobile
 * (OWNER_HOST_UPDATE_REQUIRED), so this issues the owner invitation instead and closes the
 * modal once the device is enrolled.
 */
export function OwnerPairDeviceSection({
  serverId,
  onClose,
}: {
  serverId: string;
  onClose: () => void;
}) {
  const handlePaired = useCallback(async () => {
    onClose();
  }, [onClose]);
  return <OwnPhonePairing serverId={serverId} onPaired={handlePaired} />;
}
