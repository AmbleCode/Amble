import { BotsHostSync, BotsHostSyncOwner } from "../host-sync";
import { dotsRepository } from "../device-store";

/** Keeps the Bots list in step between computers while Bots is on screen. */
export function NextBotsHostSync() {
  return <BotsHostSyncOwner repository={dotsRepository} />;
}

/** Says when a computer needs a retry. The layout places it in its sidebar. */
export const nextBotsHostNotice = <BotsHostSync />;
