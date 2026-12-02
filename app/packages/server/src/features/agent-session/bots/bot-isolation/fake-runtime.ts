import type { BotComputeRuntimePort } from "./cloud-backend.js";
import type { BackendEnsureInput, BackendEnsureResult, BackendInstance } from "./types.js";

export interface FakeRuntime extends BotComputeRuntimePort {
  readonly calls: string[];
  /** Bot ids whose persistent volume exists; survives stop and reset. */
  readonly volumes: Set<string>;
  readonly lastInput: Map<string, BackendEnsureInput>;
  failNext(detail: string): void;
}

/** In-memory runtime for tests and local development. */
export function createFakeRuntime(label: string): FakeRuntime {
  const instances = new Map<string, BackendInstance>();
  const calls: string[] = [];
  const volumes = new Set<string>();
  const lastInput = new Map<string, BackendEnsureInput>();
  let failure: string | null = null;

  function start(input: BackendEnsureInput): BackendEnsureResult {
    if (failure !== null) {
      const detail = failure;
      failure = null;
      return { ok: false, reason: "BACKEND_ERROR", detail };
    }
    volumes.add(input.botId);
    lastInput.set(input.botId, input);
    const instance: BackendInstance = {
      botId: input.botId,
      instanceId: `${label}-${input.botId}`,
      state: "running",
      endpoint: `http://127.0.0.1/${label}/${input.botId}`,
    };
    instances.set(input.botId, instance);
    return { ok: true, instance };
  }
  return {
    calls,
    volumes,
    lastInput,
    failNext(detail: string): void {
      failure = detail;
    },
    async ensure(input: BackendEnsureInput): Promise<BackendEnsureResult> {
      calls.push(`ensure:${input.botId}`);
      return start(input);
    },
    async stop(botId: string): Promise<void> {
      calls.push(`stop:${botId}`);
      instances.delete(botId);
    },
    async reset(botId: string): Promise<BackendEnsureResult> {
      calls.push(`reset:${botId}`);
      const input = lastInput.get(botId);
      if (!input) return { ok: false, reason: "NO_RUNTIME", detail: "unknown bot" };
      instances.delete(botId);
      return start(input);
    },
    async list(): Promise<readonly BackendInstance[]> {
      return [...instances.values()];
    },
  };
}
