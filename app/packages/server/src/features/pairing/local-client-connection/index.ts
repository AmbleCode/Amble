import { getPidLockInfo, isPidLockOwnerRunning } from "../../../server/pid-lock.js";

export { readLocalCredentialForTarget } from "../../../server/local-credential.js";
export { resolveAmbleHome } from "../../../server/amble-home-compat.js";

/** Read-only integration entry; starts no processes and preserves existing PID ownership. */
export async function readDaemonInstance(home: string) {
  const lock = await getPidLockInfo(home);
  return lock && isPidLockOwnerRunning(lock) ? lock : null;
}
