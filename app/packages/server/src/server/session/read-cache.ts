/**
 * A short-lived, single-flight cache for read requests whose answer is expensive to build and
 * changes slowly (saved-connection usage, legacy provider usage).
 *
 * It is owned by one `UsageSession`, i.e. one connection, so an answer is never shared with
 * another caller or another authority. Callers still run their own permission checks before
 * reading and again before publishing. An answer is reusable only for the same `key` and the
 * same `token` (for example the daemon config object), so a mutation that replaces the token
 * drops it. Failures are never stored; concurrent callers of one failing load share it.
 */
export class ReadCache<V> {
  private entry?: { key: string; token: unknown; at: number; value: V };
  private flight?: { key: string; token: unknown; promise: Promise<V> };
  private generation = 0;

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  async read(
    key: string,
    token: unknown,
    load: () => Promise<V>,
    options: { force?: boolean } = {},
  ): Promise<V> {
    if (!options.force) {
      const entry = this.entry;
      if (entry && entry.key === key && entry.token === token && this.now() - entry.at < this.ttlMs)
        return entry.value;
      const flight = this.flight;
      if (flight && flight.key === key && flight.token === token) return flight.promise;
    }
    const generation = this.generation;
    const promise = load().then((value) => {
      if (generation === this.generation) this.entry = { key, token, at: this.now(), value };
      return value;
    });
    const flight = { key, token, promise };
    this.flight = flight;
    const clear = () => {
      if (this.flight === flight) this.flight = undefined;
    };
    promise.then(clear, clear);
    return promise;
  }

  /** Drops the stored answer and ignores any answer still being built. */
  invalidate(): void {
    this.generation += 1;
    this.entry = undefined;
    this.flight = undefined;
  }
}
