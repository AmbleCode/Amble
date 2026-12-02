export interface LockObservation {
  locked: boolean;
  observedAt: number;
}

export interface LockObservationSnapshot {
  locked: boolean;
  observedAt: number | null;
}

/**
 * Bounded, in-memory store of the host's last observed OS lock state. The source
 * is injected (the desktop reports transitions), so this is testable without the
 * real OS. An absent, stale, or future-dated observation reads as "not locked":
 * the gate only restricts a host that is positively known to be locked, so an
 * unobservable host must stay usable.
 */
export class BoundedLockObservation {
  private current: LockObservation | null = null;

  constructor(
    private readonly now: () => number,
    private readonly maxAgeMs: number,
  ) {}

  observe(input: { locked: boolean; observedAt?: number }): void {
    const observedAt = input.observedAt ?? this.now();
    this.current = { locked: input.locked, observedAt };
  }

  snapshot(): LockObservationSnapshot {
    if (!this.current) return { locked: false, observedAt: null };
    const age = this.now() - this.current.observedAt;
    if (age < 0 || age > this.maxAgeMs) {
      this.current = null;
      return { locked: false, observedAt: null };
    }
    return { locked: this.current.locked, observedAt: this.current.observedAt };
  }
}
