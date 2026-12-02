import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import {
  selectAgentTurnPresentation,
  useSessionStore,
  type Agent,
  type SessionState,
} from "@/stores/session-store";
import type { VoiceRuntimeSnapshot } from "@/voice/voice-runtime";
import { dotsRepository } from "../device-store";
import { requestBotsRuntime } from "../host-capabilities";
import type { BotsPersonaPorts } from "./persona-model";
import type { BotsPersonaActivity, BotsPersonaTarget } from "./persona-state";

function activity(
  session: SessionState | undefined,
  agent: Agent | undefined,
): BotsPersonaActivity {
  if (!agent || !session) return "unknown";
  if (agent.pendingPermissions.length) return "waiting";
  if (selectAgentTurnPresentation(session, agent.id).isActive || agent.status === "running")
    return "working";
  if (agent.status === "error") return "failed";
  return agent.status === "idle" ? "idle" : "unknown";
}

function hasCall(call: VoiceRuntimeSnapshot | null, target: BotsPersonaTarget): boolean {
  return (
    call?.isVoiceMode === true &&
    call.activeServerId === target.hostId &&
    target.agentIds.includes(call.activeAgentId ?? "")
  );
}

function callObservation(
  call: VoiceRuntimeSnapshot | null,
  target: BotsPersonaTarget,
  authorized: boolean,
) {
  const callActive = authorized && hasCall(call, target);
  if (call?.phase === "starting") return { callActive, callLabel: "Connecting call" as const };
  if (call?.phase === "stopping") return { callActive, callLabel: "Ending call" as const };
  return { callActive, callLabel: "On a call" as const };
}

/** Existing host/session/device owners supply observations; no agent directory is fetched here. */
export function createBotsPersonaPorts(voice: () => VoiceRuntimeSnapshot | null): BotsPersonaPorts {
  const runtime = getHostRuntimeStore();
  return {
    load: () => dotsRepository.load(),
    subscribe(listener) {
      const stops = [
        runtime.subscribeAll(listener),
        useSessionStore.subscribe(listener),
        dotsRepository.subscribe(listener),
      ];
      return () => {
        for (const stop of stops) stop();
      };
    },
    request(hostId) {
      const session = useSessionStore.getState().sessions[hostId];
      if (session?.serverInfo?.permissions?.includes("daemon.manage") !== true)
        return Promise.reject(new Error("SONG_RUNTIME_DENIED"));
      return requestBotsRuntime(hostId, { action: "status" });
    },
    read(dotId, targets: readonly BotsPersonaTarget[]) {
      const local = dotsRepository.getSnapshot();
      const call = voice();
      return targets.map((target) => {
        const host = runtime.getSnapshot(target.hostId);
        const client = runtime.getClient(target.hostId);
        const session = useSessionStore.getState().sessions[target.hostId];
        const links = target.agentIds.map((agentId) =>
          local.data.chats.find(
            (chat) =>
              chat.dotId === dotId &&
              chat.serverId === target.hostId &&
              chat.agentId === agentId &&
              !!chat.workspaceId,
          ),
        );
        const linked =
          local.ready &&
          local.data.dots.some((dot) => dot.id === dotId) &&
          target.agentIds.length > 0 &&
          links.every(Boolean);
        const authorized =
          linked &&
          !!client &&
          session?.client === client &&
          session.serverInfo?.permissions?.includes("daemon.manage") === true;
        return {
          hostId: target.hostId,
          name:
            runtime.getHosts().find((row) => row.serverId === target.hostId)?.label ??
            "Saved computer",
          scope: JSON.stringify([
            dotId,
            target.hostId,
            target.agentIds,
            links.map((link) => [link?.draftId, link?.workspaceId]),
            host?.clientGeneration,
            host?.connectionEpoch,
            authorized,
          ]),
          online: isHostRuntimeConnected(host),
          authorized,
          supported: client?.getLastServerInfoMessage()?.features?.songRuntime === true,
          agents: target.agentIds.map((agentId, index) => {
            if (!authorized || host?.agentDirectoryStatus !== "ready") return "unknown" as const;
            const agent = session.agents.get(agentId) ?? session.agentDetails.get(agentId);
            if (
              agent?.workspaceId !== links[index]?.workspaceId ||
              agent?.serverId !== target.hostId
            )
              return "unknown" as const;
            return activity(session, agent);
          }),
          ...callObservation(call, target, authorized),
        };
      });
    },
  };
}
