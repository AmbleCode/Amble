/**
 * Host restoration across devices.
 *
 * A second device that signs into the same account reaches the same hosts,
 * with no QR and no manual pairing. This feature is a composition layer over
 * owners that already exist:
 *
 * - the account host directory (`@/features/account-billing/account` / `AccountBridge.directory`),
 * - the hosts already saved on this device (`@/runtime/host-runtime`),
 * - the owner admission lifecycle (`HostRuntimeStore.enrollAccountHost`).
 *
 * It grants no new authority: restoration surfaces only hosts the account already
 * owns and reuses the permissions the host already resolves for that account.
 * See `README.md` for the security statement.
 */

export {
  ACCOUNT_ACCESS_SETUP_REQUIRED_CODE,
  ACCOUNT_AUTH_REQUIRED_CODE,
  DIRECTORY_UNAVAILABLE_CODE,
  decideRestore,
  unavailableRestoreDecision,
  type RestoreDecision,
  type RestoreDirectoryPhase,
  type RestoreOffer,
  type RestoreTarget,
  type RestoreWithholdReason,
  type SavedHostIdentity,
  type WithheldHost,
} from "./restore-decision";
export {
  boundedRestoreFailureCode,
  describeDeviceRestore,
  runDeviceRestore,
  type DeviceRestoreDependencies,
  type DeviceRestoreFailure,
  type DeviceRestoreRun,
} from "./restore";
export { restoreAccountHosts } from "./account-device-restore";
export {
  createAccountPreviewRestore,
  createChannelAccountPreviewTransport,
  runAccountPreviewRestore,
  type AccountPreviewChannelPort,
  type AccountPreviewGrant,
  type AccountPreviewHostConnection,
  type AccountPreviewRestoreController,
  type AccountPreviewRestoreDependencies,
  type AccountPreviewRestoreFailure,
  type AccountPreviewRestoreRun,
  type AccountPreviewTransport,
  type AccountPreviewTransportGrant,
} from "./account-preview-restore";
export { useDeviceRestore, type DeviceRestoreController } from "./use-device-restore";
export { DeviceRestoreNotice } from "./device-restore-notice";
