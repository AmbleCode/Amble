import { useEffect } from "react";
import { watchBotVersions } from "../bot-extras/history-watch";
import { botExtrasStore } from "../bot-extras/store";
import { BotsHostSync, BotsHostSyncOwner } from "../host-sync";
import { dotsRepository } from "../device-store";

/** Keeps the Bots list in step between computers while Bots is on screen, and says when a computer needs a retry.   */
export function NextBotsHostSync() {
  // While Bots is on screen, keep the words each edit to a Bot replaces.
  useEffect(() => watchBotVersions(dotsRepository, botExtrasStore), []);
  return (
    <>
      <BotsHostSyncOwner repository={dotsRepository} />
      <BotsHostSync />
    </>
  );
}
