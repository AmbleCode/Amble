import { randomUUID } from "node:crypto";

/**
 * What a stream shows. Only a host without a paid plan names one: a Free host may spend its
 * small monthly allowance on `preview` and nothing else. Paid hosts send no surface, so their
 * request is the one every backend already understands. Whole desktop and app streams never
 * name a surface, so the account service refuses them for Free.
 */
export type RemoteTimeSurface = "preview";

export interface RemoteTimeClient {
  request(
    streamId: string,
    action: "reserve" | "close",
    sequence: number,
    surface?: RemoteTimeSurface,
  ): Promise<unknown>;
}
export interface RemoteTimeReservation {
  allowed(): boolean;
  release(): void;
}

/** `unavailable` is an explicit startup policy 401/403, not failed discovery. */
export type RemoteTimeDeployment = "legacy" | "ready" | "unavailable";

/** Transport failure is retryable only inside an existing prepaid deadline. */
export class RemoteTimeUnavailable extends Error {
  constructor() {
    super("PREVIEW_PAID_REQUIRED");
  }
}

function grantDuration(raw: unknown, started: number, current: number): number {
  const grant = raw as { validForMs?: unknown } | null;
  if (
    !grant ||
    typeof grant.validForMs !== "number" ||
    !Number.isFinite(grant.validForMs) ||
    grant.validForMs <= 0 ||
    grant.validForMs > 20_000 ||
    started + grant.validForMs <= current
  )
    throw new Error("PREVIEW_PAID_REQUIRED");
  return grant.validForMs;
}

/** Missing backend capability retains the previous policy, including its gates. */
export function createRemoteAccessTime(
  deployment: RemoteTimeDeployment,
  dependencies: ConstructorParameters<typeof RemoteAccessTime>[0],
): RemoteAccessTime | undefined {
  if (deployment === "legacy") return;
  return new RemoteAccessTime({
    ...dependencies,
    client:
      deployment === "ready"
        ? dependencies.client
        : {
            request: async () => {
              throw new Error("PREVIEW_PAID_REQUIRED");
            },
          },
  });
}

/**
 * Short prepaid viewing windows; no response can revive an expired session. Every metered
 * (relayed) view reserves against the account service, which applies the plan's monthly
 * hours. The host never decides plan or allowance locally.
 */
export class RemoteAccessTime {
  private readonly releases = new Set<() => void>();
  private closed = false;
  constructor(
    private readonly dependencies: {
      client: RemoteTimeClient;
      /** Changes on sign-out/account/host replacement, but not token refresh. */
      identity(): string | null;
      now?: () => number;
    },
  ) {}

  async open(
    signal: AbortSignal,
    expired: () => void,
    viewing: () => boolean = () => true,
    surface?: RemoteTimeSurface,
  ): Promise<RemoteTimeReservation> {
    const now = this.dependencies.now ?? performance.now.bind(performance);
    const identity = this.dependencies.identity();
    let streamId = randomUUID();
    let sequence = 0;
    let active = true;
    let reserved = false;
    let deadline = 0;
    let cutoff: ReturnType<typeof setTimeout> | undefined;
    let renewal: ReturnType<typeof setTimeout> | undefined;
    const sameIdentity = () => identity === this.dependencies.identity();
    const release = () => {
      if (!active) return;
      active = false;
      clearTimeout(cutoff);
      clearTimeout(renewal);
      signal.removeEventListener("abort", release);
      this.releases.delete(release);
      // A late reserve cannot reopen the closed server-side stream.
      if (reserved)
        void this.dependencies.client
          .request(streamId, "close", sequence, surface)
          .catch(() => {});
    };
    const end = () => {
      if (!active) return;
      release();
      expired();
    };
    const allowed = () =>
      active && !signal.aborted && sameIdentity() && viewing() && now() < deadline;
    const renew = async (initial: boolean) => {
      const started = now();
      const wasLive = initial || allowed();
      if (!wasLive) throw new Error("PREVIEW_PAID_REQUIRED");
      reserved = true;
      const raw = await this.dependencies.client.request(streamId, "reserve", sequence, surface);
      if (
        !active ||
        !wasLive ||
        (!initial && now() >= deadline) ||
        !sameIdentity() ||
        signal.aborted
      )
        throw new Error("PREVIEW_PAID_REQUIRED");
      if (!initial && (raw as { denied?: unknown } | null)?.denied === "exhausted") return;
      const validForMs = grantDuration(raw, started, now());
      sequence++;
      deadline = started + validForMs;
      clearTimeout(cutoff);
      cutoff = setTimeout(end, Math.max(0, deadline - now()));
      cutoff.unref();
      // Keep the hard cutoff armed while renewal is in flight or fails.
      renewal = setTimeout(attemptRenewal, Math.max(1, deadline - now() - 2000));
      renewal.unref();
    };
    const retryOrEnd = (error: unknown) => {
      if (!(error instanceof RemoteTimeUnavailable) || !allowed()) return end();
      // No extra time is invented: the original hard cutoff stays armed.
      renewal = setTimeout(attemptRenewal, Math.max(1, Math.min(500, deadline - now())));
      renewal.unref();
    };
    const attemptRenewal = () => {
      void renew(false).catch(retryOrEnd);
    };
    if (this.closed || signal.aborted) throw new Error("PREVIEW_PAID_REQUIRED");
    this.releases.add(release);
    signal.addEventListener("abort", release, { once: true });
    try {
      await renew(true);
      return { allowed, release };
    } catch {
      release();
      throw new Error("PREVIEW_PAID_REQUIRED");
    }
  }

  close(): void {
    this.closed = true;
    for (const release of this.releases) release();
  }
}
