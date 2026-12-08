// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { LimitInfo, SwitchMode } from "../../routing/amble-routing/index.js";
import { AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type {
  AgentManagerContext,
  AgentPersistenceHandle,
  AgentPromptContentBlock,
  AgentPromptInput,
  AgentSteerOptions,
  ProviderLimitSignal,
} from "../../../server/agent/agent-sdk-types.js";
import type {
  AgentInitializationAdmission,
  ManagedAgent,
} from "../../../server/agent/agent-manager.js";

// Types and pure helpers for provider account switching, key failover and Amble Routing.
// Moved verbatim from server/agent/agent-manager.ts.

export interface AgentReloadOptions {
  routingEntryOwner?: (() => boolean) | undefined;
  rehydrateFromDisk?: boolean;
  directKeyProvider?: string;
  /** Amble Routing switch: may cross services; "resume" keeps the native session, "fork" forks. */
  routingSwitch?: { mode: SwitchMode };
  /**
   * Explicit, person-triggered continuation on another provider (`continueOnProvider`). Only this
   * option skips the same-service check in `checkedReloadProvider`; `directKeyProvider` names the
   * target. It always replaces the native session with a Fork seeded from the timeline.
   */
  providerContinuation?: boolean;
  accountFork?: boolean;
  /** Host-only Automatic recovery context, delivered through the existing Fork instructions. */
  interruptedRequest?: boolean;
  /** Host-only continuation fence, checked across native account replacement. */
  directKeyAdmission?: (released?: boolean) => void;
  /** Host-only: this reload changes the Manager coordinator role (config override is honored). */
  managerRoleChange?: boolean;
  initializationAdmission?: AgentInitializationAdmission;
  managerContextTransition?: {
    context: AgentManagerContext;
    resume: AgentPersistenceHandle | null;
  };
  /**
   * Host-only same-chat context renewal: a fresh provider session replaces the current one while
   * the chat keeps its identity and history. Called at every boundary; throws to cancel.
   */
  freshContext?: () => void;
}

export interface AccountContinuation {
  readonly providers: ReadonlySet<string>;
  readonly attempted: Set<string>;
  readonly attemptedHomes: Set<string>;
  readonly onSettled: Set<() => void>;
  /** Amble Routing entries already tried for this request. */
  routingAttempted?: Set<string>;
  /** Amble Routing entries that hit a rate or usage limit in this request. */
  routingLimited?: Set<string>;
  /** What each connection's provider said when it failed in this request (Automatic switching). */
  failureLimits?: Map<string, LimitInfo>;
  /** Connections that already got their one same-key retry after a first 429. */
  retriedSame?: Set<string>;
  /** Pooled connections already refreshed after a 401 in this request. */
  refreshedPooled?: Set<string>;
  /** When the request started, so a late success cannot erase a newer cooldown. */
  startedAt?: number;
  switching: boolean;
  failure?: string;
  /** A structured limit the failed turn reported, preferred over `failure` text. */
  failureLimit?: ProviderLimitSignal;
  agent?: ActiveManagedAgent;
  /** Accepted in-turn steers, oldest first. The newest is the current intent on replacement. */
  steers: { prompt: AgentPromptInput; options?: AgentSteerOptions }[];
  /** The original request carried images, which only its own review covers. */
  imageInputs?: boolean;
}

export type ProviderContinuationAssessment =
  | { eligible: true }
  | { eligible: false; code: string; reason: string };

/** The message starts with its code, as saved-key switching does; the session lifts it to `code`. */
export function providerContinuationError(
  code: keyof typeof AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES,
  message: string,
): Error {
  return new Error(`${AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES[code]}: ${message}`);
}

/** Non-plain-text blocks (attachments, images) of an earlier input stay available after a switch. */
export function retainedAttachmentBlocks(prompt: AgentPromptInput): AgentPromptContentBlock[] {
  if (typeof prompt === "string") return [];
  return prompt.filter((block) => !(block.type === "text" && !("mimeType" in block)));
}

export function promptBlocks(prompt: AgentPromptInput): AgentPromptContentBlock[] {
  return typeof prompt === "string" ? [{ type: "text", text: prompt }] : prompt;
}

export function promptHasImages(prompt: AgentPromptInput): boolean {
  return Array.isArray(prompt) && prompt.some((block) => block.type === "image");
}

/** Tracks one steer attempt's account continuation so ambiguous delivery retires it. */
export interface SteerContinuationTracker {
  readonly continuation: AccountContinuation | undefined;
  delivering: boolean;
}

export type ActiveManagedAgent = Exclude<ManagedAgent, { lifecycle: "closed" }>;
export type ManagedAgentClosed = Extract<ManagedAgent, { lifecycle: "closed" }>;
