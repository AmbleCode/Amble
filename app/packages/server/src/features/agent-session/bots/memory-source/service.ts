/**
 * A Bot's memory from one connected app (ADR-0349).
 *
 * The Owner chooses one reviewed, sealed read-only operation. The host reads it through the
 * connections owner, which rechecks every grant, keeps one bounded copy and gives it to the Bot
 * only as fenced, untrusted data. A change to access deletes the copy.
 */
import { randomUUID } from "node:crypto";
import {
  BotMemorySourceRequestSchema,
  type BotMemorySourceRequest,
  type BotMemorySourceResult,
  type BotMemorySourceView,
} from "@getpaseo/protocol/bot-memory-source";
import type { BotConnectionMonitorSource } from "@getpaseo/protocol/bot-connections";
import type { BotsConnectionsAccess } from "../connections/contracts.js";
import {
  BotsMemorySourceError,
  MEMORY_SOURCE_MAX_BOTS,
  MEMORY_SOURCE_REFRESH_MS,
  MEMORY_SOURCE_STALE_MS,
  MEMORY_SOURCE_TICK_MS,
  MemorySourceStateSchema,
  type MemorySourcePorts,
  type MemorySourceState,
  type StoredMemorySource,
} from "./contracts.js";
import { boundMemoryCopy, renderMemoryCopy } from "./render.js";

/** The host's own caller name on the connections owner; never taken from a request. */
const CALLER = "host-memory-source";

/** Answers that mean the reviewed access no longer stands, as opposed to a read that failed. */
const REVOKED = new Set([
  "BOT_CONNECTIONS_DENIED",
  "BOT_CONNECTIONS_CHANGED",
  "BOT_CONNECTIONS_EXPIRED",
  "BOT_CONNECTIONS_UNSUPPORTED",
  "BOT_CONNECTIONS_INVALID",
]);
const errorCode = (error: unknown): string =>
  typeof (error as { code?: unknown } | null)?.code === "string"
    ? (error as { code: string }).code
    : "unknown";

const operationName = (source: BotConnectionMonitorSource) =>
  source.operation.kind === "tool" ? source.operation.name : source.operation.uri;

export type MemorySourceRead =
  | { status: "none" | "memory_off" | "needs_review" | "no_current_copy" | "unavailable" }
  | { status: "ok"; copiedAt: string; text: string };

export class BotsMemorySourceService {
  private state: MemorySourceState | null = null;
  private writes: Promise<unknown> = Promise.resolve();
  private reads: Promise<unknown> = Promise.resolve();
  private inflight: { agentId: string; controller: AbortController } | null = null;
  private stopTimer: (() => void) | null = null;
  private ticking = false;
  private disposed = false;
  private readonly now: () => number;

  constructor(private readonly ports: MemorySourcePorts) {
    this.now = ports.now ?? Date.now;
  }

  /** Owner session only: `authorize` is the session's own live Owner check. */
  async execute(
    session: { authorize(): Promise<boolean> },
    request: BotMemorySourceRequest,
  ): Promise<BotMemorySourceResult> {
    await this.owner(session);
    const parsed = BotMemorySourceRequestSchema.safeParse(request);
    if (!parsed.success) throw new BotsMemorySourceError("BOT_MEMORY_SOURCE_INVALID");
    const input = parsed.data;
    if (input.action === "set") await this.set(session, input.agentId, input.source);
    else if (input.action === "read_now") await this.refresh(input.agentId);
    else if (input.action === "remove") await this.remove(input.agentId);
    const source = await this.view(input.agentId);
    // The Owner may have lost authority while the app was being read.
    await this.owner(session);
    return { type: "source", source };
  }

  /** What the Bot's own tool returns. The Bot supplies nothing but its host-proven identity. */
  async readForBot(agentId: string): Promise<MemorySourceRead> {
    const record = await this.find(agentId);
    if (!record) return { status: "none" };
    if (!(await this.allowed(agentId))) return { status: "memory_off" };
    if (record.status === "needs_review") return { status: "needs_review" };
    try {
      await this.ports.connections.assertOwnerReadSource(this.hostAccess(agentId), record.source);
    } catch (error) {
      if (!(await this.allowed(agentId))) return { status: "memory_off" };
      if (!REVOKED.has(errorCode(error))) return { status: "unavailable" };
      await this.revoke(agentId, record.generation);
      return { status: "needs_review" };
    }
    // Read again: the choice may have been removed or replaced while access was checked.
    const current = await this.find(agentId);
    if (!current || current.generation !== record.generation) return { status: "none" };
    if (!(await this.allowed(agentId))) return { status: "memory_off" };
    if (!this.fresh(current)) return { status: "no_current_copy" };
    return {
      status: "ok",
      copiedAt: new Date(current.copiedAt!).toISOString(),
      text: renderMemoryCopy({
        serverName: current.source.serverName,
        operationName: operationName(current.source),
        copiedAt: current.copiedAt!,
        text: current.text!,
        truncated: current.truncated,
      }),
    };
  }

