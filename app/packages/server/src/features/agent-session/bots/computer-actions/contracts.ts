import type { BotsRunAuditWriter } from "../run-audit/contracts.js";
import { z } from "zod";
import {
  BotComputerGrantSchema,
  BotComputerJournalEntrySchema,
} from "@getpaseo/protocol/bot-computer";
import type { BrowserToolsBroker } from "../../../../server/browser-tools/broker.js";
import type { ComputerActionKind, ComputerPolicy } from "../computer-policy/evaluator.js";
import type { BotsActionKind, BotsApprovalAnswer } from "../approval-order/action-kind.js";
import type { BotsAutoReviewShadowObserver } from "../autoreview-shadow/contracts.js";
import type { BotsAutoReviewActDecider } from "../autoreview-act/contracts.js";
import type { BotsAutoReview } from "../auto-review/contracts.js";

export const BotsComputerStateSchema = z.strictObject({
  version: z.literal(1),
  grants: z.array(BotComputerGrantSchema).max(512),
  journal: z.array(BotComputerJournalEntrySchema).max(200),
});
export type BotsComputerState = z.infer<typeof BotsComputerStateSchema>;
export interface BotsComputerPersistence {
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, value: BotsComputerState): Promise<void>;
}
export interface BotsComputerAccess {
  ownerId: string;
  actor: "owner" | "agent";
  agentId?: string;
  authorize(): Promise<boolean>;
}
export interface BotsComputerScope {
  dotId: string;
  bindingRevision: number;
  workspaceId: string;
  cwd: string;
}
export interface BotsComputerLease {
  readonly revision: number;
  signal: AbortSignal;
  assertCurrent(): Promise<void>;
  release(): void;
}
/** Daemon-owned headless browser (Amble Cloud VM). Absent on hosts that cannot provide one. */
export interface BotsHostBrowserPort {
  probe(): Promise<{ available: true } | { available: false; code: string }>;
  ownsTab(browserId: string): boolean;
}
export interface BotsComputerPolicyEvent {
  agentId: string;
  dotId: string;
  workspaceId: string;
  /** The action kind that was refused. */
  kind: ComputerActionKind;
  /** `request`: refused before running. `result`: the page ended up somewhere denied. */
  phase: "request" | "result" | "resident";
  code: string;
  host: string | null;
  ruleIndex: number | null;
  reason: string;
}
/**
 * COMPAT(botComputerPolicy): added in 0.2.0. Optional; a host without it, or a bot without a
 * stored policy, behaves exactly as before.
 */
