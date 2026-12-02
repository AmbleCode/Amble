import type { BotComputeRuntimePort } from "./cloud-backend.js";
import type {
  BackendAvailability,
  BackendEnsureInput,
  BackendEnsureResult,
  BotPlacementBackend,
} from "./types.js";

export interface ContainerProbePort {
  /** True when a usable container runtime is present and running. */
  isRuntimeAvailable(): Promise<boolean>;
  /** True when the host can afford one more container (CPU/memory evidence). */
  hasHeadroom(): Promise<boolean>;
}

/**
 * Local container backend. The runtime adapter must bind to loopback only and
 * require a per-bot token; this module defines the port, not the Docker calls.
 */
export function createContainerBackend(
  probe: ContainerProbePort,
  runtime: BotComputeRuntimePort,
): BotPlacementBackend {
  async function availability(): Promise<BackendAvailability> {
    if (!(await probe.isRuntimeAvailable())) return { available: false, reason: "NO_RUNTIME" };
    if (!(await probe.hasHeadroom())) return { available: false, reason: "NO_CAPACITY" };
    return { available: true };
  }
  async function gated(run: () => Promise<BackendEnsureResult>): Promise<BackendEnsureResult> {
    const gate = await availability();
    if (!gate.available) return { ok: false, reason: gate.reason, detail: gate.detail };
    return run();
  }
  return {
    kind: "local-container",
    availability,
    ensure: (input: BackendEnsureInput) => gated(() => runtime.ensure(input)),
    stop: (botId: string) => runtime.stop(botId),
    reset: (botId: string) => gated(() => runtime.reset(botId)),
    list: () => runtime.list(),
  };
}
