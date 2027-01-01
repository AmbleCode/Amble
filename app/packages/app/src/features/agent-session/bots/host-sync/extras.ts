import { useEffect } from "react";
import type { BotsRequest, BotsResult } from "@getpaseo/protocol/bots";
import { generateDraftId } from "@/stores/draft-keys";
import AsyncStorage from "@/storage/legacy-key-storage";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { botExtrasStore } from "../bot-extras/store";
import { syncExtrasOnce } from "../bot-extras/sync/controller";
import type { createHostSyncController } from "./controller";
import { ownerFor } from "./ownership-storage";

const SETTLE_MS = 600;
const POLL_MS = 15_000;

/** COMPAT(botExtrasSync): keeps playbooks and the other Bot extras on the computer too. */
export function useBotExtrasSync({
  serverId,
  controller,
  request,
}: {
  serverId: string;
  controller: ReturnType<typeof createHostSyncController> | null;
  /** Null while the computer is away, not this person's, or too old to keep them. */
  request: ((input: BotsRequest) => Promise<BotsResult>) | null;
}) {
  useEffect(() => {
    if (!controller || !request) return undefined;
    let closed = false;
    const owns = ownerFor(serverId);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () =>
      void syncExtrasOnce({
        serverId,
        store: botExtrasStore,
        storage: AsyncStorage,
        request,
        current: () => !closed,
        speaksFor() {
          const document = controller.getSnapshot().remote;
          if (!document) return null;
          return (kind, id) => {
            const collection = kind === "bot" ? "bots" : "projects";
            const row = document[collection].find((candidate) => candidate.id === id);
            return !!row && owns(collection, row, document);
          };
        },
        computers: () =>
          getHostRuntimeStore()
            .getHosts()
            .map((host) => host.serverId),
        createId: generateDraftId,
        now: Date.now,
      }).catch((error) => {
        // The next change or poll tries again; the device keeps everything meanwhile.
        console.warn("[bots-sync] extras sync failed", error);
      });
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(run, SETTLE_MS);
    };
    const poll = setInterval(run, POLL_MS);
    const stopStore = botExtrasStore.subscribe(soon);
    let remote = controller.getSnapshot().remote;
    const stopController = controller.subscribe(() => {
      const next = controller.getSnapshot().remote;
      if (next === remote) return;
      remote = next;
      soon();
    });
    soon();
    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(poll);
      stopStore();
      stopController();
    };
  }, [serverId, controller, request]);
}
