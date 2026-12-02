// Which agent is controlling an application on this computer, and the person's Stop. An agent
// counts as controlling while it acted in the last minute, Stop ends what it is about to do, and
// its next action asks the person again.
//
// Amble's own rules on top: a Stop covers the agents the stopped one started, at any depth, and
// each agent is let continue one application at a time.
import { normalizeAppName } from "./settings.js";

export const COMPUTER_CONTROL_ACTIVE_MS = 60_000;
/** Idle, not-stopped entries are dropped past this; a Stop is never dropped to make room. */
const MAX_TRACKED_AGENTS = 256;

interface Entry {
  /** The application of its latest action; null before it has acted. */
  app: string | null;
  lastActionAt: number;
  inFlight: number;
  /** The newest Stop covering it when its latest action began. */
  begunAt: number;
  /** The number of the latest Stop the person pressed on this agent itself; 0 when never. */
  stoppedAt: number;
  /** Per application, the newest Stop the person has since let this agent continue past. */
  allowed: Map<string, number>;
  /** The agents that started this one, as far as ever seen. */
  startedBy: Set<string>;
}

export interface ComputerControlAction {
  /** True once a Stop covering this agent was pressed after this action began. */
  stopped(): boolean;
  end(): void;
}

/** Memory only: a host restart ends every helper session and agent turn with it. */
export class ComputerControlState {
  private readonly agents = new Map<string, Entry>();
  /** Stops are numbered, so an allowance answers the Stops before it and none after. */
  private stops = 0;

  constructor(private readonly now: () => number) {}

  /** Who started an agent. What was seen once is kept, so detaching it later lifts no Stop. */
  track(agentId: string, startedBy: readonly string[]): void {
    const entry = this.entry(agentId);
    for (const id of startedBy) if (id !== agentId) entry.startedBy.add(id);
  }

  begin(agentId: string, app: string): ComputerControlAction {
    const entry = this.entry(agentId);
    const level = this.stopLevel(agentId);
    entry.app = app;
    entry.begunAt = level;
    entry.lastActionAt = this.now();
    entry.inFlight += 1;
    let ended = false;
    return {
      stopped: () => this.stopLevel(agentId) > level,
      end: () => {
        if (ended) return;
        ended = true;
        entry.inFlight -= 1;
        entry.lastActionAt = this.now();
      },
    };
  }

  /** The application this agent is controlling now, or null. */
  controlling(agentId: string): string | null {
    const entry = this.agents.get(agentId);
    if (!entry?.app || this.stopLevel(agentId) > entry.begunAt) return null;
    if (entry.inFlight > 0) return entry.app;
    return this.now() - entry.lastActionAt < COMPUTER_CONTROL_ACTIVE_MS ? entry.app : null;
  }

  /** The newest Stop covering this agent: its own or one above it. 0 when there is none. */
  stopLevel(agentId: string): number {
    const entry = this.agents.get(agentId);
    if (!entry) return 0;
    let level = entry.stoppedAt;
    for (const id of entry.startedBy) level = Math.max(level, this.agents.get(id)?.stoppedAt ?? 0);
    return level;
  }

  /** Whether the person has to be asked before this agent uses this application. */
  isStopped(agentId: string, app: string): boolean {
    const allowed = this.agents.get(agentId)?.allowed.get(normalizeAppName(app)) ?? 0;
    return this.stopLevel(agentId) > allowed;
  }

  /**
   * The agents a Stop on this one covers, itself included. Empty when neither it nor an agent it
   * started has acted here, so there is nothing to stop.
   */
  stop(agentId: string): string[] {
    const covered = [...this.agents].filter(
      ([id, entry]) => id === agentId || entry.startedBy.has(agentId),
    );
    if (!covered.some(([, entry]) => entry.app !== null || entry.stoppedAt > 0)) return [];
    this.entry(agentId).stoppedAt = ++this.stops;
    return [...new Set([agentId, ...covered.map(([id]) => id)])];
  }

  /**
   * Called only after an Owner allowed the agent to continue with one application. `level` is the
   * Stop the person was asked about, so a newer one still holds.
   */
  resume(agentId: string, app: string, level: number): void {
    const allowed = this.agents.get(agentId)?.allowed;
    const key = normalizeAppName(app);
    allowed?.set(key, Math.max(level, allowed.get(key) ?? 0));
  }

  private entry(agentId: string): Entry {
    const existing = this.agents.get(agentId);
    if (existing) return existing;
    if (this.agents.size >= MAX_TRACKED_AGENTS) {
      for (const [id, entry] of this.agents) {
        if (entry.stoppedAt > 0 || entry.inFlight > 0) continue;
        this.agents.delete(id);
        break;
      }
    }
    const entry: Entry = {
      app: null,
      lastActionAt: 0,
      inFlight: 0,
      begunAt: 0,
      stoppedAt: 0,
      allowed: new Map(),
      startedBy: new Set(),
    };
    this.agents.set(agentId, entry);
    return entry;
  }
}
