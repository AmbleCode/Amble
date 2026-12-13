import { BotsHostSync, BotsHostSyncOwner } from "../host-sync";
import { dotsRepository } from "../device-store";

/** Keeps the Bots list in step between computers while the new layout is on, and says when a computer needs a retry. Same module the current layout mounts. */
export function NextBotsHostSync() {
  return (
    <>
      <BotsHostSyncOwner repository={dotsRepository} />
      <BotsHostSync />
    </>
  );
}
