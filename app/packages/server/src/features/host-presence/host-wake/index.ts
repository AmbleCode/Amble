export {
  createHostWake,
  type HostWake,
  type HostWakeDependencies,
  type HostWakePermission,
} from "./service.js";
export { HostWakePolicy } from "./policy.js";
export { publicHostWakeConfig, publicSpeechConfig } from "./config-compatibility.js";
export { localWakeTargets } from "./targets.js";
export {
  HostWakeError,
  MAX_WAKE_TARGETS,
  NO_WAKE,
  WAKE_BROADCAST_PORT,
  isLocalWakeAddress,
  isValidWakeMac,
  wakeMagicPacket,
  type HostWakeDenialCode,
  type HostWakeGrantResult,
  type HostWakeHostAccount,
  type WakeGrant,
  type WakeTarget,
} from "./contract.js";
