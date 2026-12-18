export interface TrackedAgentTerminal {
  id: string;
  onExit?: (listener: () => void) => () => void;
}

export interface AgentTerminalDisposalManager {
  getTerminal(id: string): { kill(): void } | undefined;
  killTerminalAndWait?: (
    id: string,
    options?: { gracefulTimeoutMs?: number; forceTimeoutMs?: number },
  ) => Promise<void>;
}

/**
 * Tracks terminals created by an agent via `create_terminal` so they can be
 * disposed cleanly when that agent closes, unloads, archives, or switches.
 */
export class AgentTerminalTracker {
  private readonly terminalsByAgent = new Map<string, Set<string>>();
  private readonly agentByTerminal = new Map<string, string>();
  private readonly exitUnsubscribers = new Map<string, () => void>();

  track(agentId: string, terminal: TrackedAgentTerminal): void {
    const previousAgent = this.agentByTerminal.get(terminal.id);
    if (previousAgent && previousAgent !== agentId) {
      this.untrack(terminal.id);
    }

    let owned = this.terminalsByAgent.get(agentId);
    if (!owned) {
      owned = new Set();
      this.terminalsByAgent.set(agentId, owned);
    }
    owned.add(terminal.id);
    this.agentByTerminal.set(terminal.id, agentId);

    if (!this.exitUnsubscribers.has(terminal.id) && typeof terminal.onExit === "function") {
      const unsubscribe = terminal.onExit(() => {
        this.untrack(terminal.id);
      });
      this.exitUnsubscribers.set(terminal.id, unsubscribe);
    }
  }

  untrack(terminalId: string): void {
    const agentId = this.agentByTerminal.get(terminalId);
    if (agentId) {
      const owned = this.terminalsByAgent.get(agentId);
      if (owned) {
        owned.delete(terminalId);
        if (owned.size === 0) {
          this.terminalsByAgent.delete(agentId);
        }
      }
      this.agentByTerminal.delete(terminalId);
    }
    const unsubscribe = this.exitUnsubscribers.get(terminalId);
    if (unsubscribe) {
      this.exitUnsubscribers.delete(terminalId);
      try {
        unsubscribe();
      } catch {
        // Ignore listener cleanup errors.
      }
    }
  }

  listForAgent(agentId: string): string[] {
    return Array.from(this.terminalsByAgent.get(agentId) ?? []);
  }

  async disposeForAgent(
    agentId: string,
    manager: AgentTerminalDisposalManager | null | undefined,
  ): Promise<void> {
    const terminalIds = this.listForAgent(agentId);
    if (terminalIds.length === 0) return;

    for (const terminalId of terminalIds) {
      this.untrack(terminalId);
    }
    if (!manager) return;

    await Promise.allSettled(
      terminalIds.map(async (terminalId) => {
        if (typeof manager.killTerminalAndWait === "function") {
          await manager.killTerminalAndWait(terminalId);
          return;
        }
        manager.getTerminal(terminalId)?.kill();
      }),
    );
  }

  clear(): void {
    for (const unsubscribe of this.exitUnsubscribers.values()) {
      try {
        unsubscribe();
      } catch {
        // Ignore listener cleanup errors.
      }
    }
    this.exitUnsubscribers.clear();
    this.agentByTerminal.clear();
    this.terminalsByAgent.clear();
  }
}
