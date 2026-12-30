// Which agent is controlling an application on this computer, and the person's Stop. An agent
// counts as controlling while it acted in the last minute, Stop ends what it is about to do, and
// its next action asks the person again.
//
// Amble's own rules on top: Stop revokes the host grant for every agent on this computer, not
// only the agent whose line was pressed. An agent the stopped one never started, a detached
// agent, or a caller on another computer can otherwise keep acting through the same desktop; a
// grant that outlives the person's Stop is not a stop. Each agent is let continue one application
// at a time.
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
  /**
   * The newest Stop on this host. It applies to every agent, including one the stopped agent
   * never started and one that first acts afterwards: Stop revokes the host grant, not one
   * caller's copy of it.
   */
  private hostStoppedAt = 0;

  constructor(private readonly now: () => number) {}

  /** Who started an agent. What was seen once is kept, so detaching it later lifts no Stop. */
  track(agentId: string, startedBy: readonly string[]): void {
    const entry = this.entry(agentId);
    for (const id of startedBy) if (id !== agentId) entry.startedBy.add(id);
  }

  /**
   * Start an action. `authorizedAt` is the Stop level the caller checked before asking to act;
   * passing it closes the gap where a Stop lands between that check and this call, because the
   * action is still measured against the level the person had already answered.
   */
  begin(
    agentId: string,
    app: string,
    authorizedAt: number = this.stopLevel(agentId),
  ): ComputerControlAction {
    const entry = this.entry(agentId);
    const level = authorizedAt;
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

  /** Every application some agent is controlling now. */
  activeApps(): string[] {
    const apps: string[] = [];
    for (const id of this.agents.keys()) {
      const app = this.controlling(id);
      if (app) apps.push(app);
    }
    return apps;
  }

  /**
   * The newest Stop covering this agent: a Stop on this host, its own, or one above it. 0 when
   * there is none. The host Stop is read even for an agent first seen after it, so a detached or
   * remote caller cannot inherit the grant that Stop revoked.
   */
  stopLevel(agentId: string): number {
    const entry = this.agents.get(agentId);
    let level = Math.max(this.hostStoppedAt, entry?.stoppedAt ?? 0);
    for (const id of entry?.startedBy ?? []) {
      level = Math.max(level, this.agents.get(id)?.stoppedAt ?? 0);
    }
    return level;
  }

  /** Whether the person has to be asked before this agent uses this application. */
  isStopped(agentId: string, app: string): boolean {
    const allowed = this.agents.get(agentId)?.allowed.get(normalizeAppName(app)) ?? 0;
    return this.stopLevel(agentId) > allowed;
  }

  /**
   * Revoke the host grant. Every agent's later action is refused until an Owner allows that
   * application again, and the returned ids name what had been controlling so the caller can
   * end their sessions. Empty when nothing on this host has acted, so there is nothing to stop.
   */
  stop(agentId: string): string[] {
    const active = [...this.agents].filter(
      ([, entry]) => entry.app !== null || entry.inFlight > 0 || entry.stoppedAt > 0,
    );
    if (active.length === 0) return [];
    const level = ++this.stops;
    this.hostStoppedAt = level;
    this.entry(agentId).stoppedAt = level;
    return [...new Set([agentId, ...active.map(([id]) => id)])];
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
