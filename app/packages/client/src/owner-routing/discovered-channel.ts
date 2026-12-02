import { OWNER_LAN_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { OwnerLanOfferSchema, type OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import {
  reportRouteTiming,
  routeNow,
  type OwnerRouteOutcome,
  type OwnerRouteTimingObserver,
} from "./timing.js";

/** Optional updates are address hints, with cancellation scoped to this subscriber. */
export type OwnerHostDiscovery = (
  onUpdate?: (hosts: unknown) => void,
  signal?: AbortSignal,
) => Promise<unknown>;

interface Candidate<T> {
  offer: OwnerConnectionOffer;
  controller: AbortController;
  timer: ReturnType<typeof setTimeout>;
  active: boolean;
  channel?: T;
}
interface SelectedChannel<T> {
  channel: T;
  offer: OwnerConnectionOffer;
}

function discoveredOffers(raw: unknown, identity: OwnerConnectionOffer): OwnerConnectionOffer[] {
  const offers: OwnerConnectionOffer[] = [];
  for (const item of Array.isArray(raw) ? raw.slice(0, 32) : []) {
    if (!item || typeof item !== "object" || item.transport !== "http") continue;
    const parsed = OwnerLanOfferSchema.safeParse({
      kind: OWNER_LAN_EMIT,
      serverId: identity.serverId,
      daemonPublicKeyB64: identity.daemonPublicKeyB64,
      endpoint: { address: item.address, port: item.port },
    });
    if (parsed.success) offers.push(parsed.data);
  }
  return offers;
}

/** Owns one bounded scan and its pinned handshakes, never owner admission. */
class DiscoveredOwnerAttempt<T extends { close(): void }> {
  private readonly discovery = new AbortController();
  private readonly candidates = new Map<string, Candidate<T>>();
  private readonly scanStarted = routeNow();
  private scanTimer?: ReturnType<typeof setTimeout>;
  private scanFinished = false;
  private scanObserved = false;
  private handshakeStarted?: number;
  private winner?: Candidate<T>;
  private finished = false;
  private resolve!: (value: SelectedChannel<T> | null) => void;
  private reject!: (error: Error) => void;

  constructor(
    private readonly identity: OwnerConnectionOffer,
    private readonly open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
    private readonly discover: OwnerHostDiscovery,
    private readonly signal: AbortSignal | undefined,
    private readonly timing: OwnerRouteTimingObserver | undefined,
  ) {}

  start(): Promise<SelectedChannel<T> | null> {
    return new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
      if (this.signal?.aborted) {
        this.cancel();
        return;
      }
      this.signal?.addEventListener("abort", this.cancel, { once: true });
      this.scanTimer = setTimeout(() => this.endScan("failure"), 6500);
      void Promise.resolve()
        .then(() =>
          this.finished ? [] : this.discover((hosts) => this.receive(hosts), this.discovery.signal),
        )
        .then(
          (hosts) => {
            if (this.finished) return undefined;
            this.observeScan("success");
            this.receive(hosts);
            this.endScan("success");
            return undefined;
          },
          (error: unknown) => this.failScan(error),
        );
    });
  }

  private readonly cancel = () => this.finish(null, new Error("OWNER_CONNECTION_CLOSED"));

  private failScan(error: unknown): void {
    if (this.finished || this.scanFinished) return;
    if (error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED") {
      this.finish(null, error);
      return;
    }
    if (
      error instanceof AggregateError &&
      error.errors.some(
        (cause: unknown) => cause instanceof Error && cause.message === "E2EE_UPDATE_REQUIRED",
      )
    ) {
      this.finish(null, new Error("E2EE_UPDATE_REQUIRED", { cause: error }));
      return;
    }
    this.endScan("failure");
  }

  private observeScan(outcome: OwnerRouteOutcome): void {
    if (this.scanObserved) return;
    this.scanObserved = true;
    reportRouteTiming(this.timing, "discovery_scan", outcome, this.scanStarted);
  }

  private endScan(outcome: OwnerRouteOutcome): void {
    if (this.finished || this.scanFinished) return;
    this.scanFinished = true;
    clearTimeout(this.scanTimer);
    this.observeScan(outcome);
    this.discovery.abort();
    this.finishIfExhausted();
  }

  private receive(hosts: unknown): void {
    if (this.finished || this.scanFinished || this.signal?.aborted) return;
    for (const offer of discoveredOffers(hosts, this.identity)) {
      if (!("kind" in offer)) continue;
      const key = `${offer.endpoint.address}:${offer.endpoint.port}`;
      if (this.candidates.has(key)) continue;
      if (this.candidates.size >= 32) break;
      this.openCandidate(key, offer);
    }
  }

  private openCandidate(key: string, offer: OwnerConnectionOffer): void {
    this.handshakeStarted ??= routeNow();
    const candidate: Candidate<T> = {
      offer,
      controller: new AbortController(),
      active: true,
      timer: setTimeout(() => {
        candidate.active = false;
        candidate.controller.abort();
        this.finishIfExhausted();
      }, 1500),
    };
    this.candidates.set(key, candidate);
    void Promise.resolve()
      .then(() => {
        if (candidate.controller.signal.aborted) throw new Error("OWNER_CONNECTION_CLOSED");
        return this.open(offer, candidate.controller.signal);
      })
      .then(
        (channel) => this.acceptCandidate(candidate, channel),
        (error: unknown) => this.rejectCandidate(candidate, error),
      );
  }

  private acceptCandidate(candidate: Candidate<T>, channel: T): void {
    clearTimeout(candidate.timer);
    candidate.active = false;
    if (this.finished || candidate.controller.signal.aborted || this.winner) {
      channel.close();
      this.finishIfExhausted();
      return;
    }
    candidate.channel = channel;
    this.winner = candidate;
    // Let same-turn mandatory upgrade denials settle before committing a winner.
    queueMicrotask(() => {
      if (this.finished) return;
      if (this.signal?.aborted) this.cancel();
      else this.finish({ channel, offer: candidate.offer });
    });
  }

  private rejectCandidate(candidate: Candidate<T>, error: unknown): void {
    clearTimeout(candidate.timer);
    candidate.active = false;
    if (this.finished || candidate.controller.signal.aborted) return;
    candidate.controller.abort();
    if (error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED") {
      this.finish(null, error);
      return;
    }
    this.finishIfExhausted();
  }

  private finishIfExhausted(): void {
    if (this.finished || !this.scanFinished || this.winner) return;
    if ([...this.candidates.values()].some((candidate) => candidate.active)) return;
    this.finish(null);
  }

  private finish(value: SelectedChannel<T> | null, error?: Error): void {
    if (this.finished) return;
    this.finished = true;
    let outcome: OwnerRouteOutcome = value ? "success" : "failure";
    if (error) outcome = this.signal?.aborted ? "cancelled" : "failure";
    this.observeScan(value ? "success" : outcome);
    if (this.handshakeStarted !== undefined)
      reportRouteTiming(this.timing, "discovered_handshake", outcome, this.handshakeStarted);
    clearTimeout(this.scanTimer);
    this.discovery.abort();
    this.signal?.removeEventListener("abort", this.cancel);
    for (const candidate of this.candidates.values()) {
      clearTimeout(candidate.timer);
      if (value && value.channel === candidate.channel) continue;
      candidate.controller.abort();
      candidate.channel?.close();
    }
    if (error) this.reject(error);
    else this.resolve(value);
  }
}

export function openDiscoveredDirectChannel<T extends { close(): void }>(
  identity: OwnerConnectionOffer,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
  discover: OwnerHostDiscovery,
  signal?: AbortSignal,
  timing?: OwnerRouteTimingObserver,
): Promise<SelectedChannel<T> | null> {
  return new DiscoveredOwnerAttempt(identity, open, discover, signal, timing).start();
}
