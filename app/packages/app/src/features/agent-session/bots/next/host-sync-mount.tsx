import { useEffect } from "react";
import { watchBotVersions } from "../bot-extras/history-watch";
import { botExtrasStore } from "../bot-extras/store";
import { BotsHostSync, BotsHostSyncOwner } from "../host-sync";
import { dotsRepository } from "../device-store";

/** Keeps the Bots list in step between computers while Bots is on screen. */
export function NextBotsHostSync() {
  // While Bots is on screen, keep the words each edit to a Bot replaces.
  useEffect(() => watchBotVersions(dotsRepository, botExtrasStore), []);
  return <BotsHostSyncOwner repository={dotsRepository} />;
}

/** Says when a computer needs a retry. The layout places it in its sidebar. */
export const nextBotsHostNotice = <BotsHostSync />;
