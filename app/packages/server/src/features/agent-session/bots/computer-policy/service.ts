import type { OwnerApprovalApplier, OwnerApprovalService } from "../owner-approvals/index.js";
import type {
  BotsComputerPolicyEvent,
  BotsComputerPolicyPort,
} from "../computer-actions/contracts.js";
import { offeredAnswers } from "../approval-order/action-kind.js";
import type { BotsApprovalAnswer } from "../approval-order/action-kind.js";
import { basicComputerPolicy, DEFAULT_PROTECTED_LOOPBACK_PORTS } from "./basic-policy.js";
import { parseComputerPolicy, type ComputerPolicy } from "./evaluator.js";
import type { BotsComputerStandingAnswers, BotsComputerStandingKey } from "./standing.js";
import type { ComputerPolicyStore } from "./store.js";

const STAMP = "computer-policy:";
const ONE_SHOT_TTL_MS = 10 * 60 * 1000;
const MAX_ONE_SHOTS = 64;
/** An owner-approved site stays allowed this long, in memory only (ADR-0250). */
const SITE_TTL_MS = 30 * 60 * 1000;
const MAX_SITES = 64;

export interface BotsComputerPolicyHostPorts {
  store: ComputerPolicyStore;
  approvals: Pick<OwnerApprovalService, "prepare">;
  /** ADR-0160: the Owner's saved "Always allow here" answers for computer actions. */
  standing?: BotsComputerStandingAnswers;
  /** ADR-0444: the Owner set this kind to ask every time. A rejection stops the action. */
  asksKind?(kind: BotsComputerStandingKey["kind"]): Promise<boolean>;
  /** Writes a `computer.<kind>.blocked` row in the run audit. Optional. */
  audit?(event: BotsComputerPolicyEvent): Promise<void>;
  /** Extra loopback ports the BASIC policy keeps closed (the daemon's own port). */
  protectedLoopbackPorts?: readonly number[];
  /**
   * Records the Owner's answer to a card that followed a smart auto-review denial. The decision id
   * is the reviewer's own record; a failure never changes the Owner's decision.
   */
  reviewerAnswer?(decisionId: string, answer: "allow" | "deny"): Promise<void>;
  now?(): number;
}

/**
 * Host policy owner: reads the stored policy for the browser service, stages dry-run previews
 * through the existing owner-approval service, and applies owner decisions. COMPAT(botComputerPolicy).
 */
