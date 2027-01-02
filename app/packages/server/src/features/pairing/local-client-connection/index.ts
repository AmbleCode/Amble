import { getPidLockInfo, getPidLockOwnerState } from "../../../server/pid-lock.js";

export { resolvePaseoHome } from "../../../server/paseo-home.js";

/** Read-only integration entry; starts no processes and preserves existing PID ownership. */
export async function readDaemonInstance(home: string) {
  const lock = await getPidLockInfo(home);
  return lock && getPidLockOwnerState(lock) !== "absent" ? lock : null;
}

/**
 * The private socket or pipe the running host publishes now, or null. Read it again for each
 * connection: a Windows host creates a new pipe name every time it starts.
 */
export async function readOwnerEndpoint(home: string): Promise<string | null> {
  try {
    return (await readDaemonInstance(home))?.ownerEndpoint ?? null;
  } catch {
    return null;
  }
}
