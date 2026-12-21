import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { requestBotAccess } from "../host-capabilities";
import { createBotAccessModel, type BotAccessModel, type BotAccessState } from "./model";

export type BotAccessAvailability = "offline" | "update" | "ready";

/** One computer's Bot connection settings. The page is keyed by computer, so a model never moves. */
export function useBotAccess(serverId: string): {
  availability: BotAccessAvailability;
  state: BotAccessState;
  model: BotAccessModel;
} {
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.features?.songBotAccess === true,
  );
  let availability: BotAccessAvailability = "ready";
  if (!connected) availability = "offline";
  else if (!supported) availability = "update";
  const [models] = useState(() => new Map<string, BotAccessModel>());
  const model = useMemo(() => {
    let current = models.get(serverId);
    if (!current) {
      current = createBotAccessModel({ request: (request) => requestBotAccess(serverId, request) });
      models.set(serverId, current);
    }
    return current;
  }, [models, serverId]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const ready = availability === "ready";
  useEffect(() => {
    model.activate();
    if (ready) void model.load();
    return () => model.dispose();
  }, [model, ready]);
  return { availability, state, model };
}
