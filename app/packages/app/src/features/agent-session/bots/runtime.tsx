import { useEffect } from "react";
import { useCreateFlowStore } from "@/stores/create-flow-store";
import { observeDotChatBindings } from "./binding-observer";
import {
  observeDurableBotsCreationBindings,
  observeHostBotsCreationRecords,
} from "./creation-receipts";
import { useDotsAccess } from "./access";
import { dotsRepository } from "./device-store";
import { observeArchivedBots, observeHostBotsAgents } from "./agent-discovery";
import { PinnedPetWindows } from "./pinned-pet-windows";
import { BotCallRequestHost } from "./phone-calls";
import { CarPlayBridge } from "@/features/carplay";

/**
 * Observe the existing creation owner across route changes; never create or replay work. Also keeps
 * pinned desktop pets open.
 */
export function DotsRuntime() {
  const access = useDotsAccess();
  useEffect(() => {
    if (access !== "allowed") return;
    const stop = observeDotChatBindings(dotsRepository, useCreateFlowStore);
    const stopDurable = observeDurableBotsCreationBindings(dotsRepository);
    const stopHostBotss = observeHostBotsAgents(dotsRepository);
    const stopHostRecords = observeHostBotsCreationRecords(dotsRepository);
    const stopArchived = observeArchivedBots(dotsRepository);
    void dotsRepository.load();
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const current = dotsRepository.getSnapshot();
      if (current.ready && current.status !== "saved") event.preventDefault();
    };
    if (typeof window !== "undefined" && typeof window.addEventListener === "function")
      window.addEventListener("beforeunload", beforeUnload);
    return () => {
      stop();
      stopDurable();
      stopHostBotss();
      stopHostRecords();
      stopArchived();
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function")
        window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [access]);
  // Pinned desktop pets live for the app window, not the Bots page. Bot calls
  // (Siri requests and a Bot's own call request) are app-wide too. CarPlay stays
  // mounted when access is restricted so the car can name the reason.
  return (
    <>
      {access === "allowed" ? (
        <>
          <PinnedPetWindows />
          <BotCallRequestHost />
        </>
      ) : null}
      <CarPlayBridge />
    </>
  );
}