export interface BotsComputerPolicyPort {
  /** ADR-0444: the Owner set this kind to ask every time, so nothing may answer for them. */
  asksKind?(kind: BotsActionKind): Promise<boolean>;
  /** The bot's current policy, or null for the unchanged default behavior. */
  get(agentId: string): Promise<ComputerPolicy | null>;
  /**
   * Dry run. `approved: true` consumes one owner approval for this exact action; otherwise an
   * owner approval request is staged and its id returned for the agent to report.
   *
   * ADR-0160: the business `kind` and the host's `verb` decide the answers the card offers, and a
   * current Owner standing answer for the same host, verb and revision approves without a card.
   */
  preview(input: {
    agentId: string;
    dotId: string;
    digest: string;
    revision: number;
    summary: string;
    /** The classified business kind (`other` when the host could not tell). */
    kind: BotsActionKind;
    /** The browser verb (`click`, `type`, `navigate`, `key`). */
    verb: string;
    /** The normalized page host, or null for a hostless action. */
    host: string | null;
    /**
     * Smart auto-review denied this action. The card is still shown so the Owner can allow it
     * once or deny it, but no standing answer is offered and the summary says who refused it.
     */
    reviewerDenied?: { reason: string; decisionId?: string | null };
  }): Promise<
    | { approved: true; standing?: "conversation" | "always" }
    | {
        approved: false;
        approvalId: string;
        expiresAt: number;
        /** The answers the host will accept for this card. `once` is always present. */
        answers: readonly BotsApprovalAnswer[];
      }
  >;
  /**
   * ADR-0250: a default-effect refusal (the BASIC policy, or an owner allow list) stages an owner
   * approval to allow that site for this session, so the owner can answer from the chat.
   * `site` is `host:port`. Absent on hosts without it: the action is simply refused.
   */
  refuse?(input: {
    agentId: string;
    dotId: string;
    kind: ComputerActionKind;
    site: string;
    revision: number;
    summary: string;
  }): Promise<{ approvalId: string; expiresAt: number }>;
  /** True while the owner's session approval for `site` (`host:port`) is in force. */
  waived?(agentId: string, site: string): boolean;
  /** Records a blocked action in the run audit. A failure here never lets the action through. */
  blocked?(event: BotsComputerPolicyEvent): Promise<void>;
}
/** Why a computer request was refused. Ids and fixed words only; never rules or page content. */
export interface BotsComputerRefusal {
  code: string;
  reason: string;
  agentId?: string;
  action?: string;
}
export interface BotsComputerPorts {
  serverId: string;
  /** Host log for a refusal; the caller only ever receives the code. */
  diagnose?(refusal: BotsComputerRefusal): void;
  persistence: BotsComputerPersistence;
  broker: Pick<BrowserToolsBroker, "execute">;
  browserEnabled(): boolean;
  /** COMPAT(botHostBrowser): optional; without it host-browser requests report unavailable. */
  hostBrowser?: BotsHostBrowserPort;
  /** COMPAT(botComputerPolicy): added in 0.2.0. */
  policy?: BotsComputerPolicyPort;
  /** The owner's Payments choice for the browser. Read only with Amble permissions off. */
  asksPayments?(): boolean;
  /** COMPAT(botApprovalOrder, ADR-0160): the fixed floor keeps these loopback ports closed. */
  protectedPorts?: readonly number[];
  /**
   * Run audit for browser actions that change a page (navigate, click, type, key). A `started` row is
   * written after the policy allowed the action and before it is sent; if that write fails the action
   * does not run. A later failure writes a second row. Reads (snapshot, screenshot, scroll) are not
   * audited here, so the audit cap is not spent on them.
   */
  audit?: BotsRunAuditWriter;
  /**
   * Auto-review shadow mode (ADR-0180), absent unless the host flag is on. Called once per policy-judged
   * action with the inputs the gate itself used. It only observes: its outcome, delay and failure are
   * ignored, so it cannot allow, deny, hold or alter the action.
   */
  shadow?: BotsAutoReviewShadowObserver;
  /**
   * Auto-review ACT slice (ADR-0185), absent unless the host wires it. Consulted only where the dry-run
   * preview was about to ask the Owner. Anything but `true` (including a throw or a timeout) keeps the
   * ask, so the real decision is unchanged unless every gate in the decider holds.
   */
  autoReview?: BotsAutoReviewActDecider;
  /**
   * Smart auto-review (ADR-0160 Part B). Consulted after the act slice and only
   * where the dry-run preview was about to ask. `approve` resolves this one digest-bound action;
   * `deny` holds the Owner's card with only "Allow once" or "Deny"; `escalate` or any failure keeps
   * the ordinary card. It cannot answer an always-ask kind or widen the policy.
   */
  reviewer?: BotsAutoReview;
  scope(access: BotsComputerAccess, agentId: string): Promise<BotsComputerScope | null>;
  beginOperation(agentId: string, signal?: AbortSignal): Promise<BotsComputerLease>;
  now?(): number;
  newId?(): string;
}
export class BotsComputerError extends Error {
  constructor(
    readonly code: string,
    /** Safe, redacted facts for the agent (rule index, host, approval id). Never page content. */
    readonly detail?: Readonly<Record<string, unknown>>,
  ) {
    super(code);
    this.name = "BotComputerError";
  }
}
