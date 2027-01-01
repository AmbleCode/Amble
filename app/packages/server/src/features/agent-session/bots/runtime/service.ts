import { randomUUID } from "node:crypto";
import {
  BotNotifyRequestSchema,
  BotPauseRequestSchema,
  BotRuntimeRequestSchema,
  type BotNotifyLevel,
  type BotNotifyLevels,
  type BotPauses,
  type BotRuntimeResult,
  type BotRuntimeOperationKind,
  type BotRuntimeRequest,
} from "@getpaseo/protocol/bot-runtime";
import {
  BotsRuntimeError,
  BotsRuntimeFenceSchema,
  BotsRuntimeStateSchema,
  type BotsRuntimeAccess,
  type BotRuntimeCleanup,
  type BotsRuntimeLease,
  type BotsRuntimePorts,
  type BotsRuntimeState,
} from "./contracts.js";

interface OwnerState {
  value: BotsRuntimeState;
  durability: BotRuntimeResult["durability"];
  cleanup: Map<string, BotRuntimeCleanup>;
}
interface ActiveLease {
  ownerId: string;
  id: string;
  kind: BotRuntimeOperationKind;
  controller: AbortController;
}
const empty = (): BotsRuntimeState => ({
  version: 1,
  paused: false,
  revision: 0,
  updatedAt: 0,
  requestId: null,
  agents: [],
});

/** Durable host authority. No provider, tool, timer or inference starts at construction. */
export class BotsRuntimeService {
  private readonly states = new Map<string, OwnerState>();
  private readonly loads = new Map<string, Promise<OwnerState>>();
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly leases = new Set<ActiveLease>();
  private disposed = false;
  constructor(private readonly ports: BotsRuntimePorts) {}

