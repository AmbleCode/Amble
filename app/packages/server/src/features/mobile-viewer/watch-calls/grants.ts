// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit-notifier),
// dashboard/api/watch_tools.py (`_WatchGrant`, `_WatchGrants`) at 44945323934240750135a972182239446e792842.
// Modified by Amble: a grant belongs to the Watch's own device, lives in memory only, carries no
// relay URL or key, and has no call, job or grant-count budget.
import { randomUUID } from "node:crypto";
import {
  WATCH_GRANT_TTL_MS,
  type WatchCallGrantResult,
  type WatchCallOp,
  type WatchCallTool,
} from "@getpaseo/protocol/watch-calls";

type GrantRequest = Extract<WatchCallOp, { op: "grant" }>;

export interface WatchGrant {
  readonly id: string;
  readonly principal: string;
  readonly tools: readonly WatchCallTool[];
  readonly expiresAt: number;
  readonly memoryScope?: string;
  readonly memoryRecall: boolean;
  readonly answerSessions: readonly string[];
  readonly answerApprovals: boolean;
}

export type WatchGrantError = "WATCH_GRANT_INVALID" | "WATCH_GRANT_RENEWAL_DENIED";

/** Bounded so a Watch that never revokes cannot grow the host; the oldest goes first. */
const MAX_LIVE_PER_DEVICE = 8;

export interface WatchGrantClock {
  now(): number;
  uuid(): string;
}

const systemClock: WatchGrantClock = { now: Date.now, uuid: randomUUID };

/** The live grants of this computer, by the device that holds each. In memory only. */
export class WatchGrantRegistry {
  private readonly grants = new Map<string, WatchGrant>();

  constructor(private readonly clock: WatchGrantClock = systemClock) {}

  /** Grants cannot be asked for by a device that is not named; nothing is shared between devices. */
  issue(
    principal: string,
    request: GrantRequest,
  ): { ok: true; grant: WatchGrant } | { ok: false; error: WatchGrantError } {
    this.sweep();
    const tools = [...new Set(request.tools)];
    const answerSessions = [...new Set(request.answerSessions ?? [])];
    const wantsAnswer = tools.includes("answer");
    const wantsMemory = tools.includes("memory");
    // A tool without what it needs is a malformed grant, not a narrower one.
    if (wantsAnswer !== answerSessions.length > 0)
      return { ok: false, error: "WATCH_GRANT_INVALID" };
    if (wantsMemory !== (request.memoryScope !== undefined))
      return { ok: false, error: "WATCH_GRANT_INVALID" };
    if (!wantsAnswer && request.answerApprovals === true)
      return { ok: false, error: "WATCH_GRANT_INVALID" };
    if (!wantsMemory && request.memoryRecall === true)
      return { ok: false, error: "WATCH_GRANT_INVALID" };

    let previous: WatchGrant | undefined;
    if (request.renews !== undefined) {
      previous = this.live(principal, request.renews);
      // A renewal can lose scope, never gain it: a lost grant cannot be reopened by asking again.
      if (!previous || !isNarrower(previous, request, tools, answerSessions))
        return { ok: false, error: "WATCH_GRANT_RENEWAL_DENIED" };
    }

    const grant: WatchGrant = {
      id: this.clock.uuid(),
      principal,
      tools,
      expiresAt: this.clock.now() + WATCH_GRANT_TTL_MS,
      ...(request.memoryScope !== undefined ? { memoryScope: request.memoryScope } : {}),
      memoryRecall: request.memoryRecall === true,
      answerSessions,
      answerApprovals: request.answerApprovals === true,
    };
    if (previous) this.grants.delete(previous.id);
    this.grants.set(grant.id, grant);
    this.trim(principal);
    return { ok: true, grant };
  }

  /** A live grant of this device, or undefined once it expired, was revoked or is another device's. */
  live(principal: string, id: string): WatchGrant | undefined {
    const grant = this.grants.get(id);
    if (!grant || grant.principal !== principal) return undefined;
    if (this.clock.now() >= grant.expiresAt) {
      this.grants.delete(id);
      return undefined;
    }
    return grant;
  }

  revoke(principal: string, id: string): boolean {
    return this.live(principal, id) !== undefined && this.grants.delete(id);
  }

  /** The device was revoked or its access changed: nothing it held stays usable. */
  revokeAll(principal: string): number {
    let count = 0;
    for (const [id, grant] of this.grants)
      if (grant.principal === principal && this.grants.delete(id)) count += 1;
    return count;
  }

  private sweep(): void {
    const now = this.clock.now();
    for (const [id, grant] of this.grants) if (now >= grant.expiresAt) this.grants.delete(id);
  }

  private trim(principal: string): void {
    const own = [...this.grants.values()].filter((grant) => grant.principal === principal);
    // Map order is insertion order, so the front of `own` is the oldest.
    for (const old of own.slice(0, Math.max(0, own.length - MAX_LIVE_PER_DEVICE)))
      this.grants.delete(old.id);
  }
}

function isNarrower(
  previous: WatchGrant,
  request: GrantRequest,
  tools: readonly WatchCallTool[],
  answerSessions: readonly string[],
): boolean {
  if (!tools.every((tool) => previous.tools.includes(tool))) return false;
  if (!answerSessions.every((id) => previous.answerSessions.includes(id))) return false;
  if (request.answerApprovals === true && !previous.answerApprovals) return false;
  if (request.memoryRecall === true && !previous.memoryRecall) return false;
  // The same scope or none. A different scope is a different call, so it is not a renewal.
  return request.memoryScope === undefined || request.memoryScope === previous.memoryScope;
}

export function grantResult(grant: WatchGrant): WatchCallGrantResult {
  return {
    grantId: grant.id,
    tools: [...grant.tools],
    expiresAt: grant.expiresAt,
    ...(grant.memoryScope !== undefined
      ? { memoryScope: grant.memoryScope, memoryRecall: grant.memoryRecall }
      : {}),
    ...(grant.answerSessions.length > 0
      ? { answerSessions: [...grant.answerSessions], answerApprovals: grant.answerApprovals }
      : {}),
  };
}
