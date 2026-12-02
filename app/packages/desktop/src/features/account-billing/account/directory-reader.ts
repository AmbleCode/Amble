import {
  HostDirectoryEntriesSchema,
  type HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
import type { HostDirectoryTransport } from "../../../integrations/supabase/index.js";
import type { HostBindingAuthorization } from "./host-binding.js";
import { ACCOUNT_LEASE_MS } from "./lease-bounds.js";

interface Dependencies {
  authorization(): HostBindingAuthorization | null;
  service: Pick<HostDirectoryTransport, "list"> | null;
  /** The operator kill switch is set; report it honestly instead of a config error. */
  disabled?: boolean;
  now?: () => number;
  monotonicNow?: () => number;
}
interface Generation {
  userId: string;
  generation: number;
  identitySignal: AbortSignal;
  abort: AbortController;
  detach(): void;
  rows: Array<{ entry: HostDirectoryStatus["entries"][number]; wall: number; monotonic: number }>;
  phase: "idle" | "loading" | "available" | "unavailable";
  retryAt: number;
  failures: number;
  clockWall: number;
  clockMonotonic: number;
  running?: Promise<HostDirectoryStatus>;
}
/** How far ahead of this machine's clock the service's clock may run before a read is refused. */
const MAX_CLOCK_SKEW_MS = 5 * 60_000;
const unavailable = (): HostDirectoryStatus => ({
  phase: "unavailable",
  userId: null,
  code: "ACCOUNT_ACCESS_UNAVAILABLE",
  entries: [],
});

/** Main-only bounded metadata cache. This owner has no pairing or admission writer. */
export function createHostDirectoryReader(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  const monotonic = deps.monotonicNow ?? (() => performance.now());
  let generation: Generation | null = null;
  let closed = false;
  function readClock(value: Generation) {
    const mono = monotonic();
    // Repeated service reads must not give an unchanged expiry extra life after
    // wall-clock rollback, including rows absent from an intervening response.
    value.clockWall = Math.max(now(), value.clockWall + Math.max(0, mono - value.clockMonotonic));
    value.clockMonotonic = mono;
    return { wall: value.clockWall, mono };
  }
  function retire(value: Generation | null) {
    if (!value) return;
    if (generation === value) generation = null;
    value.detach();
    value.abort.abort();
    value.rows = [];
  }
  function synchronize(): Generation | null {
    if (closed || !deps.service) {
      retire(generation);
      return null;
    }
    const auth = deps.authorization();
    if (!auth || auth.signal.aborted || auth.expiresAt <= now()) {
      retire(generation);
      return null;
    }
    if (
      !generation ||
      generation.userId !== auth.userId ||
      generation.generation !== auth.generation ||
      generation.identitySignal !== auth.signal
    ) {
      retire(generation);
      const value: Generation = {
        userId: auth.userId,
        generation: auth.generation,
        identitySignal: auth.signal,
        abort: new AbortController(),
        detach: () => {},
        rows: [],
        phase: "idle",
        retryAt: 0,
        failures: 0,
        clockWall: now(),
        clockMonotonic: monotonic(),
      };
      const abort = () => retire(value);
      auth.signal.addEventListener("abort", abort, { once: true });
      value.detach = () => auth.signal.removeEventListener("abort", abort);
      generation = value;
    }
    return generation;
  }
  function status(): HostDirectoryStatus {
    const value = synchronize();
    if (closed) return unavailable();
    if (!deps.service)
      return deps.disabled
        ? unavailable()
        : {
            phase: "unconfigured",
            userId: null,
            code: "ACCOUNT_ACCESS_SETUP_REQUIRED",
            entries: [],
          };
    if (!value)
      return { phase: "signed-out", userId: null, code: "ACCOUNT_AUTH_REQUIRED", entries: [] };
    const { wall, mono } = readClock(value);
    value.rows = value.rows.filter((row) => row.wall > wall && row.monotonic > mono);
    return {
      phase: value.phase,
      userId: value.userId,
      code: value.phase === "unavailable" ? "ACCOUNT_ACCESS_UNAVAILABLE" : null,
      entries: value.rows.map(({ entry }) => ({
        offer: { ...entry.offer },
        expiresAt: entry.expiresAt,
      })),
    };
  }
  async function run(value: Generation): Promise<HostDirectoryStatus> {
    const abort = new AbortController();
    const cancel = () => abort.abort();
    value.abort.signal.addEventListener("abort", cancel, { once: true });
    let rejectAbort!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const onAbort = () => rejectAbort(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
    abort.signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(cancel, 15_000);
    timer.unref?.();
    value.phase = "loading";
    try {
      const auth = deps.authorization();
      if (!auth || synchronize() !== value || value.abort.signal.aborted)
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      const raw = await Promise.race([
        Promise.resolve().then(() => {
          if (abort.signal.aborted || synchronize() !== value)
            throw new Error("ACCOUNT_AUTH_REQUIRED");
          return deps.service!.list(auth.accessToken, abort.signal);
        }),
        stopped,
      ]);
      if (abort.signal.aborted || synchronize() !== value) return status();
      const result = HostDirectoryEntriesSchema.safeParse(raw);
      const { wall, mono } = readClock(value);
      // The service issues leases of at most 90 seconds by its own clock. A local clock
      // running behind it makes fresh leases look longer than that, and rejecting the read
      // hid every computer on the account. Tolerate a bounded skew by clamping to the local
      // 90-second bound, so no row outlives it here. A lease beyond the tolerance is still
      // an extended or malformed response and is rejected whole.
      if (
        !result.success ||
        result.data.entries.some(
          (entry) => Date.parse(entry.expiresAt) > wall + ACCOUNT_LEASE_MS + MAX_CLOCK_SKEW_MS,
        )
      )
        throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      const ceiling = wall + ACCOUNT_LEASE_MS;
      value.rows = result.data.entries
        .map(({ offer, expiresAt }) => ({
          offer,
          expiresAt: Date.parse(expiresAt) > ceiling ? new Date(ceiling).toISOString() : expiresAt,
        }))
        .filter((entry) => Date.parse(entry.expiresAt) > wall)
        .map(({ offer, expiresAt }) => ({
          entry: { offer: { ...offer }, expiresAt },
          wall: Date.parse(expiresAt),
          monotonic: mono + Date.parse(expiresAt) - wall,
        }));
      value.phase = "available";
      value.failures = 0;
      // Coalesce the watcher and visible picker without hiding newly published
      // computers behind a 15-second successful-result cache.
      value.retryAt = monotonic() + 1_000;
    } catch {
      if (synchronize() === value) {
        value.phase = "unavailable";
        value.failures = Math.min(5, value.failures + 1);
        value.retryAt = monotonic() + Math.min(120_000, 15_000 * 2 ** (value.failures - 1));
        // A failed read preserves only the same account's unexpired metadata.
        status();
      }
    } finally {
      clearTimeout(timer);
      value.abort.signal.removeEventListener("abort", cancel);
      abort.signal.removeEventListener("abort", onAbort);
      abort.abort();
    }
    return status();
  }
  function refresh(): Promise<HostDirectoryStatus> {
    const value = synchronize();
    if (!value) return Promise.resolve(status());
    if (value.running) return value.running;
    if (monotonic() < value.retryAt) return Promise.resolve(status());
    const operation = run(value);
    value.running = operation;
    void operation.finally(() => {
      if (value.running === operation) value.running = undefined;
    });
    return operation;
  }
  return {
    status,
    refresh,
    close() {
      closed = true;
      retire(generation);
    },
  };
}
export type HostDirectoryReader = ReturnType<typeof createHostDirectoryReader>;
