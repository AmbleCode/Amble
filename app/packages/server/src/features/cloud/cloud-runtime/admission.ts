import type { CheckpointRestoreAuthority } from "../cloud-workspace-checkpoints/index.js";

/** A cloud-only reversible admission fence. Existing tasks retain their owners. */
export class CloudRuntimeAdmission {
  private paused = false;
  private active = 0;
  private waiters = new Set<() => void>();
  private committed = false;
  private deadline: number | null | undefined;
  private limitsObservedAt = -Infinity;
  private newWorkAllowed = true;
  private authorityEpoch = 0;
  private closed = false;
  private readonly materializations = new Set<() => void>();
  constructor(private readonly now: () => number = Date.now) {}

  setRunDeadline(value: string | null): void {
    const deadline = value === null ? null : Date.parse(value);
    if (deadline !== null && !Number.isFinite(deadline))
      throw new Error("CLOUD_RUNTIME_LIMITS_INVALID");
    if (
      deadline !== this.deadline ||
      this.now() - this.limitsObservedAt >= 30000 ||
      (deadline !== null && this.now() >= deadline)
    )
      this.retireMaterializations();
    this.deadline = deadline;
    this.limitsObservedAt = this.now();
  }

  setNewWorkAllowed(value: boolean): void {
    if (!value || value !== this.newWorkAllowed) this.retireMaterializations();
    this.newWorkAllowed = value;
  }

  private retireMaterializations(): void {
    this.authorityEpoch++;
    for (const retire of Array.from(this.materializations)) retire();
  }

  /** Internal VM work uses the real lifecycle owner before workspace health exists. */
  acquireMaterializationAuthority(): CheckpointRestoreAuthority {
    this.assertNewWork();
    const epoch = this.authorityEpoch;
    const release = this.enter();
    const controller = new AbortController();
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      if (timer) clearTimeout(timer);
      this.materializations.delete(dispose);
      controller.abort();
      release();
    };
    this.materializations.add(dispose);
    // A lease cannot outlive the trusted policy observation from which it issued.
    const expires = Math.min(this.limitsObservedAt + 30000, this.deadline ?? Infinity);
    timer = setTimeout(dispose, Math.max(0, expires - this.now()));
    timer.unref?.();
    return {
      signal: controller.signal,
      dispose,
      current: () => {
        if (disposed || epoch !== this.authorityEpoch || controller.signal.aborted) return false;
        if (this.now() >= expires) {
          dispose();
          return false;
        }
        try {
          this.assertNewWork();
          return true;
        } catch {
          dispose();
          return false;
        }
      },
    };
  }

  close(): void {
    this.closed = true;
    this.paused = true;
    this.retireMaterializations();
  }

  assertNewWork(): void {
    this.assertAccepting();
    if (this.deadline === undefined) throw new Error("CLOUD_RUNTIME_NOT_READY");
    if (!this.newWorkAllowed) throw new Error("CLOUD_RUNTIME_EXECUTION_DISABLED");
    if (this.now() - this.limitsObservedAt >= 30000) throw new Error("CLOUD_RUNTIME_LIMITS_STALE");
    if (this.deadline !== null && this.now() >= this.deadline)
      throw new Error("CLOUD_RUNTIME_DEADLINE_REACHED");
  }

  assertAccepting(): void {
    if (this.closed) throw new Error("CLOUD_RUNTIME_CLOSED");
    if (this.paused) throw new Error("CLOUD_RUNTIME_QUIESCING");
  }

  enter(): () => void {
    this.assertAccepting();
    this.active++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active--;
      if (this.active === 0) for (const notify of this.waiters) notify();
    };
  }

  /** Restore only from a successful durable receipt for this exact VM boot. */
  restoreQuiesced(): void {
    if (this.active !== 0 || (this.paused && !this.committed))
      throw new Error("CLOUD_RUNTIME_RESTORE_BUSY");
    this.paused = true;
    this.retireMaterializations();
    this.committed = true;
  }

  async quiesce<T>(input: {
    allowActiveTasks: boolean;
    signal: AbortSignal;
    inspect(): Promise<{ activeTasks: number; trustworthy: boolean }>;
    flush(): Promise<T>;
    stopActive(): Promise<void>;
  }): Promise<T> {
    if (this.paused) throw new Error("CLOUD_RUNTIME_QUIESCING");
    this.paused = true;
    // Abort leases and release their admission holds synchronously. A held path
    // lookup may finish later, but its old proof can never mutate after retirement.
    this.retireMaterializations();
    let committed = false;
    try {
      if (this.active > 0)
        await new Promise<void>((resolve, reject) => {
          const done = () => {
            cleanup();
            resolve();
          };
          const abort = () => {
            cleanup();
            reject(new Error("CLOUD_RUNTIME_CANCELED"));
          };
          const cleanup = () => {
            this.waiters.delete(done);
            input.signal.removeEventListener("abort", abort);
          };
          this.waiters.add(done);
          input.signal.addEventListener("abort", abort, { once: true });
          if (input.signal.aborted) abort();
        });
      if (input.signal.aborted) throw new Error("CLOUD_RUNTIME_CANCELED");
      const work = await input.inspect();
      if (!work.trustworthy || !Number.isSafeInteger(work.activeTasks) || work.activeTasks < 0) {
        throw new Error("CLOUD_RUNTIME_WORKLOAD_UNKNOWN");
      }
      if (work.activeTasks && !input.allowActiveTasks)
        throw new Error("CLOUD_RUNTIME_ACTIVE_TASKS");
      if (work.activeTasks) await input.stopActive();
      const final = await input.inspect();
      if (!final.trustworthy || final.activeTasks !== 0 || input.signal.aborted) {
        throw new Error("CLOUD_RUNTIME_WORKLOAD_UNKNOWN");
      }
      const result = await input.flush();
      if (input.signal.aborted) throw new Error("CLOUD_RUNTIME_CANCELED");
      committed = true;
      this.committed = true;
      return result;
    } finally {
      // A successful quiesce stays fenced until this VM is stopped/restarted.
      // An unsuccessful attempt must not strand a usable development computer.
      if (!committed) this.paused = false;
    }
  }

  get quiesced(): boolean {
    return this.committed;
  }
  get state(): "open" | "tentative" | "quiesced" {
    if (this.committed) return "quiesced";
    if (this.paused) return "tentative";
    return "open";
  }
}
