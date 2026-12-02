import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { DotsRepository } from "../repository";
import { reconcileHostBotsAgents, type DiscoveredBotsAgent } from "./reconcile";

/** Observe the authorized canonical directory. No polling, provider calls or new RPCs. */
export function observeHostBotsAgents(repository: DotsRepository) {
  const runtime = getHostRuntimeStore();
  const scan = () => {
    const saved = repository.getSnapshot();
    if (!saved.ready || saved.status !== "saved") return;
    const agents: DiscoveredBotsAgent[] = [];
    for (const host of runtime.getHosts()) {
      const current = runtime.getSnapshot(host.serverId);
      const session = useSessionStore.getState().sessions[host.serverId];
      if (
        !isHostRuntimeConnected(current) ||
        current?.agentDirectoryStatus !== "ready" ||
        !session ||
        session.client !== current.client ||
        !session.serverInfo?.permissions?.includes("daemon.manage")
      )
        continue;
      for (const agent of session.agents.values()) {
        if (!agent.workspaceId || agent.archivedAt) continue;
        agents.push({
          serverId: host.serverId,
          agentId: agent.id,
          workspaceId: agent.workspaceId,
          labels: agent.labels,
          provider: agent.provider,
          model: agent.model ?? null,
        });
      }
    }
    const next = reconcileHostBotsAgents(saved.data, agents);
    if (next !== saved.data) repository.change(() => next);
  };
  const stops = [
    runtime.subscribeAll(scan),
    useSessionStore.subscribe(scan),
    repository.subscribe(scan),
  ];
  scan();
  return () => {
    for (const stop of stops) stop();
  };
}
