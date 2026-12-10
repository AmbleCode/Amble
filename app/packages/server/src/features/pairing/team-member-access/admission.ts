/**
 * Decides whether a teammate's connection may do something, now.
 *
 * The teammate's app proves who it is with a single-use proof made for this computer and this
 * challenge; it never sends their account token here. Membership lasts only as long as the
 * proof's short lease, so a person removed from the team stops within `TEAM_LEASE_MS` because
 * the account service gives them no further proof. Every operation rereads the stored grant.
 */
import { randomBytes } from "node:crypto";
import { TeamProofContextSchema, type TeamProofContext } from "@getpaseo/protocol/team-member";
import { z } from "zod";
import { grantAllows, type TeamGrant, type TeamOperation } from "./grant.js";
import type { TeamAccessStore } from "./store.js";

export const TEAM_LEASE_MS = 2 * 60_000;
const CHALLENGE_MS = 60_000;
const MAX_PENDING = 32;

/** The account service's answer. Anything else, including an extra field, refuses. */
export const TeamProofVerifiedSchema = TeamProofContextSchema.extend({
  accountId: z.string().uuid(),
  expiresAt: z.string().datetime({ offset: true }),
  member: z.literal(true),
  entitled: z.literal(true),
});
export type TeamProofVerified = z.infer<typeof TeamProofVerifiedSchema>;

export type TeamProofVerifier = (
  context: TeamProofContext,
  proof: string,
  signal: AbortSignal,
) => Promise<unknown>;

export interface TeamMemberSession {
  readonly accountId: string;
  /** Aborts when access ends. Everything opened for this person must close on it. */
  readonly signal: AbortSignal;
  allows(operation: TeamOperation): boolean;
  /** The grant while access lasts, for listing; each action still goes through `allows`. */
  grant(): TeamGrant | null;
  /** A new proof for a new challenge, before the lease ends. */
  renew(context: TeamProofContext, proof: string): Promise<boolean>;
  close(): void;
}

function describe(operation: TeamOperation): string {
  switch (operation.kind) {
    case "chat":
      return `chat ${operation.action} ${operation.chatId}`;
    case "app":
      return `app ${operation.action} ${operation.workspaceId}/${operation.scriptName}`;
    case "desktop":
      return `desktop ${operation.action} ${operation.screenId}`;
    case "bot":
      return `bot ${operation.action} ${operation.botId}`;
    default:
      return operation.kind;
  }
}

const denied = () => new Error("TEAM_ACCESS_DENIED");

export function createTeamAdmission(deps: {
  hostId: string;
  daemonPublicKeyB64: string;
  store: TeamAccessStore;
  verify: TeamProofVerifier;
  now?: () => number;
  monotonicNow?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const monotonic = deps.monotonicNow ?? (() => performance.now());
  const pending = new Map<string, { context: TeamProofContext; deadline: number }>();
  const open = new Map<AbortController, string>();

  const stopListening = deps.store.onRemoved((change) => {
    if (change === "all") pending.clear();
    for (const [lifetime, grantId] of open)
      if (change === "all" || change.grantId === grantId) lifetime.abort();
  });

  function challenge(): TeamProofContext {
    const orgId = deps.store.linkedOrg();
    if (!orgId) throw denied();
    for (const [key, value] of pending) if (value.deadline <= monotonic()) pending.delete(key);
    if (pending.size >= MAX_PENDING) throw denied();
    const context: TeamProofContext = {
      purpose: "team-member-admission",
      hostId: deps.hostId,
      daemonPublicKeyB64: deps.daemonPublicKeyB64,
      orgId,
      challenge: randomBytes(32).toString("hex"),
    };
    pending.set(context.challenge, { context, deadline: monotonic() + CHALLENGE_MS });
    return { ...context };
  }

  /** Uses up the challenge whether or not the proof is good. */
  async function redeem(raw: TeamProofContext, proof: string, signal: AbortSignal) {
    const parsed = TeamProofContextSchema.safeParse(raw);
    if (!parsed.success || !/^[a-f0-9]{64}$/.test(proof)) throw denied();
    const issued = pending.get(parsed.data.challenge);
    pending.delete(parsed.data.challenge);
    const matches = (value: TeamProofContext) =>
      Object.entries(issued?.context ?? {}).every(
        ([key, expected]) => value[key as keyof TeamProofContext] === expected,
      );
    if (!issued || issued.deadline <= monotonic() || !matches(parsed.data)) throw denied();
    let answer: unknown;
    try {
      answer = await deps.verify(issued.context, proof, signal);
    } catch (error) {
      throw new Error("TEAM_ACCESS_DENIED", { cause: error });
    }
    const verified = TeamProofVerifiedSchema.safeParse(answer);
    if (signal.aborted || !verified.success || !matches(verified.data)) throw denied();
    const duration = Math.min(TEAM_LEASE_MS, Date.parse(verified.data.expiresAt) - now());
    if (!(duration > 0) || deps.store.linkedOrg() !== verified.data.orgId) throw denied();
    return { accountId: verified.data.accountId, duration };
  }

  async function admit(
    context: TeamProofContext,
    proof: string,
    signal: AbortSignal,
  ): Promise<TeamMemberSession> {
    const first = await redeem(context, proof, signal);
    const { accountId } = first;
    const grant = deps.store.grantFor(accountId);
    if (!grant) {
      deps.store.record({ accountId, action: "refused", resource: "admission" });
      throw denied();
    }
    const lifetime = new AbortController();
    const grantId = grant.id;
    const { revision } = grant;
    let leaseEnds = monotonic() + first.duration;
    let wallEnds = now() + first.duration;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => lifetime.abort(), ms);
      timer.unref?.();
    };
    lifetime.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        open.delete(lifetime);
      },
      { once: true },
    );
    open.set(lifetime, grantId);
    arm(first.duration);
    deps.store.record({ accountId, action: "admitted", resource: "" });

    /** The grant, only while the lease runs and the switches are the ones admitted. */
    function current() {
      if (lifetime.signal.aborted) return null;
      // Both clocks: sleep stops the monotonic one, and the wall clock can be set back.
      if (monotonic() >= leaseEnds || now() >= wallEnds) {
        lifetime.abort();
        return null;
      }
      const live = deps.store.grantFor(accountId);
      if (!live || live.id !== grantId || live.revision !== revision) {
        lifetime.abort();
        return null;
      }
      return live;
    }

    return {
      accountId,
      signal: lifetime.signal,
      allows(operation) {
        const live = current();
        const allowed = !!live && grantAllows(live, operation);
        deps.store.record({
          accountId,
          action: allowed ? "allowed" : "refused",
          resource: describe(operation),
        });
        return allowed;
      },
      grant: current,
      async renew(next, nextProof) {
        if (!current()) return false;
        try {
          const renewed = await redeem(next, nextProof, lifetime.signal);
          if (renewed.accountId !== accountId || !current()) throw denied();
          leaseEnds = monotonic() + renewed.duration;
          wallEnds = now() + renewed.duration;
          arm(renewed.duration);
          return true;
        } catch {
          lifetime.abort();
          return false;
        }
      },
      close: () => lifetime.abort(),
    };
  }

  function close() {
    stopListening();
    pending.clear();
    for (const lifetime of open.keys()) lifetime.abort();
  }

  return { challenge, admit, close };
}
export type TeamAdmission = ReturnType<typeof createTeamAdmission>;