export function createBotsComputerPolicyHost(ports: BotsComputerPolicyHostPorts) {
  const now = () => ports.now?.() ?? Date.now();
  /** One approved preview allows exactly one matching action, then it is gone. Memory-only. */
  const oneShots = new Map<string, number>();
  const key = (agentId: string, digest: string) => `${agentId}\n${digest}`;
  const prune = () => {
    for (const [entry, expiresAt] of oneShots) if (expiresAt <= now()) oneShots.delete(entry);
  };
  /** `agent\nhost:port` -> expiry. Owner-approved sites; a restart drops them (fails closed). */
  const sites = new Map<string, number>();
  const pruneSites = () => {
    for (const [entry, expiresAt] of sites) if (expiresAt <= now()) sites.delete(entry);
  };
  /**
   * Reviewer decisions waiting for the Owner's answer to the card they denied, by the same
   * `agent\ndigest` key. Kept out of the approval payload so re-preparing the same action returns
   * the existing card instead of creating another one.
   */
  const reviewerDecisions = new Map<string, { decisionId: string; expiresAt: number }>();
  const pruneReviewer = () => {
    for (const [entry, value] of reviewerDecisions)
      if (value.expiresAt <= now()) reviewerDecisions.delete(entry);
  };
  const protectedPorts = [
    ...DEFAULT_PROTECTED_LOOPBACK_PORTS,
    ...(ports.protectedLoopbackPorts ?? []),
  ];
  const stamp = async (agentId: string) =>
    `${STAMP}${(await ports.store.get(agentId))?.revision ?? 0}`;
  const standingKey = (input: {
    agentId: string;
    host: string | null;
    verb: string;
    kind: BotsComputerStandingKey["kind"];
    revision: number;
  }): BotsComputerStandingKey => ({
    agentId: input.agentId,
    host: input.host ?? "",
    verb: input.verb,
    kind: input.kind,
    policyRevision: input.revision,
  });

  const asksKind = async (kind: BotsComputerStandingKey["kind"]) =>
    (await ports.asksKind?.(kind)) ?? false;

  const port: BotsComputerPolicyPort = {
    asksKind,
    // ADR-0250: no saved policy means the BASIC policy, never "allow everything".
    get: async (agentId) => (await ports.store.get(agentId)) ?? basicComputerPolicy(protectedPorts),
    refuse: async ({ agentId, site, revision, summary, kind }) => {
      const record = await ports.approvals.prepare({
        kind: "computer_site",
        targetBotId: agentId,
        preparedBy: agentId,
        summary,
        stamp: `${STAMP}${revision}`,
        payload: { site, kind },
      });
      return { approvalId: record.id, expiresAt: record.expiresAt };
    },
    waived: (agentId, site) => {
      pruneSites();
      return (sites.get(key(agentId, site)) ?? 0) > now();
    },
    preview: async ({ agentId, digest, revision, summary, kind, verb, host, reviewerDenied }) => {
      prune();
      const entry = key(agentId, digest);
      const expiresAt = oneShots.get(entry);
      if (expiresAt !== undefined && expiresAt > now()) {
        oneShots.delete(entry);
        return { approved: true };
      }
      // The Owner's own standing answer is the answer to this ask, not a bypass of it. A kind set to
      // ask every time waits past any saved answer and offers no new one.
      const everyTime = await asksKind(kind);
      if (ports.standing && kind !== "credential_change" && !reviewerDenied && !everyTime) {
        const standing = await ports.standing
          .matches(standingKey({ agentId, host, verb, kind, revision }))
          .catch(() => null);
        if (standing) return { approved: true, standing };
      }
      // A reviewer denial is the Owner's to override once, or refuse. It never offers a standing answer.
      const answers: readonly BotsApprovalAnswer[] =
        reviewerDenied || everyTime ? ["once"] : offeredAnswers(kind, !!ports.standing);
      if (reviewerDenied?.decisionId) {
        pruneReviewer();
        if (reviewerDecisions.size >= MAX_ONE_SHOTS) reviewerDecisions.clear();
        reviewerDecisions.set(entry, {
          decisionId: reviewerDenied.decisionId,
          expiresAt: now() + ONE_SHOT_TTL_MS,
        });
      }
      const record = await ports.approvals.prepare({
        kind: "computer_action",
        targetBotId: agentId,
        preparedBy: agentId,
        summary,
        stamp: `${STAMP}${revision}`,
        payload: { digest, host, verb, kind, policyRevision: revision },
        actionKind: kind,
        answers,
        target: { host, detail: reviewerDenied ? "Denied by auto-review" : verb },
      });
      return {
        approved: false,
        approvalId: record.id,
        expiresAt: record.expiresAt,
        answers,
      };
    },
    ...(ports.audit ? { blocked: ports.audit } : {}),
  };

  /** An approved preview records its one-shot; a policy change since preparing makes it stale. */
  const previewApplier: OwnerApprovalApplier = {
    currentStamp: async (record) => {
      if (!record.targetBotId) throw new Error("OWNER_APPROVAL_STALE");
      return stamp(record.targetBotId);
    },
    // oxlint-disable-next-line complexity -- validates one staged action and records the Owner's answer.
    apply: async (record, answer) => {
      const payload = record.payload as {
        digest?: unknown;
        host?: unknown;
        verb?: unknown;
        kind?: unknown;
        policyRevision?: unknown;
      } | null;
      const digest = payload?.digest;
      if (!record.targetBotId || typeof digest !== "string" || !digest)
        throw new Error("OWNER_APPROVAL_STALE");
      prune();
      if (oneShots.size >= MAX_ONE_SHOTS) throw new Error("OWNER_APPROVAL_STALE");
      oneShots.set(key(record.targetBotId, digest), now() + ONE_SHOT_TTL_MS);
      // Record the Owner's override of a reviewer denial; a failed note never changes the allow.
      const reviewer = reviewerDecisions.get(key(record.targetBotId, digest));
      if (reviewer) {
        reviewerDecisions.delete(key(record.targetBotId, digest));
        await ports.reviewerAnswer?.(reviewer.decisionId, "allow").catch(() => undefined);
      }
      // "Allow for this conversation" and "Always allow here" are the Owner's standing answers.
      if (answer && answer !== "once" && ports.standing) {
        const kind = payload?.kind;
        const verb = payload?.verb;
        const revision = payload?.policyRevision;
        if (
          (kind !== "delete" && kind !== "send" && kind !== "post") ||
          typeof verb !== "string" ||
          !verb ||
          typeof revision !== "number" ||
          !Number.isSafeInteger(revision)
        )
          throw new Error("OWNER_APPROVAL_STALE");
        await ports.standing.grant(
          answer,
          standingKey({
            agentId: record.targetBotId,
            host: typeof payload?.host === "string" ? payload.host : null,
            verb,
            kind,
            revision,
          }),
        );
      }
    },
    async declined(record) {
      const digest = (record.payload as { digest?: unknown } | null)?.digest;
      if (!record.targetBotId || typeof digest !== "string" || !digest) return;
      const reviewer = reviewerDecisions.get(key(record.targetBotId, digest));
      if (!reviewer) return;
      reviewerDecisions.delete(key(record.targetBotId, digest));
      await ports.reviewerAnswer?.(reviewer.decisionId, "deny").catch(() => undefined);
    },
  };

  /** An approved site is allowed for this Bot for a while. "Always" goes through the policy path. */
  const siteApplier: OwnerApprovalApplier = {
    currentStamp: previewApplier.currentStamp,
    apply: async (record) => {
      const site = (record.payload as { site?: unknown } | null)?.site;
      if (!record.targetBotId || typeof site !== "string" || !site)
        throw new Error("OWNER_APPROVAL_STALE");
      pruneSites();
      if (sites.size >= MAX_SITES) throw new Error("OWNER_APPROVAL_STALE");
      sites.set(key(record.targetBotId, site), now() + SITE_TTL_MS);
    },
  };

  /** Applies an owner-approved loosening. Fails closed if the policy moved since it was prepared. */
  const policyApplier: OwnerApprovalApplier = {
    currentStamp: previewApplier.currentStamp,
    apply: async (record) => {
      const stored = (record.payload as { policy?: object } | null)?.policy;
      const next = stored ? parseComputerPolicy({ ...stored, revision: 0 }) : null;
      if (!record.targetBotId || !next) throw new Error("OWNER_APPROVAL_STALE");
      const expected = Number(record.stamp.slice(STAMP.length));
      if (!Number.isSafeInteger(expected)) throw new Error("OWNER_APPROVAL_STALE");
      const { revision: _revision, ...rest } = next;
      const saved = await ports.store.set(record.targetBotId, rest, expected);
      // A policy change makes every answer bound to the old revision stale.
      await ports.standing?.clearStale(record.targetBotId, saved.revision).catch(() => undefined);
    },
  };

  return {
    port,
    appliers: {
      computer_action: previewApplier,
      computer_policy: policyApplier,
      computer_site: siteApplier,
    },
    store: ports.store,
    stamp,
    standing: ports.standing,
    asksKind,
    /** Test and diagnostics: approved previews not yet used. */
    pendingOneShots: () => {
      prune();
      return oneShots.size;
    },
  };
}
export type BotsComputerPolicyHost = ReturnType<typeof createBotsComputerPolicyHost>;
export type { ComputerPolicy };
