import {
  ManagedVoiceInstallSchema,
  isManagedVoiceUsageCurrent,
  managedVoiceUnavailable,
  type ManagedVoiceCapability,
  type ManagedVoiceLease,
  type ManagedVoiceUsage,
} from "@getpaseo/protocol/managed-voice";
import {
  isManagedVoiceDailyCurrent,
  type ManagedVoiceDaily,
} from "@getpaseo/protocol/managed-voice-daily";

interface Service {
  status(
    token: string,
    signal: AbortSignal,
  ): Promise<{ usage: ManagedVoiceUsage; daily: ManagedVoiceDaily | null }>;
  transcribe(
    token: string,
    wav: Buffer,
    options: { language?: string; prompt?: string },
    signal: AbortSignal,
  ): Promise<{ text: string; usage: ManagedVoiceUsage; daily: ManagedVoiceDaily | null }>;
}
interface Active {
  ownerId: string;
  lease: ManagedVoiceLease;
  deadline: number;
}
export function createManagedVoiceRuntime(deps: {
  service: Service | null;
  now?: () => number;
  monotonic?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const mono = deps.monotonic ?? (() => performance.now());
  let active: Active | null = null;
  let dailyAllowance: ManagedVoiceDaily | null = null;
  let capability: ManagedVoiceCapability = managedVoiceUnavailable(
    deps.service ? "VOICE_AUTH_REQUIRED" : "VOICE_SETUP_REQUIRED",
  );
  let pending: { id: string; abort: AbortController } | null = null;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingRefresh: Promise<void> | null = null;
  const demands = new Set<symbol>();
  let revision = 0;
  const jobs = new Map<AbortController, Active>();
  const listeners = new Set<() => void>();
  const retireListeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const valid = (value: Active) =>
    isManagedVoiceUsageCurrent(value.lease, now()) && mono() < value.deadline;
  function retire(code: "VOICE_AUTH_REQUIRED" | "VOICE_UNAVAILABLE" = "VOICE_AUTH_REQUIRED") {
    active = null;
    demands.clear();
    dailyAllowance = null;
    revision++;
    if (timer) clearTimeout(timer);
    timer = null;
    for (const job of jobs.keys()) job.abort();
    capability = managedVoiceUnavailable(code);
    for (const listener of retireListeners) listener();
    emit();
  }
  function status(): ManagedVoiceCapability {
    if (active && !valid(active)) retire();
    return capability;
  }
  function allowed() {
    if (status().usage?.allowed !== true) return false;
    // The finite daily cap gates capture even when the v1 paid allowance is "unbounded".
    if (!dailyAllowance || !isManagedVoiceDailyCurrent(dailyAllowance, now())) return true;
    return dailyAllowance.allowed;
  }
  function apply(
    usage: ManagedVoiceUsage,
    value: Active,
    nextDaily: ManagedVoiceDaily | null = null,
  ) {
    if (usage.tier === "guest") {
      retire("VOICE_UNAVAILABLE");
      return;
    }
    const tier = usage.tier;
    if (active !== value || !valid(value) || !isManagedVoiceUsageCurrent(usage, now())) return;
    // The finite daily allowance is optional; a daemon on an older service omits it.
    dailyAllowance = nextDaily && isManagedVoiceDailyCurrent(nextDaily, now()) ? nextDaily : null;
    const previous = capability.usage;
    if (usage.tier === "free" && previous?.tier === "free" && usage.resetAt === previous.resetAt) {
      const remainingMs = Math.min(usage.remainingMs!, previous.remainingMs!);
      usage = { ...usage, remainingMs, allowed: remainingMs > 0 };
    }
    // A status response can shorten authority, never extend the issued credential.
    const expiresAt = new Date(
      Math.min(Date.parse(value.lease.expiresAt), Date.parse(usage.expiresAt)),
    ).toISOString();
    value.deadline = Math.min(value.deadline, mono() + Date.parse(expiresAt) - now());
    value.lease = { ...value.lease, ...usage, tier, expiresAt };
    capability = {
      version: 1,
      usage: { ...usage, expiresAt },
      code: usage.allowed ? "ready" : "VOICE_QUOTA_EXHAUSTED",
    };
    emit();
  }
  function schedule() {
    if (timer) clearTimeout(timer);
    if (!active || closed) return;
    timer = setTimeout(
      () => {
        timer = null;
        void refresh();
      },
      Math.max(
        1,
        Math.min(
          demands.size > 0 || jobs.size > 0 ? 15_000 : Infinity,
          Date.parse(active.lease.expiresAt) - now(),
          active.deadline - mono(),
        ),
      ),
    );
    timer.unref?.();
  }
  function refresh(): Promise<void> {
    if (pendingRefresh) return pendingRefresh;
    const value = active;
    const service = deps.service;
    if (!value || !service || closed) return Promise.resolve();
    if (!valid(value)) {
      retire();
      return Promise.resolve();
    }
    const abort = new AbortController();
    jobs.set(abort, value);
    const before = revision;
    const work = (async () => {
      // Initialize the shared promise before a transport can fail synchronously.
      await Promise.resolve();
      try {
        if (abort.signal.aborted || active !== value || !valid(value)) return undefined;
        const { usage, daily } = await service.status(value.lease.token, abort.signal);
        if (!abort.signal.aborted && active === value && before === revision)
          apply(usage, value, daily);
      } catch {
        if (active === value && !abort.signal.aborted) retire("VOICE_UNAVAILABLE");
      } finally {
        jobs.delete(abort);
        // Refreshes coalesce while this promise is owned; no successor starts yet.
        pendingRefresh = null;
        schedule();
      }
      return undefined;
    })();
    pendingRefresh = work;
    return work;
  }
  return {
    status,
    allowed,
    daily(): ManagedVoiceDaily | null {
      if (active && !valid(active)) retire();
      return dailyAllowance;
    },
    async prepare() {
      // Idle display is cached, but the first source validates authority before input.
      await refresh();
      return allowed();
    },
    trackDemand() {
      const key = Symbol();
      demands.add(key);
      schedule();
      return () => {
        if (demands.delete(key)) schedule();
      };
    },
    onChange(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onRetire(listener: () => void) {
      retireListeners.add(listener);
      return () => {
        retireListeners.delete(listener);
      };
    },
    async install(raw: unknown, lifetime: AbortSignal) {
      const parsed = ManagedVoiceInstallSchema.safeParse(raw);
      if (!parsed.success || !isManagedVoiceUsageCurrent(parsed.data.lease, now()))
        throw new Error("VOICE_REQUEST_INVALID");
      if (!deps.service || closed) throw new Error("VOICE_SETUP_REQUIRED");
      pending?.abort.abort();
      const candidate = { id: parsed.data.lease.leaseId, abort: new AbortController() };
      pending = candidate;
      const abort = () => candidate.abort.abort();
      lifetime.addEventListener("abort", abort, { once: true });
      try {
        if (lifetime.aborted) throw new Error("VOICE_CANCELLED");
        const { usage, daily } = await deps.service.status(
          parsed.data.lease.token,
          candidate.abort.signal,
        );
        if (
          closed ||
          pending !== candidate ||
          candidate.abort.signal.aborted ||
          !isManagedVoiceUsageCurrent(usage, now()) ||
          usage.tier === "guest"
        )
          throw new Error("VOICE_UNAVAILABLE");
        if (
          active &&
          (active.ownerId !== parsed.data.ownerId ||
            active.lease.hostId !== parsed.data.lease.hostId)
        )
          retire();
        active = {
          ...parsed.data,
          deadline: mono() + Date.parse(parsed.data.lease.expiresAt) - now(),
        };
        revision++;
        apply(usage, active, daily);
        schedule();
        return status();
      } finally {
        if (pending === candidate) pending = null;
        lifetime.removeEventListener("abort", abort);
        candidate.abort.abort();
      }
    },
    clear(leaseId: string) {
      if (pending?.id === leaseId) {
        pending.abort.abort();
        pending = null;
      }
      for (const [job, value] of jobs) if (value.lease.leaseId === leaseId) job.abort();
      if (active?.lease.leaseId === leaseId) retire();
      return status();
    },
    async transcribe(
      wav: Buffer,
      options: { language?: string; prompt?: string },
      signal: AbortSignal,
    ) {
      if (!allowed() || !active || !deps.service)
        throw new Error(
          capability.code === "VOICE_QUOTA_EXHAUSTED" ? capability.code : "VOICE_AUTH_REQUIRED",
        );
      const value = active;
      const ownerId = value.ownerId;
      const abort = new AbortController();
      const cancel = () => abort.abort();
      signal.addEventListener("abort", cancel, { once: true });
      jobs.set(abort, value);
      revision++;
      schedule();
      try {
        if (signal.aborted) throw new Error("VOICE_CANCELLED");
        const result = await deps.service.transcribe(value.lease.token, wav, options, abort.signal);
        if (
          abort.signal.aborted ||
          active?.ownerId !== ownerId ||
          !valid(value) ||
          !isManagedVoiceUsageCurrent(result.usage, now()) ||
          result.usage.tier === "guest"
        )
          throw new Error("VOICE_CANCELLED");
        revision++;
        // Publish exhaustion after the STT owner emits the final authorized transcript.
        return {
          text: result.text,
          publishUsage: () => {
            if (active?.ownerId === ownerId) {
              const target = active;
              apply({ ...result.usage, expiresAt: target.lease.expiresAt }, target, result.daily);
            }
          },
        };
      } catch (error) {
        if (!abort.signal.aborted && active?.ownerId === ownerId) void refresh();
        // Errors cross into speech listeners; never retain credential-bearing causes.
        // eslint-disable-next-line preserve-caught-error
        throw new Error(
          error instanceof Error && /^VOICE_[A-Z_]+$/.test(error.message)
            ? error.message
            : "VOICE_UNAVAILABLE",
        );
      } finally {
        signal.removeEventListener("abort", cancel);
        jobs.delete(abort);
        schedule();
      }
    },
    close() {
      closed = true;
      pending?.abort.abort();
      pending = null;
      retire();
      listeners.clear();
      retireListeners.clear();
    },
  };
}
// Older injected runtimes retain their existing admission and polling behavior.
export type ManagedVoiceRuntime = Omit<
  ReturnType<typeof createManagedVoiceRuntime>,
  "prepare" | "trackDemand"
> &
  Partial<Pick<ReturnType<typeof createManagedVoiceRuntime>, "prepare" | "trackDemand">>;
