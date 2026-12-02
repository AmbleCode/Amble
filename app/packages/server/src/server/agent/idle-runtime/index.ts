import { IDLE_RUNTIME_RELEASE_MS } from "./memory-pressure.js";

export { storedHistorySession } from "./stored-history-session.js";
export {
  IDLE_RUNTIME_RELEASE_MS,
  IdleRuntimeMemoryPressure,
  MEMORY_PRESSURE_IDLE_MS,
  type HostMemorySnapshot,
} from "./memory-pressure.js";

/** Monotonic host activity, independent of sidebar metadata and history reads. */
export class IdleRuntimeActivity {
  private readonly activity = new Map<string, { at: number; revision: number }>();
  private revision = 0;

  constructor(private readonly now: () => number = () => performance.now()) {}

  touch(agentId: string): void {
    this.activity.set(agentId, { at: this.now(), revision: ++this.revision });
  }

  forget(agentId: string): void {
    this.activity.delete(agentId);
  }

  due(agentId: string, minimumIdleMs = IDLE_RUNTIME_RELEASE_MS): number | undefined {
    const entry = this.activity.get(agentId);
    return entry && this.now() - entry.at >= minimumIdleMs ? entry.revision : undefined;
  }
}
