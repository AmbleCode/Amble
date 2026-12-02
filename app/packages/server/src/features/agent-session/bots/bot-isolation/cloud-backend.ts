import type {
  BackendAvailability,
  BackendEnsureInput,
  BackendEnsureResult,
  BackendInstance,
  BotPlacementBackend,
} from "./types.js";

/** Raw compute operations; a later worker adapts the real runtime to this port. */
export interface BotComputeRuntimePort {
  ensure(input: BackendEnsureInput): Promise<BackendEnsureResult>;
  stop(botId: string): Promise<void>;
  reset(botId: string): Promise<BackendEnsureResult>;
  list(): Promise<readonly BackendInstance[]>;
}

/** Injected owners; each is the existing Cloud owner, not a re-implementation. */
export interface CloudBotGatePorts {
  /** True only for an account whose paid plan includes Cloud compute. Never infer from Free. */
  hasCloudEntitlement(): Promise<boolean>;
  /** Local owner's current per-computer Web Access setting. Unreadable => false. */
  isWebAccessOn(): Promise<boolean>;
  /** Remaining allowance, budget and provider admission for one more running bot. */
  hasCapacity(): Promise<boolean>;
  /** A revoked entitlement or session must not (re)provision. */
  isRevoked(): Promise<boolean>;
}

export function createCloudBackend(
  gates: CloudBotGatePorts,
  runtime: BotComputeRuntimePort,
): BotPlacementBackend {
  async function availability(): Promise<BackendAvailability> {
    // Order is part of the contract: report the most actionable reason first.
    if (await gates.isRevoked()) return { available: false, reason: "REVOKED" };
    if (!(await gates.hasCloudEntitlement())) {
      return { available: false, reason: "NO_ENTITLEMENT" };
    }
    if (!(await gates.isWebAccessOn())) return { available: false, reason: "WEB_ACCESS_OFF" };
    if (!(await gates.hasCapacity())) return { available: false, reason: "NO_CAPACITY" };
    return { available: true };
  }
  async function gated(run: () => Promise<BackendEnsureResult>): Promise<BackendEnsureResult> {
    const gate = await availability();
    if (!gate.available) return { ok: false, reason: gate.reason, detail: gate.detail };
    return run();
  }
  return {
    kind: "amble-cloud",
    availability,
    ensure: (input: BackendEnsureInput) => gated(() => runtime.ensure(input)),
    stop: (botId: string) => runtime.stop(botId),
    reset: (botId: string) => gated(() => runtime.reset(botId)),
    list: () => runtime.list(),
  };
}
