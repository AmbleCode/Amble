// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit):
// ios/Conduit/Cards/FloatingLiveCardController.swift and
// ios/ConduitTests/RichCardTests+Floating.swift.
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import {
  FLOATING_CARD_CORNERS,
  FloatingLiveCardThrottle,
  isFloatEligible,
  isUrgentLiveCardChange,
  liveCardIdentity,
  type FloatingCardCorner,
} from "./model";
import type { FloatingLiveCardOverlayState } from "./protocol";

export interface FloatingLiveCardSource {
  serverId: string;
  agentId: string;
}

export interface FloatingLiveCardInput {
  result: GenerativeResult;
  source: FloatingLiveCardSource;
}

export interface FloatingLiveCardState {
  identity: string;
  result: GenerativeResult;
  source: FloatingLiveCardSource;
}

export interface FloatingLiveCardSnapshot {
  active: FloatingLiveCardState | null;
  paused: boolean;
  expanded: boolean;
  corner: FloatingCardCorner;
  revision: number;
  dueAt: number | null;
}

const sameSource = (a: FloatingLiveCardSource, b: FloatingLiveCardSource) =>
  a.serverId === b.serverId && a.agentId === b.agentId;
const sameResult = (a: GenerativeResult, b: GenerativeResult) =>
  JSON.stringify(a) === JSON.stringify(b);
const cloneSource = (source: FloatingLiveCardSource): FloatingLiveCardSource => ({
  serverId: source.serverId,
  agentId: source.agentId,
});

export class FloatingLiveCardController {
  private active: FloatingLiveCardState | null = null;
  private paused = false;
  private expanded = false;
  private corner: FloatingCardCorner = "bottomTrailing";
  private revision = 0;
  private pendingWhilePaused: GenerativeResult | null = null;
  private dueAt: number | null = null;
  private readonly throttle: FloatingLiveCardThrottle;
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();
  private snapshot: FloatingLiveCardSnapshot | null = null;

  constructor(options: { now?: () => number; throttleInterval?: number } = {}) {
    this.now = options.now ?? (() => Date.now());
    this.throttle = new FloatingLiveCardThrottle(options.throttleInterval);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): FloatingLiveCardSnapshot => {
    if (!this.snapshot) {
      this.snapshot = {
        active: this.active,
        paused: this.paused,
        expanded: this.expanded,
        corner: this.corner,
        revision: this.revision,
        dueAt: this.dueAt,
      };
    }
    return this.snapshot;
  };

  private changed(render: boolean): void {
    if (render) this.revision += 1;
    this.snapshot = null;
    for (const listener of Array.from(this.listeners)) listener();
  }

  float(input: FloatingLiveCardInput, now: number = this.now()): boolean {
    if (!isFloatEligible(input.result)) return false;
    this.throttle.reset();
    this.active = {
      identity: liveCardIdentity(input.result),
      result: input.result,
      source: cloneSource(input.source),
    };
    this.paused = false;
    this.pendingWhilePaused = null;
    this.dueAt = null;
    this.throttle.offer(now, true);
    this.changed(true);
    return true;
  }

  toggleFloat(input: FloatingLiveCardInput, now: number = this.now()): boolean {
    if (!isFloatEligible(input.result)) return false;
    if (this.isFloating(input)) {
      this.dismiss();
      return false;
    }
    return this.float(input, now);
  }

  isFloating(input: FloatingLiveCardInput): boolean {
    if (!isFloatEligible(input.result) || !this.active) return false;
    return (
      sameSource(this.active.source, input.source) &&
      this.active.identity === liveCardIdentity(input.result)
    );
  }

  updateIfMatching(
    source: FloatingLiveCardSource,
    result: GenerativeResult,
    now: number = this.now(),
  ): boolean {
    if (!this.active) return false;
    if (!sameSource(this.active.source, source)) return false;
    if (!isFloatEligible(result)) return false;
    if (liveCardIdentity(result) !== this.active.identity) return false;
    const reference = this.paused
      ? (this.pendingWhilePaused ?? this.active.result)
      : this.active.result;
    if (sameResult(reference, result)) return false;
    if (this.paused) {
      this.pendingWhilePaused = result;
      return true;
    }
    const previous = this.active.result;
    this.active = { ...this.active, result };
    const urgent = isUrgentLiveCardChange(previous, result);
    const decision = this.throttle.offer(now, urgent);
    if (decision.kind === "now") {
      this.dueAt = null;
      this.changed(true);
    } else {
      this.dueAt = decision.at;
      this.changed(false);
    }
    return true;
  }

  setPaused(paused: boolean, now: number = this.now()): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.throttle.offer(now, true);
    this.dueAt = null;
    if (!paused && this.pendingWhilePaused && this.active) {
      this.active = { ...this.active, result: this.pendingWhilePaused };
      this.pendingWhilePaused = null;
    }
    this.changed(true);
  }

  togglePause(now: number = this.now()): void {
    this.setPaused(!this.paused, now);
  }

  setExpanded(expanded: boolean): void {
    if (this.expanded === expanded) return;
    this.expanded = expanded;
    this.changed(true);
  }

  toggleExpanded(): void {
    this.setExpanded(!this.expanded);
  }

  setCorner(corner: FloatingCardCorner): void {
    if (!FLOATING_CARD_CORNERS.includes(corner) || this.corner === corner) return;
    this.corner = corner;
    this.changed(true);
  }

  advanceDue(now: number = this.now()): boolean {
    if (!this.active || this.dueAt === null) return false;
    if (now < this.dueAt) return false;
    if (this.paused) {
      this.dueAt = null;
      return false;
    }
    if (!this.throttle.holdsPending) {
      this.dueAt = null;
      return false;
    }
    this.throttle.markRendered(now);
    this.dueAt = null;
    this.changed(true);
    return true;
  }

  dismiss(): void {
    if (!this.active && !this.paused && !this.pendingWhilePaused && this.dueAt === null) {
      return;
    }
    this.active = null;
    this.paused = false;
    this.pendingWhilePaused = null;
    this.dueAt = null;
    this.throttle.reset();
    this.changed(true);
  }
}

export const floatingLiveCardController = new FloatingLiveCardController();

export function buildFloatingOverlayState(
  snapshot: FloatingLiveCardSnapshot,
): FloatingLiveCardOverlayState | null {
  if (!snapshot.active) return null;
  return {
    card: snapshot.active.result,
    source: cloneSource(snapshot.active.source),
    paused: snapshot.paused,
    expanded: snapshot.expanded,
    corner: snapshot.corner,
  };
}
