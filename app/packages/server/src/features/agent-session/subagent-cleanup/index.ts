import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type { AgentManager, ManagedAgent } from "../../../server/agent/agent-manager.js";

/** Host-owned policy; archive is scheduled outside the manager's event tail. */
export class FinishedSubagentCleanup {
  private readonly pending = new Set<Promise<unknown>>();
  private readonly unsubscribe: () => void;
  private closed = false;

  constructor(dependencies: {
    // `archiveFinishedSubagent` is the Amble AgentManager lifecycle method, declared here
    // until the AgentManager hook is wired.
    manager: Pick<AgentManager, "subscribe" | "getAgent"> & {
      archiveFinishedSubagent(
        agentId: string,
        session: ManagedAgent["session"],
        enabled: () => boolean,
      ): Promise<void>;
    };
    enabled(): boolean;
    report(agentId: string): void;
  }) {
    this.unsubscribe = dependencies.manager.subscribe(
      (event) => {
        if (
          this.closed ||
          !dependencies.enabled() ||
          event.type !== "agent_stream" ||
          event.event.type !== "turn_completed"
        )
          return;
        const agent = dependencies.manager.getAgent(event.agentId);
        if (!agent || agent.internal || !getParentAgentIdFromLabels(agent.labels)) return;
        const task = new Promise<void>((resolve) => setImmediate(resolve))
          .then(() =>
            dependencies.manager.archiveFinishedSubagent(
              agent.id,
              agent.session,
              () => !this.closed && dependencies.enabled(),
            ),
          )
          .catch(() => dependencies.report(agent.id));
        this.pending.add(task);
        void task.finally(() => this.pending.delete(task));
      },
      { replayState: false },
    );
  }

  close(): void {
    this.closed = true;
    this.unsubscribe();
  }
  async settled(): Promise<void> {
    await Promise.allSettled(this.pending);
  }
}
