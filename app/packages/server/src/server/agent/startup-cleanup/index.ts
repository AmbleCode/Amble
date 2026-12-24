import { resolve } from "node:path";
import type { AgentSession } from "../agent-sdk-types.js";
import type { AgentOwner } from "../agent-owner.js";

const RAW_SESSION = Symbol.for("amble.agent.rawSession");

function rawSession(session: AgentSession): AgentSession {
  let current = session;
  for (let i = 0; i < 8; i++) {
    const inner = (current as unknown as Record<symbol, AgentSession | undefined>)[RAW_SESSION];
    if (!inner) break;
    current = inner;
  }
  return current;
}

export interface StartupCleanupScope {
  agentId: string;
  cwd: string;
  workspaceId?: string;
  owner?: AgentOwner;
}

export interface StartupCleanupLease {
  bind(session: AgentSession, closeConfirmed: () => Promise<void>): void;
  quarantine(): void;
}

export interface StartupCleanupLaunch {
  reserve(nativeIdentity: string): StartupCleanupLease;
}

interface StartupEntry {
  key: string;
  scope: StartupCleanupScope;
  generation: symbol;
  session?: AgentSession;
  closeConfirmed?: () => Promise<void>;
  quarantined: boolean;
  closing?: Promise<void>;
}

// Owned by AgentManager, alongside its registration and per-agent lifecycle
// queues. Provider clients may be replaced; these exact startup obligations may
// not be replaced with them. No timer or provider callback can release a lease.
export class StartupCleanupOwner {
  private readonly entries = new Map<string, StartupEntry>();
  private readonly bySession = new WeakMap<AgentSession, StartupEntry>();
  private readonly generations = new Map<string, symbol>();
  private stopped = false;

  constructor(private readonly track: (operation: Promise<void>) => void) {}

  launch(scope: StartupCleanupScope): StartupCleanupLaunch {
    this.cancel(scope.agentId);
    const generation = Symbol();
    const captured = { ...scope, owner: scope.owner ? { ...scope.owner } : undefined };
    this.generations.set(scope.agentId, generation);
    return {
      reserve: (key) => {
        if (this.stopped || this.generations.get(scope.agentId) !== generation) throw blocked();
        const previous = this.entries.get(key);
        if (previous) {
          if (previous.quarantined) this.close(previous);
          throw blocked();
        }
        if ([...this.entries.values()].some((entry) => entry.scope.agentId === scope.agentId))
          throw blocked();
        const entry: StartupEntry = { key, scope: captured, generation, quarantined: false };
        this.entries.set(key, entry);
        return {
          bind: (session, closeConfirmed) => {
            if (entry.session || this.entries.get(key) !== entry) throw blocked();
            entry.session = session;
            entry.closeConfirmed = closeConfirmed;
            this.bySession.set(session, entry);
            if (entry.quarantined) this.close(entry);
          },
          quarantine: () => {
            entry.quarantined = true;
            if (!entry.session) {
              if (this.entries.get(key) === entry) this.entries.delete(key);
            } else this.close(entry);
          },
        };
      },
    };
  }

  adopt(session: AgentSession, scope: StartupCleanupScope): void {
    const entry = this.bySession.get(rawSession(session));
    if (!entry) return;
    if (
      this.stopped ||
      entry.quarantined ||
      this.entries.get(entry.key) !== entry ||
      this.generations.get(scope.agentId) !== entry.generation ||
      scopeKey(scope) !== scopeKey(entry.scope)
    )
      throw blocked();
    this.entries.delete(entry.key);
    this.bySession.delete(rawSession(session));
  }

  quarantine(session: AgentSession): void {
    const entry = this.bySession.get(rawSession(session));
    if (!entry) return;
    entry.quarantined = true;
    this.close(entry);
  }

  cancel(agentId: string): void {
    this.generations.delete(agentId);
    for (const entry of this.entries.values()) {
      if (entry.scope.agentId !== agentId) continue;
      entry.quarantined = true;
      this.close(entry);
    }
  }

  shutdown(): void {
    this.stopped = true;
    for (const entry of this.entries.values()) {
      entry.quarantined = true;
      this.close(entry);
    }
  }

  private close(entry: StartupEntry): void {
    if (entry.closing || !entry.closeConfirmed) return;
    let closure: Promise<void>;
    try {
      closure = entry.closeConfirmed();
    } catch {
      return;
    }
    const operation = closure.then(
      () => {
        if (this.entries.get(entry.key) === entry) this.entries.delete(entry.key);
        // Retain a weak tombstone: a late factory result from this retired
        // generation must still fail registration after its native key is freed.
        return undefined;
      },
      () => {
        // Failed closure keeps its exact session and identity. A subsequent
        // attempt retries this closure before it can reserve a replacement.
        entry.closing = undefined;
        return undefined;
      },
    );
    entry.closing = operation;
    this.track(operation);
  }
}

function scopeKey(scope: StartupCleanupScope): string {
  const cwd = resolve(scope.cwd);
  return JSON.stringify([
    scope.agentId,
    process.platform === "win32" ? cwd.toLowerCase() : cwd,
    scope.workspaceId ?? null,
    ownerKey(scope.owner),
  ]);
}

function ownerKey(owner: StartupCleanupScope["owner"]): string[] | null {
  if (!owner) return null;
  if (owner.kind === "device") return ["device", owner.principalId];
  return ["daemon", owner.daemonId, owner.executionId];
}

function blocked(): Error {
  return new Error(
    "CODEX_ACCOUNT_RESUME_FAILED: Previous provider startup or cleanup is still owned. Retry closing the conversation before starting another runtime.",
  );
}
