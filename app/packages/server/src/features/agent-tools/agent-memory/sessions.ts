import {
  AgentMemoryError,
  assertMemoryAccess,
  memoryDigest,
  MemoryScanSchema,
  MemorySnapshotSchema,
  type MemoryAccess,
  type MemoryChangePorts,
  type MemoryEntry,
  type MemoryScan,
  type MemorySnapshot,
} from "../../knowledge-and-memory/project-lessons/index.js";

export interface SessionMemorySnapshot {
  sessionId: string;
  scope: MemoryAccess["scope"];
  agentId: string;
  consentRevision: string;
  memoryRevision: string;
  entries: MemoryEntry[];
  scans: { entryId: string; scan: MemoryScan }[];
  /** Fresh advisory findings; excluded from the frozen content digest. */
  recallScans?: { entryId: string; scan: MemoryScan }[];
  truncated: boolean;
  digest: string;
}
/** The host calls start once at canonical session creation, never at a new turn
 * or compaction. Consumers receive unsent reference data, never instructions. */
export class AgentMemorySessions {
  private readonly sessions = new Map<string, SessionMemorySnapshot | null | symbol>();
  private readonly starting = Symbol("session-memory-starting");
  private disposed = false;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly ports: Pick<
      MemoryChangePorts,
      "readConsent" | "readMemory" | "validateEvidence" | "scanContent"
    >,
  ) {}
  private key(access: MemoryAccess, sessionId: string): string {
    if (this.disposed) throw new AgentMemoryError("UNAVAILABLE");
    if (!sessionId || sessionId.length > 200) throw new AgentMemoryError("INVALID");
    const scope =
      access.scope.kind === "project"
        ? { kind: "project", projectId: access.scope.projectId }
        : { kind: "user", ownerId: access.scope.ownerId };
    return JSON.stringify([access.ownerId, scope, access.agentId, sessionId]);
  }
  /**
   * An agent that still holds a live snapshot for one owner is never started for a different
   * owner: that would silently re-point it across homes. Retired (null) entries no longer hold
   * the agent. The same owner may hold
   * several scopes, such as a project and a user profile.
   */
  private assertNoForeignClaim(access: MemoryAccess): void {
    for (const [existing, value] of this.sessions) {
      // Only a live snapshot holds the agent; retired and failed-start entries do not.
      if (value === null || typeof value === "symbol") continue;
      const [ownerId, , agentId] = JSON.parse(existing) as [string, unknown, string];
      if (agentId === access.agentId && ownerId !== access.ownerId)
        throw new AgentMemoryError("DENIED");
    }
  }
  startSession(access: MemoryAccess, sessionId: string): Promise<SessionMemorySnapshot> {
    const operation = this.tail.then(async () => {
      const key = this.key(access, sessionId);
      if (this.sessions.has(key)) return this.recallSession(access, sessionId);
      this.assertNoForeignClaim(access);
      if (this.sessions.size >= 128) throw new AgentMemoryError("LIMIT");
      // A disabled/revoked start cannot later enroll in this same session.
      this.sessions.set(key, this.starting);
      await assertMemoryAccess(access);
      const consent = await this.ports.readConsent(access);
      await assertMemoryAccess(access);
      if (!consent.enabled || !consent.sessionSnapshot)
        throw new AgentMemoryError("CONSENT_REQUIRED");
      const memory = MemorySnapshotSchema.parse(await this.ports.readMemory(access));
      await assertMemoryAccess(access);
      if (!memory.enabled) throw new AgentMemoryError("MEMORY_OFF");
      const entries: MemoryEntry[] = [];
      const scans: SessionMemorySnapshot["scans"] = [];
      let chars = 0;
      let truncated = false;
      for (const entry of memory.entries.filter((row) => row.enabled)) {
        if (chars + entry.title.length + entry.text.length > 16000) {
          truncated = true;
          break;
        }
        for (const evidence of entry.evidence) {
          if (
            (access.scope.kind === "project" && evidence.projectId !== access.scope.projectId) ||
            !(await this.ports.validateEvidence(access, evidence))
          )
            throw new AgentMemoryError("EVIDENCE_CHANGED");
          await assertMemoryAccess(access);
        }
        const scan = MemoryScanSchema.parse(
          await this.ports.scanContent(`${entry.title}\n${entry.text}`, {
            source: "memory-recall",
          }),
        );
        await assertMemoryAccess(access);
        entries.push(structuredClone(entry));
        scans.push({ entryId: entry.id, scan });
        chars += entry.title.length + entry.text.length;
      }
      const body = {
        sessionId,
        scope: structuredClone(access.scope),
        agentId: access.agentId,
        consentRevision: consent.revision,
        memoryRevision: memory.revision,
        entries,
        scans,
        truncated,
      };
      if (this.disposed || this.sessions.get(key) !== this.starting)
        throw new AgentMemoryError("UNAVAILABLE");
      this.sessions.set(key, { ...body, digest: memoryDigest(body) });
      try {
        return await this.recallSession(access, sessionId);
      } catch (error) {
        if (!this.disposed && this.sessions.has(key)) this.sessions.set(key, null);
        throw error;
      }
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  async recallSession(
    access: MemoryAccess,
    sessionId: string,
    expectedDigest?: string,
  ): Promise<SessionMemorySnapshot> {
    const key = this.key(access, sessionId);
    const snapshot = this.sessions.get(key);
    if (!snapshot || typeof snapshot === "symbol") throw new AgentMemoryError("UNAVAILABLE");
    try {
      await assertMemoryAccess(access);
      const consent = await this.ports.readConsent(access);
      await assertMemoryAccess(access);
      if (
        !consent.enabled ||
        !consent.sessionSnapshot ||
        consent.revision !== snapshot.consentRevision
      )
        throw new AgentMemoryError("CONSENT_REQUIRED");
      if (expectedDigest && expectedDigest !== snapshot.digest)
        throw new AgentMemoryError("REVIEW_CHANGED");
      const memory = MemorySnapshotSchema.parse(await this.ports.readMemory(access));
      await assertMemoryAccess(access);
      if (!memory.enabled) throw new AgentMemoryError("MEMORY_OFF");
      await this.assertEntriesCurrent(access, snapshot.entries, memory);
      const scans: SessionMemorySnapshot["scans"] = [];
      for (const entry of snapshot.entries) {
        // Edits/additions apply next session. Removal/disable and source revocation
        // immediately retire the frozen snapshot rather than returning old content.
        const scan = MemoryScanSchema.parse(
          await this.ports.scanContent(`${entry.title}\n${entry.text}`, {
            source: "memory-recall",
          }),
        );
        await assertMemoryAccess(access);
        scans.push({ entryId: entry.id, scan });
      }
      const finalMemory = MemorySnapshotSchema.parse(await this.ports.readMemory(access));
      await assertMemoryAccess(access);
      await this.assertEntriesCurrent(access, snapshot.entries, finalMemory);
      const latest = await this.ports.readConsent(access);
      await assertMemoryAccess(access);
      if (
        !latest.enabled ||
        !latest.sessionSnapshot ||
        latest.revision !== snapshot.consentRevision ||
        this.sessions.get(key) !== snapshot
      )
        throw new AgentMemoryError("CONSENT_REQUIRED");
      // Scanner findings may change independently; keep the content snapshot digest stable.
      return { ...structuredClone(snapshot), recallScans: scans };
    } catch (error) {
      if (
        !this.disposed &&
        this.sessions.has(key) &&
        (!(error instanceof AgentMemoryError) || error.code !== "REVIEW_CHANGED")
      )
        this.sessions.set(key, null);
      throw error;
    }
  }
  private async assertEntriesCurrent(
    access: MemoryAccess,
    entries: MemoryEntry[],
    memory: MemorySnapshot,
  ): Promise<void> {
    if (!memory.enabled) throw new AgentMemoryError("MEMORY_OFF");
    for (const entry of entries) {
      if (!memory.entries.some((row) => row.id === entry.id && row.enabled))
        throw new AgentMemoryError("EVIDENCE_CHANGED");
      for (const evidence of entry.evidence) {
        if (!(await this.ports.validateEvidence(access, evidence)))
          throw new AgentMemoryError("EVIDENCE_CHANGED");
        await assertMemoryAccess(access);
      }
    }
  }
  closeSession(access: MemoryAccess, sessionId: string): void {
    this.sessions.delete(this.key(access, sessionId));
  }
  /** Synchronous host events retire idle snapshots too, including an Off/On
   * transition that happens between two recall calls. Never exposed as agent tools. */
  revokeAgent(agentId: string): void {
    for (const key of this.sessions.keys())
      if ((JSON.parse(key) as unknown[])[2] === agentId) this.sessions.set(key, null);
  }
  revokeScope(scope: MemoryAccess["scope"]): void {
    for (const key of this.sessions.keys())
      if (memoryDigest((JSON.parse(key) as unknown[])[1]) === memoryDigest(scope))
        this.sessions.set(key, null);
  }
  dispose(): void {
    this.disposed = true;
    this.sessions.clear();
  }
}