  /** The choices and copies kept for one Bot, for the reset record. */
  async listDot(dotId: string) {
    const { sources } = await this.load();
    return sources.filter((entry) => entry.source.target.dotId === dotId);
  }

  /** A Bot was removed: the choices and copies of its conversations go with it. */
  async removeDot(dotId: string): Promise<void> {
    const { sources } = await this.load();
    for (const row of sources.filter((entry) => entry.source.target.dotId === dotId))
      await this.remove(row.agentId);
  }

  /** Starts the hourly re-read. Calling it twice keeps one timer. */
  start(): void {
    if (this.disposed || this.stopTimer) return;
    const every =
      this.ports.every ??
      ((task: () => void, ms: number) => {
        const timer = setInterval(task, ms);
        timer.unref?.();
        return () => clearInterval(timer);
      });
    this.stopTimer = every(() => void this.refreshDue(), MEMORY_SOURCE_TICK_MS);
  }

  /** Reads every source whose last attempt is an hour old, one at a time. */
  async refreshDue(): Promise<void> {
    if (this.disposed || this.ticking) return;
    this.ticking = true;
    try {
      const { sources } = await this.load();
      const due = sources.filter(
        (row) =>
          row.status !== "needs_review" &&
          (row.attemptedAt === null || this.now() - row.attemptedAt >= MEMORY_SOURCE_REFRESH_MS),
      );
      for (const row of due) await this.refresh(row.agentId);
    } catch (error) {
      this.ports.log?.({ err: error }, "Bot memory sources could not be read again");
    } finally {
      this.ticking = false;
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.stopTimer?.();
    this.stopTimer = null;
    this.inflight?.controller.abort();
    await this.reads.catch(() => undefined);
    await this.writes.catch(() => undefined);
  }

  private async owner(session: { authorize(): Promise<boolean> }): Promise<void> {
    if (this.disposed || !(await session.authorize()))
      throw new BotsMemorySourceError("BOT_MEMORY_SOURCE_DENIED");
  }

  private async allowed(agentId: string): Promise<boolean> {
    if (this.disposed) return false;
    return this.ports.memoryAllowed(agentId).catch(() => false);
  }

  private hostAccess(agentId: string): BotsConnectionsAccess {
    return {
      ownerId: "owner",
      callerId: CALLER,
      actor: "owner",
      authorize: () => this.allowed(agentId),
    };
  }

  private async set(
    session: { authorize(): Promise<boolean> },
    agentId: string,
    source: BotConnectionMonitorSource,
  ): Promise<void> {
    if (source.target.agentId !== agentId)
      throw new BotsMemorySourceError("BOT_MEMORY_SOURCE_INVALID");
    try {
      // The connections owner checks the seal, every grant and that the operation only reads.
      await this.ports.connections.assertOwnerReadSource(
        {
          ownerId: "owner",
          callerId: CALLER,
          actor: "owner",
          authorize: () => session.authorize(),
        },
        source,
      );
    } catch (error) {
      throw new BotsMemorySourceError(
        REVOKED.has(errorCode(error))
          ? "BOT_MEMORY_SOURCE_NOT_ELIGIBLE"
          : "BOT_MEMORY_SOURCE_UNAVAILABLE",
      );
    }
    if (this.inflight?.agentId === agentId) this.inflight.controller.abort();
    await this.mutate(async (sources) => {
      await this.owner(session);
      const others = sources.filter((row) => row.agentId !== agentId);
      if (others.length >= MEMORY_SOURCE_MAX_BOTS)
        throw new BotsMemorySourceError("BOT_MEMORY_SOURCE_LIMIT");
      return [
        ...others,
        {
          agentId,
          generation: (this.ports.newGeneration ?? randomUUID)(),
          source,
          status: "waiting",
          attemptedAt: null,
          copiedAt: null,
          truncated: false,
          text: null,
        },
      ];
    });
    await this.refresh(agentId);
  }

  private async remove(agentId: string): Promise<void> {
    if (this.inflight?.agentId === agentId) this.inflight.controller.abort();
    await this.mutate(async (sources) => sources.filter((row) => row.agentId !== agentId));
  }

  private revoke(agentId: string, generation: string): Promise<void> {
    return this.commit(agentId, generation, {
      status: "needs_review",
      text: null,
      copiedAt: null,
      truncated: false,
    });
  }

  /** One read at a time across all Bots. Removing a source never waits for this queue. */
  private refresh(agentId: string): Promise<void> {
    const next = this.reads.then(() => this.readSource(agentId));
    this.reads = next.catch(() => undefined);
    return next;
  }

  private async readSource(agentId: string): Promise<void> {
    if (this.disposed) return;
    const record = await this.find(agentId);
    if (!record || record.status === "needs_review") return;
    const { generation, source } = record;
    const attemptedAt = this.now();
    if (!(await this.allowed(agentId)))
      return this.commit(agentId, generation, { status: "memory_off", attemptedAt });
    let runId: string;
    try {
      // Recorded before the app is called; without the row nothing is read.
      runId = await this.ports.audit.startRun({
        botId: agentId,
        initiator: { kind: "memory", sourceId: source.serverName },
        action: `memory.read:${source.serverName}/${operationName(source)}`,
      });
    } catch {
      return this.commit(agentId, generation, { status: "failed", attemptedAt });
    }
    const controller = new AbortController();
    this.inflight = { agentId, controller };
    try {
      // The choice may have been removed or replaced while the row was written.
      if ((await this.find(agentId))?.generation !== generation) return;
      const result = await this.ports.connections.readOwnerSource(
        this.hostAccess(agentId),
        source,
        controller.signal,
      );
      if (result.isError) throw new Error("the connection reported an error");
      if (!(await this.allowed(agentId)))
        return await this.commit(agentId, generation, { status: "memory_off", attemptedAt });
      const copy = boundMemoryCopy(result.text);
      await this.commit(agentId, generation, {
        status: "ok",
        attemptedAt,
        copiedAt: this.now(),
        text: copy.text,
        truncated: copy.truncated || result.truncated,
      });
    } catch (error) {
      await this.ports.audit.failRun(runId, errorCode(error)).catch(() => undefined);
      if (!(await this.allowed(agentId)))
        await this.commit(agentId, generation, { status: "memory_off", attemptedAt });
      else if (REVOKED.has(errorCode(error))) await this.revoke(agentId, generation);
      else await this.commit(agentId, generation, { status: "failed", attemptedAt });
    } finally {
      this.inflight = null;
    }
  }

  private fresh(record: StoredMemorySource): boolean {
    return (
      record.text !== null &&
      record.copiedAt !== null &&
      this.now() - record.copiedAt <= MEMORY_SOURCE_STALE_MS
    );
  }

  private async view(agentId: string): Promise<BotMemorySourceView | null> {
    const record = await this.find(agentId);
    if (!record) return null;
    const off = record.status !== "needs_review" && !(await this.allowed(agentId));
    const status = off ? "memory_off" : record.status;
    return {
      agentId,
      serverName: record.source.serverName,
      operationKind: record.source.operation.kind,
      operationName: operationName(record.source),
      expiresAt: record.source.expiresAt,
      status,
      attemptedAt: record.attemptedAt,
      copiedAt: record.copiedAt,
      current: !off && record.status !== "needs_review" && this.fresh(record),
      truncated: record.truncated,
      text: record.text,
    };
  }

  private async load(): Promise<MemorySourceState> {
    if (this.state) return this.state;
    const raw = await this.ports.persistence.load();
    if (raw === null) {
      this.state ??= { version: 1, sources: [] };
      return this.state;
    }
    const parsed = MemorySourceStateSchema.safeParse(raw);
    // An unreadable file is left as it is; nothing is read or delivered from it.
    if (!parsed.success) throw new BotsMemorySourceError("BOT_MEMORY_SOURCE_UNAVAILABLE");
    this.state ??= parsed.data;
    return this.state;
  }

  private async find(agentId: string): Promise<StoredMemorySource | null> {
    return (await this.load()).sources.find((row) => row.agentId === agentId) ?? null;
  }

  private mutate(
    change: (sources: StoredMemorySource[]) => Promise<StoredMemorySource[]>,
  ): Promise<void> {
    const next = this.writes.then(async () => {
      const state = await this.load();
      const updated: MemorySourceState = {
        version: 1,
        sources: await change([...state.sources]),
      };
      await this.ports.persistence.save(updated);
      this.state = updated;
      return undefined;
    });
    this.writes = next.catch(() => undefined);
    return next;
  }

  /** Applies a read's outcome only to the choice it started with. */
  private commit(
    agentId: string,
    generation: string,
    patch: Partial<StoredMemorySource>,
  ): Promise<void> {
    const apply = (row: StoredMemorySource): StoredMemorySource =>
      row.agentId === agentId && row.generation === generation
        ? Object.assign({}, row, patch)
        : row;
    return this.mutate(async (sources) => sources.map(apply));
  }
}
