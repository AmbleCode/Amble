import { sanitizeBotEnv } from "./env.js";
import {
  DEFAULT_EGRESS_POLICY,
  type BackendEnsureResult,
  type BotPlacement,
  type IsolatedBackendKind,
  type PlacementFallback,
  type PlacementFallbackReason,
  type PlacementRequest,
  type PlacementResult,
  type BotPlacementBackend,
} from "./types.js";

export interface BotPlacementPorts {
  /**
   * Current `chordsBotsOnOwnComputer` value. Undefined or an unreadable setting means the
   * default (on); it is read on every start so a change affects the next start only.
   */
  readIsolationPreference(): Promise<boolean | undefined>;
  /** Ordered preference, most isolated first. Missing kinds are simply not offered. */
  isolatedBackends: readonly BotPlacementBackend[];
  /** Always last unless a bot with isolated data cannot reach its computer (see `place`). */
  hostBackend: BotPlacementBackend;
  now(): number;
  /** Extra variable names a bot shell may receive beyond the sanitized defaults. */
  extraEnvAllowList?: readonly string[];
  /**
   * Called when a bot lands on the host although the owner prefers isolation (the isolated
   * backends were tried and failed or were unavailable). `hadIsolatedData` is true when the bot
   * already has files on an isolated computer that the host workspace will not see. The caller
   * decides how to tell the owner; a throwing callback never affects placement.
   */
  onHostFallback?(info: {
    botId: string;
    fallbacks: readonly PlacementFallback[];
    hadIsolatedData: boolean;
  }): void;
}

export type PlacementControlResult =
  | { ok: true; placement: BotPlacement }
  | { ok: false; code: "NOT_PLACED" | "BUSY" | "BACKEND_ERROR"; detail?: string };

interface TrackedPlacement {
  placement: BotPlacement;
  backend: BotPlacementBackend;
  busy: boolean;
  lastActiveAt: number;
}

/** Availability reasons that mean the owner's authority to run there has ended. */
const AUTHORITY_ENDED: ReadonlySet<PlacementFallbackReason> = new Set([
  "REVOKED",
  "NO_ENTITLEMENT",
]);

export interface BotPlacementService {
  ensure(request: PlacementRequest): Promise<PlacementResult>;
  /** Owner stop. Refuses a busy bot unless `force`. Volume is kept. */
  stop(botId: string, options?: { force?: boolean }): Promise<PlacementControlResult>;
  /** Recreate the runtime, keeping the volume. Refuses a busy bot unless `force`. */
  reset(botId: string, options?: { force?: boolean }): Promise<PlacementControlResult>;
  list(): readonly BotPlacement[];
  /** Bots whose isolated computer could not be confirmed stopped after authority ended. */
  quarantined(): readonly string[];
  /** The agent manager reports task start/finish so idle suspend never interrupts work. */
  setBusy(botId: string, busy: boolean): void;
  /**
   * Suspend isolated bots idle for at least `idleMs`, and retry any stop that could not be
   * confirmed after authority ended. Returns the suspended bot ids.
   */
  suspendIdle(idleMs: number): Promise<readonly string[]>;
  /**
   * Authority ended (entitlement/Web Access/session). Stops even a busy bot. Returns the ids
   * confirmed stopped; a bot whose stop failed is quarantined and retried by `suspendIdle`.
   */
  revoke(kind: IsolatedBackendKind): Promise<readonly string[]>;
  /** Adopt isolated instances that survived a host restart. */
  reconcile(): Promise<readonly string[]>;
}

