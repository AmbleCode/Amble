import { getDesktopHost } from "@/desktop/host";
import {
  getAccountBridge,
  getAccountAccessToken,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account/session/index";
import {
  manageOwnerHost,
  type OwnerHostManagementInput,
} from "@/features/remote-routes/remote-access/client/index";

/** Desktop keeps its Main bearer; phone/browser use their live owning-account session. */
export async function managePairedOwnerHost(input: OwnerHostManagementInput) {
  const desktop = getDesktopHost()?.remoteOwner?.manageHost;
  if (desktop) return desktop(input);
  return manageOwnerHost(input, async () => {
    const status = await getAccountBridge()?.request({ action: "status" });
    const generation = getAccountSessionGeneration();
    const userId = status?.phase === "connected" ? status.userId : null;
    // ADR-0121: signing in is optional. Pass the token only when there is a live session.
    const accessToken = userId ? await getAccountAccessToken() : null;
    if (!userId || !accessToken || !isAccountSessionCurrent(userId, generation))
      return { current: () => true };
    return { accessToken, current: () => isAccountSessionCurrent(userId, generation) };
  });
}
