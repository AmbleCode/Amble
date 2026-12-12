import { readFile } from "node:fs/promises";
import type { ManagerLifecycleInstance } from "@getpaseo/protocol/manager-lifecycle";
import { parsePidLockInfo, resolvePidFilePath } from "../../../server/pid-lock.js";
import { createManagerBackgroundLifecycle } from "./policy.js";

/** Lets the desktop stop this daemon on quit only while no approved background work needs it. */
export function createHostManagerLifecycle(host: {
  home: string;
  serverId: string;
  /** Throws while the manager is not available. */
  hasApprovedWork(): boolean;
  /** Absent when this daemon has no process owner to stop it. */
  shutdown: ((requestId: string, reason: string) => void) | undefined;
}) {
  let shutdownRequested = false;
  let instance: ManagerLifecycleInstance | undefined;
  const readInstance = async () => {
    const lock = parsePidLockInfo(
      JSON.parse(await readFile(resolvePidFilePath(host.home), "utf8")),
    );
    if (!lock || (lock.serverId && lock.serverId !== host.serverId))
      throw new Error("MANAGER_UNAVAILABLE");
    return { hostId: host.serverId, pid: lock.pid, startedAt: lock.startedAt };
  };
  const lifecycle = createManagerBackgroundLifecycle({
    instance: () => {
      if (!instance) throw new Error("MANAGER_UNAVAILABLE");
      return instance;
    },
    hasApprovedWork: () => host.hasApprovedWork(),
    assertCurrent: () => {
      if (shutdownRequested) throw new Error("MANAGER_UNAVAILABLE");
    },
    shutdown: (requestId, purpose) => {
      if (!host.shutdown) throw new Error("MANAGER_UNAVAILABLE");
      shutdownRequested = true;
      host.shutdown(requestId, purpose);
    },
  });
  return {
    /** Reads the process lock first; the idle check and shutdown fence stay one synchronous step. */
    async stopIfIdle(raw: unknown) {
      instance = await readInstance().catch(() => undefined);
      return lifecycle.stopIfIdle(raw);
    },
  };
}