export function createBotPlacementService(ports: BotPlacementPorts): BotPlacementService {
  const tracked = new Map<string, TrackedPlacement>();
  const inflight = new Map<string, Promise<PlacementResult>>();
  /** Bots that were ended by revoke but whose runtime could not be confirmed stopped. */
  const quarantine = new Map<string, BotPlacementBackend>();
  /** Bots known to have files on an isolated computer (placed there, or found by reconcile). */
  const isolatedHistory = new Set<string>();
  /** Per-bot queue: ensure, stop, reset, suspend and revoke never overlap for one bot. */
  const locks = new Map<string, Promise<unknown>>();

  function withLock<T>(botId: string, action: () => Promise<T>): Promise<T> {
    const previous = locks.get(botId) ?? Promise.resolve();
    const run = previous.then(action);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    locks.set(botId, tail);
    void tail.then(() => {
      if (locks.get(botId) === tail) locks.delete(botId);
      return undefined;
    });
    return run;
  }

  function track(placement: BotPlacement, backend: BotPlacementBackend): void {
    if (placement.isolated) isolatedHistory.add(placement.botId);
    tracked.set(placement.botId, {
      placement,
      backend,
      busy: false,
      lastActiveAt: ports.now(),
    });
  }

  function toPlacement(
    request: PlacementRequest,
    backend: BotPlacementBackend,
    result: Extract<BackendEnsureResult, { ok: true }>,
    fallbacks: readonly PlacementFallback[],
  ): BotPlacement {
    return {
      botId: request.botId,
      backend: backend.kind,
      isolated: backend.kind !== "host",
      instanceId: result.instance.instanceId,
      workspaceId: result.workspaceId,
      endpoint: result.instance.endpoint,
      fallbacks,
      reused: false,
    };
  }

  async function readPreference(): Promise<boolean> {
    try {
      return (await ports.readIsolationPreference()) ?? true;
    } catch {
      return true;
    }
  }

  async function tryIsolated(
    backend: BotPlacementBackend,
    request: PlacementRequest,
  ): Promise<BackendEnsureResult> {
    try {
      const availability = await backend.availability();
      if (!availability.available) {
        return { ok: false, reason: availability.reason, detail: availability.detail };
      }
      return await backend.ensure({
        botId: request.botId,
        hostWorkspaceHint: request.hostWorkspaceHint,
        egress: request.egress ?? DEFAULT_EGRESS_POLICY,
        env: sanitizeBotEnv(request.env, ports.extraEnvAllowList),
      });
    } catch (error) {
      return {
        ok: false,
        reason: "BACKEND_ERROR",
        detail: error instanceof Error ? error.message : "unknown error",
      };
    }
  }

  function notifyHostFallback(
    botId: string,
    fallbacks: readonly PlacementFallback[],
    hadIsolatedData: boolean,
  ): void {
    // A switch that is off is a choice, not a fallback worth announcing.
    if (!fallbacks.some((entry) => entry.reason !== "SWITCH_OFF")) return;
    try {
      ports.onHostFallback?.({ botId, fallbacks, hadIsolatedData });
    } catch {
      // Reporting must never decide where a bot runs.
    }
  }

  async function place(request: PlacementRequest): Promise<PlacementResult> {
    const fallbacks: PlacementFallback[] = [];
    const wantsIsolation = await readPreference();
    for (const backend of ports.isolatedBackends) {
      if (backend.kind === "host") continue;
      if (!wantsIsolation) {
        fallbacks.push({ backend: backend.kind, reason: "SWITCH_OFF" });
        continue;
      }
      const result = await tryIsolated(backend, request);
      if (result.ok) {
        const placement = toPlacement(request, backend, result, fallbacks);
        track(placement, backend);
        return { ok: true, placement };
      }
      fallbacks.push({ backend: backend.kind, reason: result.reason, detail: result.detail });
    }
    const hadIsolatedData = isolatedHistory.has(request.botId);
    // The host workspace does not contain the bot's isolated files, so a transient error on a
    // bot that has them must not quietly move it there. Policy reasons (no plan, Web Access
    // off, no capacity) and an off switch still fall back to the host.
    if (
      wantsIsolation &&
      hadIsolatedData &&
      fallbacks.some((entry) => entry.reason === "BACKEND_ERROR")
    ) {
      return {
        ok: false,
        code: "ISOLATED_UNAVAILABLE",
        detail: fallbacks.find((entry) => entry.reason === "BACKEND_ERROR")?.detail,
        fallbacks,
      };
    }
    try {
      const result = await ports.hostBackend.ensure({
        botId: request.botId,
        hostWorkspaceHint: request.hostWorkspaceHint,
        egress: request.egress ?? DEFAULT_EGRESS_POLICY,
        env: sanitizeBotEnv(request.env, ports.extraEnvAllowList),
      });
      if (!result.ok) {
        return { ok: false, code: "HOST_PROVISION_FAILED", detail: result.detail, fallbacks };
      }
      const placement = toPlacement(request, ports.hostBackend, result, fallbacks);
      track(placement, ports.hostBackend);
      notifyHostFallback(request.botId, fallbacks, hadIsolatedData);
      return { ok: true, placement };
    } catch (error) {
      return {
        ok: false,
        code: "HOST_PROVISION_FAILED",
        detail: error instanceof Error ? error.message : "unknown error",
        fallbacks,
      };
    }
  }

  /** Stop and forget one entry, only if it is still the one tracked for that bot. */
  async function stopEntry(entry: TrackedPlacement): Promise<void> {
    await entry.backend.stop(entry.placement.botId);
    if (tracked.get(entry.placement.botId) === entry) tracked.delete(entry.placement.botId);
  }

  /** Stop for ended authority. A failed stop is quarantined, never reported as stopped. */
  async function stopForRevoke(entry: TrackedPlacement): Promise<boolean> {
    try {
      await stopEntry(entry);
      quarantine.delete(entry.placement.botId);
      return true;
    } catch {
      if (tracked.get(entry.placement.botId) === entry) tracked.delete(entry.placement.botId);
      quarantine.set(entry.placement.botId, entry.backend);
      return false;
    }
  }

  async function authorityEnded(backend: BotPlacementBackend): Promise<boolean> {
    try {
      const availability = await backend.availability();
      return !availability.available && AUTHORITY_ENDED.has(availability.reason);
    } catch {
      // Unknown is not revoked: do not stop work because a gate could not be read.
      return false;
    }
  }

  async function retryQuarantine(): Promise<void> {
    for (const [botId, backend] of quarantine) {
      await withLock(botId, async () => {
        if (quarantine.get(botId) !== backend) return;
        try {
          await backend.stop(botId);
          quarantine.delete(botId);
        } catch {
          // Still unconfirmed; the next sweep retries.
        }
      });
    }
  }

  async function ensureLocked(request: PlacementRequest): Promise<PlacementResult> {
    // A running isolated bot is never moved: the setting only affects the next start. A host
    // record is not a running computer, so it is re-placed and may now land on an isolated one.
    // The exception is ended authority: a lapsed plan or revoked session must not keep a
    // running computer in use just because it was already placed.
    const existing = tracked.get(request.botId);
    if (existing?.placement.isolated) {
      if (!(await authorityEnded(existing.backend))) {
        existing.lastActiveAt = ports.now();
        return { ok: true, placement: { ...existing.placement, reused: true } };
      }
      await stopForRevoke(existing);
    }
    // A computer whose stop was never confirmed gets another attempt before any new start.
    const stuck = quarantine.get(request.botId);
    if (stuck) {
      try {
        await stuck.stop(request.botId);
        quarantine.delete(request.botId);
      } catch {
        // Still unconfirmed. Authority has ended for it, so placement continues elsewhere.
      }
    }
    return place(request);
  }

  function ensure(request: PlacementRequest): Promise<PlacementResult> {
    const pending = inflight.get(request.botId);
    if (pending) return pending;
    const run = withLock(request.botId, () => ensureLocked(request)).finally(() => {
      inflight.delete(request.botId);
    });
    inflight.set(request.botId, run);
    return run;
  }

  function control(
    botId: string,
    options: { force?: boolean } | undefined,
    action: (entry: TrackedPlacement) => Promise<PlacementControlResult>,
  ): Promise<PlacementControlResult> {
    return withLock(botId, async () => {
      const entry = tracked.get(botId);
      if (!entry) return { ok: false, code: "NOT_PLACED" } as const;
      if (entry.busy && !options?.force) return { ok: false, code: "BUSY" } as const;
      try {
        return await action(entry);
      } catch (error) {
        return {
          ok: false,
          code: "BACKEND_ERROR",
          detail: error instanceof Error ? error.message : "unknown error",
        } as const;
      }
    });
  }

  return {
    ensure,
    stop(botId, options) {
      return control(botId, options, async (entry) => {
        await stopEntry(entry);
        return { ok: true, placement: entry.placement };
      });
    },
    reset(botId, options) {
      return control(botId, options, async (entry) => {
        const result = await entry.backend.reset(botId);
        if (!result.ok) return { ok: false, code: "BACKEND_ERROR", detail: result.detail };
        const placement: BotPlacement = {
          ...entry.placement,
          instanceId: result.instance.instanceId,
          endpoint: result.instance.endpoint,
          reused: false,
        };
        tracked.set(botId, { ...entry, placement, lastActiveAt: ports.now() });
        return { ok: true, placement };
      });
    },
    list() {
      return [...tracked.values()].map((entry) => entry.placement);
    },
    quarantined() {
      return [...quarantine.keys()];
    },
    setBusy(botId, busy) {
      const entry = tracked.get(botId);
      if (!entry) return;
      entry.busy = busy;
      entry.lastActiveAt = ports.now();
    },
    async suspendIdle(idleMs) {
      await retryQuarantine();
      const suspended: string[] = [];
      for (const entry of tracked.values()) {
        if (!entry.placement.isolated) continue;
        const botId = entry.placement.botId;
        await withLock(botId, async () => {
          // State may have changed while this waited behind another operation.
          if (tracked.get(botId) !== entry || entry.busy) return;
          if (ports.now() - entry.lastActiveAt < idleMs) return;
          try {
            await stopEntry(entry);
            suspended.push(botId);
          } catch {
            // Leave it tracked; the next sweep retries.
          }
        });
      }
      return suspended;
    },
    async revoke(kind) {
      const stopped: string[] = [];
      for (const entry of tracked.values()) {
        if (entry.placement.backend !== kind) continue;
        const botId = entry.placement.botId;
        await withLock(botId, async () => {
          if (tracked.get(botId) !== entry) return;
          if (await stopForRevoke(entry)) stopped.push(botId);
        });
      }
      return stopped;
    },
    async reconcile() {
      const adopted: string[] = [];
      for (const backend of ports.isolatedBackends) {
        if (backend.kind === "host") continue;
        let instances: Awaited<ReturnType<BotPlacementBackend["list"]>>;
        try {
          instances = await backend.list();
        } catch {
          continue;
        }
        for (const instance of instances) {
          // A stopped computer still holds the bot's files.
          isolatedHistory.add(instance.botId);
          if (instance.state !== "running" || tracked.has(instance.botId)) continue;
          // Authority already ended for this one; the sweep is still trying to confirm it stopped.
          if (quarantine.has(instance.botId)) continue;
          track(
            {
              botId: instance.botId,
              backend: backend.kind,
              isolated: true,
              instanceId: instance.instanceId,
              endpoint: instance.endpoint,
              fallbacks: [],
              reused: false,
            },
            backend,
          );
          adopted.push(instance.botId);
        }
      }
      return adopted;
    },
  };
}
