import {
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import { getDesktopHost, type AccountBridge } from "@/desktop/host";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { runDeviceRestore, type DeviceRestoreRun } from "./restore";

/**
 * The real composition for a signed-in device. It reads the existing account
 * host directory (desktop Main IPC, or the native account service) and admits
 * each restorable host through the existing owner enrollment lifecycle.
 *
 * It adds no directory and no authority: the directory is the account feature's
 * own reader, and admission is the same `enrollAccountHost` a manual pairing
 * uses. The host decides what the account may do. On Electron, Main selects
 * the authenticated destination and supplies its bearer without exposing it here.
 */
export async function restoreAccountHosts(options: {
  accountUserId: string | null;
  /** Override for tests and for a surface that already holds the bridge. */
  bridge?: AccountBridge | null;
  now?: () => number;
}): Promise<DeviceRestoreRun> {
  const bridge = options.bridge === undefined ? getAccountBridge() : options.bridge;
  const directory = bridge?.directory;
  const store = getHostRuntimeStore();
  const generation = getAccountSessionGeneration();
  const desktop = getDesktopHost();
  return runDeviceRestore({
    readDirectory: directory
      ? (action) => directory({ action })
      : async () => {
          throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
        },
    savedHosts: () => store.getHosts(),
    accountUserId: options.accountUserId,
    getAccessToken: () => getAccountAccessToken(),
    // HostRuntime retains authority retirement, dirty-buffer guards, registry
    // adoption and sign-out fencing. Its Electron adapter calls Main's existing
    // enrollAccount IPC with only the offer; this empty field is never sent as
    // an account credential or used by the desktop transport.
    enrollAuthenticated: desktop?.remoteOwner?.enrollAccount
      ? (offer) => store.enrollAccountHost({ offer, accessToken: "" })
      : undefined,
    enroll: (input) => store.enrollAccountHost(input),
    isCurrent: () =>
      options.accountUserId !== null && isAccountSessionCurrent(options.accountUserId, generation),
    now: options.now,
  });
}
