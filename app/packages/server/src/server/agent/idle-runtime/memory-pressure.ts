import { freemem, totalmem } from "node:os";

export interface HostMemorySnapshot {
  availableBytes: number;
  totalBytes: number;
}

export const IDLE_RUNTIME_RELEASE_MS = 60 * 60_000;
export const MEMORY_PRESSURE_IDLE_MS = 5 * 60_000;
const PRESSURE_DURATION_MS = 2 * 60_000;
const MAX_SAMPLE_GAP_MS = 90_000;
const PRESSURE_FREE_RATIO = 0.15;
const RECOVERY_FREE_RATIO = 0.2;

function validMemory(memory: HostMemorySnapshot | null): memory is HostMemorySnapshot {
  return (
    memory !== null &&
    Number.isFinite(memory.availableBytes) &&
    Number.isFinite(memory.totalBytes) &&
    memory.totalBytes > 0 &&
    memory.availableBytes >= 0 &&
    memory.availableBytes <= memory.totalBytes
  );
}

/** Host-only policy. Shortens inactivity, never the provider's safety checks. */
export class IdleRuntimeMemoryPressure {
  private lowSince: number | undefined;
  private lastSampleAt: number | undefined;
  private underPressure = false;

  constructor(
    private readonly readMemory: () => HostMemorySnapshot | null = () => ({
      availableBytes: freemem(),
      totalBytes: totalmem(),
    }),
    private readonly now: () => number = () => performance.now(),
  ) {}

  minimumIdleMs(): number {
    const at = this.now();
    let memory: HostMemorySnapshot | null;
    try {
      memory = this.readMemory();
    } catch {
      memory = null;
    }
    if (!Number.isFinite(at) || !validMemory(memory)) {
      this.reset();
      return IDLE_RUNTIME_RELEASE_MS;
    }
    if (
      this.lastSampleAt !== undefined &&
      (at < this.lastSampleAt || at - this.lastSampleAt > MAX_SAMPLE_GAP_MS)
    ) {
      this.reset();
    }
    this.lastSampleAt = at;
    const freeRatio = memory.availableBytes / memory.totalBytes;
    if (freeRatio >= RECOVERY_FREE_RATIO) {
      this.lowSince = undefined;
      this.underPressure = false;
    } else if (freeRatio < PRESSURE_FREE_RATIO) {
      this.lowSince ??= at;
      if (at - this.lowSince >= PRESSURE_DURATION_MS) this.underPressure = true;
    } else if (!this.underPressure) {
      this.lowSince = undefined;
    }
    return this.underPressure ? MEMORY_PRESSURE_IDLE_MS : IDLE_RUNTIME_RELEASE_MS;
  }

  private reset(): void {
    this.lowSince = undefined;
    this.lastSampleAt = undefined;
    this.underPressure = false;
  }
}