  private serial<T>(ownerId: string, operation: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(ownerId) ?? Promise.resolve()).then(operation);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(ownerId, tail);
    void tail.then(() => {
      if (this.tails.get(ownerId) === tail) this.tails.delete(ownerId);
      return undefined;
    });
    return result;
  }
  private async load(ownerId: string): Promise<OwnerState> {
    const existing = this.states.get(ownerId);
    if (existing) return existing;
    const pending = this.loads.get(ownerId);
    if (pending) return pending;
    const result = (async () => {
      try {
        const stored = await this.ports.persistence.load(ownerId);
        let value = BotsRuntimeStateSchema.parse(stored ?? empty());
        const savedFence = await this.ports.persistence.loadFence(ownerId);
        if (savedFence !== null) {
          const fence = BotsRuntimeFenceSchema.parse(savedFence);
          if (fence.revision > value.revision) value = { ...value, ...fence, paused: true };
          else if (fence.revision === value.revision && !value.paused)
            throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
        }
        const state: OwnerState = { value, durability: "confirmed", cleanup: new Map() };
        this.states.set(ownerId, state);
        return state;
      } catch {
        throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
      }
    })();
    this.loads.set(ownerId, result);
    try {
      return await result;
    } finally {
      this.loads.delete(ownerId);
    }
  }
  private async authorize(access: BotsRuntimeAccess | null, signal?: AbortSignal) {
    if (
      this.disposed ||
      !access ||
      access.actor !== "owner" ||
      !access.ownerId ||
      access.ownerId.length > 512 ||
      !(await access.authorize())
    )
      throw new BotsRuntimeError("BOT_RUNTIME_DENIED");
    if (signal?.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
    return access;
  }
  private result(state: OwnerState): BotRuntimeResult {
    return {
      paused: state.value.paused,
      revision: state.value.revision,
      updatedAt: state.value.updatedAt,
      durability: state.durability,
      cleanup: [...state.cleanup.values()].map((row) => ({
        id: row.id,
        kind: row.kind,
        outcome: row.outcome,
      })),
    };
  }

  private rememberCleanup(state: OwnerState, row: BotRuntimeCleanup) {
    if (state.cleanup.has(row.id) || state.cleanup.size < 2047) state.cleanup.set(row.id, row);
    else
      state.cleanup.set("runtime-cleanup", {
        id: "runtime-cleanup",
        kind: "turn",
        outcome: "failed",
      });
  }
  private stopLeases(ownerId: string, state: OwnerState) {
    for (const [id, row] of state.cleanup)
      if (row.outcome === "stopped" || row.outcome === "not_current") state.cleanup.delete(id);
    for (const lease of this.leases)
      if (lease.ownerId === ownerId) {
        this.rememberCleanup(state, { id: lease.id, kind: lease.kind, outcome: "stopping" });
        lease.controller.abort(new BotsRuntimeError("BOT_RUNTIME_PAUSED"));
      }
  }
  private async stopActive(ownerId: string, state: OwnerState) {
    try {
      const operations = (await this.ports.activeOperations?.(ownerId)) ?? [];
      for (const operation of operations) {
        // Prefixes are assigned by host composition, not public request arguments.
        if (!/^[A-Za-z0-9_.:-]{1,160}$/.test(operation.id))
          throw new BotsRuntimeError("BOT_RUNTIME_INVALID");
        const row: BotRuntimeCleanup = {
          id: operation.id,
          kind: operation.kind,
          outcome: "stopping",
        };
        this.rememberCleanup(state, row);
        void Promise.resolve()
          .then(() => operation.stop())
          .then(
            (outcome) => {
              row.outcome = outcome;
              return undefined;
            },
            () => {
              row.outcome = "failed";
            },
          );
      }
    } catch {
      this.rememberCleanup(state, {
        id: "runtime-cleanup",
        kind: "turn",
        outcome: "failed",
      });
    }
  }

  private async enroll(
    current: BotsRuntimeAccess,
    state: OwnerState,
    request: Extract<BotRuntimeRequest, { action: "enroll_agent" }>,
    signal?: AbortSignal,
  ): Promise<BotRuntimeResult> {
    if (!(await current.authorizeAgent?.(request.agentId)))
      throw new BotsRuntimeError("BOT_RUNTIME_DENIED");
    const existing = state.value.agents.find((row) => row.agentId === request.agentId);
    if (existing && existing.dotId !== request.dotId)
      throw new BotsRuntimeError("BOT_RUNTIME_CONFLICT");
    let next = state.value;
    if (!existing) {
      // A caller's Bot id never overrides what this computer already knows about the conversation.
      const recorded = await this.ports.recordedDotIds?.(current.ownerId, request.agentId);
      if (recorded?.length && !recorded.includes(request.dotId))
        throw new BotsRuntimeError("BOT_RUNTIME_CONFLICT");
      if (state.value.agents.length >= 2048) throw new BotsRuntimeError("BOT_RUNTIME_LIMIT");
      next = {
        ...state.value,
        agents: [...state.value.agents, { agentId: request.agentId, dotId: request.dotId }],
      };
    }
    await this.authorize(current, signal);
    if (!(await current.authorizeAgent?.(request.agentId)))
      throw new BotsRuntimeError("BOT_RUNTIME_DENIED");
    state.value = next;
    try {
      await this.ports.persistence.save(current.ownerId, state.value);
    } catch {
      state.durability = "unconfirmed";
      throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    }
    state.durability = "confirmed";
    await this.authorize(current, signal);
    return this.result(state);
  }

  async execute(
    access: BotsRuntimeAccess | null,
    raw: unknown,
    signal?: AbortSignal,
  ): Promise<BotRuntimeResult> {
    const current = await this.authorize(access, signal);
    const parsed = BotRuntimeRequestSchema.safeParse(raw);
    if (!parsed.success) throw new BotsRuntimeError("BOT_RUNTIME_INVALID");
    return this.serial(current.ownerId, async () => {
      await this.authorize(current, signal);
      const state = await this.load(current.ownerId);
      const request = parsed.data;
      if (request.action === "status") {
        await this.authorize(current, signal);
        return this.result(state);
      }
      if (request.action === "enroll_agent") {
        return this.enroll(current, state, request, signal);
      }
      const sameRequest = request.requestId === state.value.requestId;
      if (sameRequest && request.paused !== state.value.paused)
        throw new BotsRuntimeError("BOT_RUNTIME_CONFLICT");
      if (!sameRequest && request.expectedRevision !== state.value.revision)
        throw new BotsRuntimeError("BOT_RUNTIME_CONFLICT");
      if (sameRequest && state.durability === "confirmed") return this.result(state);
      if (state.value.revision >= Number.MAX_SAFE_INTEGER - 1)
        throw new BotsRuntimeError("BOT_RUNTIME_LIMIT");
      await this.authorize(current, signal);
      const next: BotsRuntimeState = sameRequest
        ? state.value
        : {
            version: 1,
            paused: request.paused,
            revision: state.value.revision + 1,
            updatedAt: (this.ports.now ?? Date.now)(),
            requestId: request.requestId,
            agents: state.value.agents,
          };
      // Publish the inhibition before any await. Resume becomes effective only
      // after its higher revision is durably written.
      if (request.paused) {
        state.value = next;
        state.durability = "unconfirmed";
        this.stopLeases(current.ownerId, state);
      }
      try {
        if (request.paused) {
          await this.ports.persistence.fence(current.ownerId, {
            version: 1,
            revision: next.revision,
            updatedAt: next.updatedAt,
            requestId: next.requestId!,
          });
          state.durability = "confirmed";
        }
        await this.ports.persistence.save(current.ownerId, next);
        state.value = next;
        state.durability = "confirmed";
      } catch (error) {
        if (request.paused) {
          // A durable pause fence is sufficient even if its materialized state
          // write failed. A failed fence leaves the published pause unconfirmed.
          if (state.durability !== "confirmed") state.durability = "unconfirmed";
        } else {
          // Resume takes effect only after its higher revision is durably
          // written. Returning the pre-resume snapshot would report a write
          // that never landed.
          state.durability = "unconfirmed";
          throw error instanceof BotsRuntimeError
            ? error
            : new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
        }
      }
      if (request.paused) await this.stopActive(current.ownerId, state);
      await this.authorize(current);
      return this.result(state);
    });
  }

  /** Lists the paused Bots, or pauses or resumes one. The Owner only. */
  async executePause(
    access: BotsRuntimeAccess | null,
    raw: unknown,
    signal?: AbortSignal,
  ): Promise<BotPauses> {
    await this.authorize(access, signal);
    const parsed = BotPauseRequestSchema.safeParse(raw);
    if (!parsed.success) throw new BotsRuntimeError("BOT_RUNTIME_INVALID");
    const store = this.ports.botPauses;
    if (!store) throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    const request = parsed.data;
    let paused: string[];
    let until: Record<string, number>;
    try {
      paused =
        request.action === "set_bot_paused"
          ? await store.set(request.dotId, request.paused, request.until)
          : await store.list();
      until = await store.ends();
    } catch {
      throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    }
    await this.authorize(access, signal);
    return { type: "bot_pauses", paused, until };
  }

  /** Lists the Bots' notification levels, or sets one. The Owner only. */
  async executeNotify(
    access: BotsRuntimeAccess | null,
    raw: unknown,
    signal?: AbortSignal,
  ): Promise<BotNotifyLevels> {
    await this.authorize(access, signal);
    const parsed = BotNotifyRequestSchema.safeParse(raw);
    if (!parsed.success) throw new BotsRuntimeError("BOT_RUNTIME_INVALID");
    const store = this.ports.botNotify;
    if (!store) throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    const request = parsed.data;
    let levels: BotNotifyLevels["levels"];
    try {
      levels =
        request.action === "set_bot_notify_level"
          ? await store.set(request.dotId, request.level)
          : await store.list();
    } catch {
      throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    }
    await this.authorize(access, signal);
    return { type: "bot_notify_levels", levels };
  }

  /** The quietest level of the Bot this conversation belongs to; "all" for any other chat. */
  async agentNotifyLevel(agentId: string, ownerId = "owner"): Promise<BotNotifyLevel> {
    const rows = await this.ports.botNotify?.list();
    if (!rows?.length) return "all";
    const dotIds = await this.agentDotIds(agentId, ownerId);
    const levels = rows.filter((row) => dotIds.includes(row.dotId)).map((row) => row.level);
    if (levels.includes("none")) return "none";
    return levels[0] ?? "all";
  }

  private async agentDotIds(agentId: string, ownerId: string): Promise<readonly string[]> {
    const enrolled = await this.enrolledDotId(agentId, ownerId);
    if (enrolled) return [enrolled];
    return (await this.ports.recordedDotIds?.(ownerId, agentId)) ?? [];
  }

  /**
   * True when the Bot this conversation belongs to is paused. Holds automatic work only: the
   * person's own messages are not affected.
   */
  async isAgentPaused(agentId: string, ownerId = "owner"): Promise<boolean> {
    const paused = await this.ports.botPauses?.list();
    if (!paused?.length) return false;
    const dotIds = await this.agentDotIds(agentId, ownerId);
    return dotIds.some((dotId) => paused.includes(dotId));
  }

  async assertAgentAllowed(agentId: string, ownerId = "owner"): Promise<void> {
    if (this.disposed) throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    if (!(await this.isBotAgent(agentId, ownerId))) return;
    await this.assertOwnerRunning(ownerId);
  }

  async isBotAgent(agentId: string, ownerId = "owner"): Promise<boolean> {
    const state = await this.load(ownerId);
    return (
      state.value.agents.some((row) => row.agentId === agentId) ||
      this.ports.isBotAgent(ownerId, agentId)
    );
  }

  /** The Bot this conversation was enrolled as on this computer; null when it never was. */
  async enrolledDotId(agentId: string, ownerId = "owner"): Promise<string | null> {
    const state = await this.load(ownerId);
    return state.value.agents.find((row) => row.agentId === agentId)?.dotId ?? null;
  }

  enrollAgent(
    access: BotsRuntimeAccess,
    agentId: string,
    dotId: string,
  ): Promise<BotRuntimeResult> {
    return this.execute(access, { action: "enroll_agent", agentId, dotId });
  }

  /** Trusted mapped owners use this before a Bot conversation exists. */
  async assertOwnerRunning(ownerId = "owner"): Promise<void> {
    if (this.disposed) throw new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE");
    const state = await this.load(ownerId);
    if (state.value.paused || state.durability !== "confirmed")
      throw new BotsRuntimeError("BOT_RUNTIME_PAUSED");
  }

  /** The conversations this computer enrolled as a Bot's. */
  async enrollments(ownerId = "owner"): Promise<Array<{ agentId: string; dotId: string }>> {
    const state = await this.load(ownerId);
    return state.value.agents.map(({ agentId, dotId }) => ({ agentId, dotId }));
  }

  async beginAgentOperation(
    agentId: string,
    kind: BotRuntimeOperationKind,
    signal?: AbortSignal,
    ownerId = "owner",
  ): Promise<BotsRuntimeLease> {
    await this.assertAgentAllowed(agentId, ownerId);
    const bot = await this.isBotAgent(agentId, ownerId);
    const revision = (await this.load(ownerId)).value.revision;
    const controller = new AbortController();
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const lease: ActiveLease = {
      ownerId,
      kind,
      id: (this.ports.newId ?? randomUUID)(),
      controller,
    };
    if (combined.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
    if (bot) {
      if (this.leases.size >= 1024) throw new BotsRuntimeError("BOT_RUNTIME_LIMIT");
      this.leases.add(lease);
      // The membership await must not let pause slip between admission and
      // registration. Recheck after registration so a pause always sees it.
      try {
        await this.assertAgentAllowed(agentId, ownerId);
      } catch (error) {
        this.leases.delete(lease);
        controller.abort();
        throw error;
      }
    }
    let released = false;
    return {
      signal: combined,
      revision,
      assertCurrent: async () => {
        if (released || combined.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
        await this.assertAgentAllowed(agentId, ownerId);
        if (bot && (await this.load(ownerId)).value.revision !== revision)
          throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
        if (released || combined.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
      },
      release: (outcome = "stopped") => {
        released = true;
        this.leases.delete(lease);
        const row = this.states.get(ownerId)?.cleanup.get(lease.id);
        if (row?.outcome === "stopping") row.outcome = outcome;
      },
    };
  }
  /** Trusted mapped workflow admission before its canonical agent exists. */
  async beginOwnerOperation(
    ownerId: string,
    kind: BotRuntimeOperationKind,
    signal?: AbortSignal,
  ): Promise<BotsRuntimeLease> {
    await this.assertOwnerRunning(ownerId);
    const revision = (await this.load(ownerId)).value.revision;
    if (signal?.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
    if (this.leases.size >= 1024) throw new BotsRuntimeError("BOT_RUNTIME_LIMIT");
    const lease: ActiveLease = {
      ownerId,
      kind,
      id: (this.ports.newId ?? randomUUID)(),
      controller: new AbortController(),
    };
    const combined = signal
      ? AbortSignal.any([signal, lease.controller.signal])
      : lease.controller.signal;
    this.leases.add(lease);
    try {
      await this.assertOwnerRunning(ownerId);
    } catch (error) {
      this.leases.delete(lease);
      lease.controller.abort();
      throw error;
    }
    let released = false;
    return {
      signal: combined,
      revision,
      assertCurrent: async () => {
        if (released || combined.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
        await this.assertOwnerRunning(ownerId);
        if ((await this.load(ownerId)).value.revision !== revision)
          throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
        if (released || combined.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
      },
      release: (outcome = "stopped") => {
        released = true;
        this.leases.delete(lease);
        const row = this.states.get(ownerId)?.cleanup.get(lease.id);
        if (row?.outcome === "stopping") row.outcome = outcome;
      },
    };
  }
  dispose() {
    this.disposed = true;
    for (const lease of this.leases)
      lease.controller.abort(new BotsRuntimeError("BOT_RUNTIME_UNAVAILABLE"));
    this.leases.clear();
  }
}
