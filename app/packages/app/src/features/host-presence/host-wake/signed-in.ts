import {
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account/runtime";
import type { WakeAccountReader, WakeSessionCurrent } from "./account-gate";

/**
 * Adapter over the existing account owner. It reads the account owner's cached
 * status and records its session generation so the gate can invalidate the
 * snapshot after sign-out without another request.
 */
export const readSignedInAccount: WakeAccountReader = async () => {
  const status = await getAccountBridge()?.request({ action: "status" });
  if (status?.phase !== "connected" || !status.userId) return null;
  return { userId: status.userId, generation: getAccountSessionGeneration() };
};

// Resolve the account owner at call time. The web account runtime imports the
// wake registry during startup, so reading this binding here creates a cycle.
export const accountSessionCurrent: WakeSessionCurrent = (userId, generation) =>
  isAccountSessionCurrent(userId, generation);
