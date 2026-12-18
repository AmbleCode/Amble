import { BotsHostSync, BotsHostSyncOwner } from "../host-sync";
import { dotsRepository } from "../device-store";

/** Keeps the Bots list in step between computers while Bots is on screen, and says when a computer needs a retry.   */
export function NextBotsHostSync() {
  return (
    <>
      <BotsHostSyncOwner repository={dotsRepository} />
      <BotsHostSync />
    </>
  );
}
