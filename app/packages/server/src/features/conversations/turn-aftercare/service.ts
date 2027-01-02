import type { AgentRecap } from "@getpaseo/protocol/messages";
import type { AgentManager, ManagedAgent } from "../../../server/agent/agent-manager.js";
import { buildRecapPrompt } from "./recap-prompt.js";

/** Long enough for a queued follow-up or a provider's own compaction to get in first. */
const IDLE_DELAY_MS = 10_000;

export interface TurnAftercareDeps {
  agents: Pick<
    AgentManager,
    | "subscribe"
    | "getAgent"
    | "getTimeline"
    | "hasInFlightRun"
    | "getAgentLocalWaitingOn"
    | "setRecap"
  >;
  settings(): { chatRecaps: boolean; autoCompactAtPercent: number };
  /** One small-model call. */
  generateRecap(agent: ManagedAgent, prompt: string): Promise<Omit<AgentRecap, "createdAt">>;
  /** Sends `/compact` to the chat. */
  compact(agentId: string): Promise<void>;
  warn(error: unknown, agentId: string, message: string): void;
  idleDelayMs?: number;
}

/**
 * What the host does once a chat has gone quiet after a turn: write the optional recap, and
 * compact a chat past the "compact at N%" setting whose provider has not done so itself.
 */
export class TurnAftercare {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  /** Bumped by every new turn, so a late recap for the previous one is dropped. */
  private readonly turns = new Map<string, number>();
  /** Chats already compacted that have not yet dropped below the threshold. */
  private readonly compacted = new Set<string>();
  private readonly unsubscribe: () => void;

  constructor(private readonly deps: TurnAftercareDeps) {
    this.unsubscribe = deps.agents.subscribe(
      (event) => {
        if (event.type !== "agent_stream") return;
        if (event.event.type === "turn_started") this.onTurnStarted(event.agentId);
        else if (event.event.type === "turn_completed") this.schedule(event.agentId);
      },
      { replayState: false },
    );
  }

  dispose(): void {
    this.unsubscribe();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private onTurnStarted(agentId: string): void {
    this.cancel(agentId);
    this.turns.set(agentId, (this.turns.get(agentId) ?? 0) + 1);
    this.deps.agents.setRecap(agentId, undefined);
  }

  private cancel(agentId: string): void {
    clearTimeout(this.timers.get(agentId));
    this.timers.delete(agentId);
  }

  private schedule(agentId: string): void {
    this.cancel(agentId);
    const { chatRecaps, autoCompactAtPercent } = this.deps.settings();
    if (!chatRecaps && !autoCompactAtPercent) return;
    const timer = setTimeout(() => {
      this.timers.delete(agentId);
      void this.settle(agentId);
    }, this.deps.idleDelayMs ?? IDLE_DELAY_MS);
    timer.unref?.();
    this.timers.set(agentId, timer);
  }

  private idleAgent(agentId: string): ManagedAgent | null {
    const agent = this.deps.agents.getAgent(agentId);
    if (!agent || agent.internal || agent.lifecycle !== "idle") return null;
    if (agent.pendingPermissions.size > 0 || this.deps.agents.hasInFlightRun(agentId)) return null;
    return this.deps.agents.getAgentLocalWaitingOn(agentId) > 0 ? null : agent;
  }

  private async settle(agentId: string): Promise<void> {
    await this.recap(agentId).catch((error) => this.deps.warn(error, agentId, "Chat recap failed"));
    await this.autoCompact(agentId).catch((error) =>
      this.deps.warn(error, agentId, "Automatic compaction failed"),
    );
  }

  private async recap(agentId: string): Promise<void> {
    const agent = this.idleAgent(agentId);
    if (!agent || !this.deps.settings().chatRecaps) return;
    const turn = this.turns.get(agentId);
    const prompt = buildRecapPrompt(await this.deps.agents.getTimeline(agentId));
    if (!prompt) return;
    const recap = await this.deps.generateRecap(agent, prompt);
    if (this.turns.get(agentId) !== turn || !this.deps.settings().chatRecaps) return;
    this.deps.agents.setRecap(agentId, { ...recap, createdAt: new Date().toISOString() });
  }

  private async autoCompact(agentId: string): Promise<void> {
    const agent = this.idleAgent(agentId);
    const threshold = this.deps.settings().autoCompactAtPercent;
    if (!agent || !threshold) return;
    const used = agent.lastUsage?.contextWindowUsedTokens;
    const max = agent.lastUsage?.contextWindowMaxTokens;
    if (!used || !max) return;
    if ((used / max) * 100 < threshold) {
      this.compacted.delete(agentId);
      return;
    }
    // A compaction that did not shrink the context must not run again after every turn.
    if (this.compacted.has(agentId)) return;
    const commands = (await agent.session?.listCommands?.()) ?? [];
    if (!commands.some((command) => command.name === "compact")) return;
    if (!this.idleAgent(agentId)) return;
    this.compacted.add(agentId);
    await this.deps.compact(agentId);
  }
}
