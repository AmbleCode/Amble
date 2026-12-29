// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Moved verbatim from server/agent/agent-manager.ts:
// provider account switching, automatic key failover and Amble Routing for one AgentManager.
import { requestedTier } from "../agent-mode-guard/index.js";
import type { AmbleRoutingStrategy } from "@getpaseo/protocol/amble-routing";
import {
  LYRE_ROUTING_BACKUPS_LABEL,
  parseRoutingBackupIds,
} from "@getpaseo/protocol/amble-routing";
import {
  FORK_LOST_LINE,
  chooseSafeMode,
  modeRestrictiveness,
  describeRoutingConnection,
  formatResetTime,
  parseLimitInfo,
  routingCreationLabels,
  routingLabels,
  stripRoutingLabels,
  switchFailedNotice,
  type AmbleRoutingCoordinator,
  type FailoverInput,
  type FailoverPlan,
  type LimitInfo,
  type ModeCandidate,
  type RoutingConnection,
  type RoutingEnrollment,
  type RoutingStart,
  type RoutingTarget,
  type SwitchMode,
} from "../../routing/amble-routing/index.js";
import type {
  AutoRestartPort,
  AutoRestartRequest,
  LimitedAccount,
} from "../../routing/auto-restart/index.js";
import { waitsOnLimit, type LimitPolicy } from "@getpaseo/protocol/limit-policy";
import type { UsageResetResolver } from "../../providers/usage-resets/index.js";
import { FailedStarts } from "./failed-starts.js";
import { SWITCH_LOOP_LIMIT, SWITCH_LOOP_WINDOW_MS, SwitchLoopGuard } from "./switch-loop-guard.js";
import {
  buildAccountForkContext,
  classifyProviderFailure,
} from "../../../server/agent/providers/account-switching/index.js";
import { isSpendLimitRefusal } from "../../work-tracking/reply-costs/spend-limit.js";
import type { ProviderKeyHealth } from "../../../server/agent/providers/account-switching/key-health.js";
import { planPoolRecovery } from "../../providers/credential-pool/index.js";
import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";
import {
  AGENT_KEY_DIAGNOSTIC_CODES,
  AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES,
} from "@getpaseo/protocol/errors";
import {
  getAutomaticKeySelection,
  selectAutomaticKeys,
} from "@getpaseo/protocol/automatic-key-selection";
import {
  providerSwitchingSource,
  distinctSwitchingProviders,
} from "@getpaseo/protocol/provider-switching";
import {
  activeConnectionSwitchingSource,
  connectionSwitchingSource,
} from "@getpaseo/protocol/connection-switching";
import { getAutomaticKeyOrder, orderAutomaticKeys } from "@getpaseo/protocol/agent-labels";
import type { Logger } from "pino";
import {
  keySwitchErrorDiagnostic,
  stillBusyAfterSettling,
} from "../../../server/agent/key-switch-diagnostics.js";
import {
  type AgentClient,
  type AgentLaunchContext,
  type AgentMode,
  type AgentSession,
  type AgentPersistenceHandle,
  type AgentPromptInput,
  type AgentProvider,
  type AgentRunOptions,
  type AgentSteerOptions,
  type AgentSessionConfig,
  type AgentStreamEvent,
  type AgentTimelineItem,
  type ProviderLimitSignal,
} from "../../../server/agent/agent-sdk-types.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import type { AgentTimeline } from "../../../server/agent/timeline/index.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import type {
  AgentRunState,
  ForegroundPromptStart,
  PendingForegroundRun,
} from "../../../server/agent/agent-run-state.js";
import { declareExternalMcpServers } from "../../mcp/mcp-servers/index.js";
import type { ProviderSubagentStore } from "../../../server/agent/provider-subagents/store.js";
import type { StartupCleanupOwner } from "../../../server/agent/startup-cleanup/index.js";
import type {
  AgentInitializationContext,
  CreateAgentOptions,
  ManagedAgent,
  ProviderAvailability,
} from "../../../server/agent/agent-manager.js";
import type {
  AccountContinuation,
  ActiveManagedAgent,
  AgentReloadOptions,
  ManagedAgentClosed,
  ProviderContinuationAssessment,
  SteerContinuationTracker,
} from "./types.js";
import {
  promptBlocks,
  promptHasImages,
  providerContinuationError,
  retainedAttachmentBlocks,
} from "./types.js";
import { lastTurnWasCutOff, SWITCH_CONTINUE_PROMPT } from "./interrupted-turn.js";

/** The fields of a provider definition the account-switching code reads. */
export interface AccountSwitchProviderDefinition {
  enabled: boolean;
  label?: string;
  cliAccountSource?: NativeAccountProvider;
  cliAccountService?: string;
  cliAccountKey?: string;
  directKeySource?: string;
}

type RoutingContinuationAdmission = Pick<
  AgentReloadOptions,
  "directKeyAdmission" | "initializationAdmission" | "routingEntryBlocked"
>;

type RoutingSwitchPlan = Extract<FailoverPlan, { kind: "switch" }>;

/** One failed turn's walk down the routing list. */
interface RoutingWalk {
  agent: ActiveManagedAgent;
  plan: RoutingSwitchPlan;
  input: FailoverInput;
  continuation: AccountContinuation;
  options: AgentRunOptions | undefined;
  assertCurrent: (released?: boolean) => void;
}

type RoutingModeChoice = ReturnType<typeof chooseSafeMode> & {
  modeless?: true;
  unclassifiedSourceMode?: string;
};

interface RoutingModeOptions {
  acceptModeless?: boolean;
  savedMode?: string | undefined;
  preferCurrent?: boolean;
  modeCeiling?: number | undefined;
}

/**
 * The narrow view of `AgentManager` the coordinator needs. State members are live (each read goes
 * through to the manager); callbacks are the manager's own members, so call order, admission and
 * lifecycle serialization are exactly what the inline code had.
 */
export interface AccountSwitchHost {
  readonly accountContinuations: Map<string, AccountContinuation>;
  readonly accountSwitchSnapshots: Map<string, ManagedAgentClosed>;
  readonly agents: ReadonlyMap<string, ActiveManagedAgent>;
  readonly ambleRouting: AmbleRoutingCoordinator | undefined;
  readonly autoRestart?: AutoRestartPort;
  /** When a connection has usage again, for a limit failure whose text did not say. */
  readonly usageResets?: UsageResetResolver;
  readonly clients: ReadonlyMap<string, AgentClient>;
  readonly foregroundRunOwners: WeakMap<PendingForegroundRun, { amended?: boolean }>;
  readonly logger: Logger;
  readonly providerDefinitions: ReadonlyMap<string, AccountSwitchProviderDefinition>;
  readonly providerEnabled: ReadonlyMap<string, boolean>;
  readonly providerKeyHealth: ProviderKeyHealth;
  readonly credentialPoolBridge?: import("../../providers/credential-pool/index.js").PoolConnectionBridge;
  readonly providerSubagents: ProviderSubagentStore;
  readonly registry: AgentStorage | undefined;
  readonly runs: AgentRunState;
  readonly startupCleanup: StartupCleanupOwner;
  readonly timeline: AgentTimeline;
  appendTimelineItem(
    agentId: string,
    item: AgentTimelineItem,
  ): Promise<{ seq: number; epoch: string }>;
  applyDaemonAppendSystemPrompt(config: AgentSessionConfig): AgentSessionConfig;
  assertAcceptingAgentRegistrations(): void;
  dispatchStream(
    agentId: string,
    event: AgentStreamEvent,
    metadata?: { seq?: number; epoch?: string; timestamp?: string },
  ): void;
  failoverAfterTurnFailure(
    agent: ActiveManagedAgent,
    failure: string,
    continuation: AccountContinuation,
    options?: AgentRunOptions,
    limit?: ProviderLimitSignal,
  ): Promise<ActiveManagedAgent | null>;
  getAgent(id: string): ManagedAgent | null;
  getProviderAvailability(provider: AgentProvider): Promise<ProviderAvailability>;
  getTimelineRows(id: string): Promise<AgentTimelineRow[]>;
  hasInFlightRun(agentId: string): boolean;
  hydrateTimelineFromProvider(agentId: string): Promise<void>;
  recordTimeline(
    agentId: string,
    item: AgentTimelineItem,
    options?: { timestamp?: string; providerMessageId?: string; turnId?: string },
  ): Promise<{ row: AgentTimelineRow; epoch: string }>;
  mayApplyOwnedRoutingEntry: (agent: ActiveManagedAgent) => boolean;
  reloadAgentSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions,
  ): Promise<ManagedAgent>;
  /** The chat's live session, opened again from its saved record when a failed switch closed it. */
  reopenAgent(agentId: string): Promise<ActiveManagedAgent>;
  requireAgent(id: string): ActiveManagedAgent;
  requireClient(provider: AgentProvider): AgentClient;
  requireEnabledProvider(provider: AgentProvider): void;
  requireSessionAgent(id: string): ActiveManagedAgent;
  runLifecycleMutation<T>(agentId: string, mutation: () => Promise<T>): Promise<T>;
  setLabels(agentId: string, labels: Record<string, string>): Promise<void>;
  shouldFailoverDirectKey(
    agent: ActiveManagedAgent,
    error: string,
    limit?: ProviderLimitSignal,
  ): boolean;
  streamAgent(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent>;
  streamAgentTurn(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentRunOptions | undefined,
    accountContinuation: AccountContinuation,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent>;
  stripSteerOptions(options?: AgentSteerOptions): AgentRunOptions | undefined;
  trackBackgroundTask(task: Promise<void>): void;
  /** Runs one ordinary prompt on the agent, as if the person had sent it. */
  continueAgent(agentId: string, prompt: string, options?: AgentRunOptions): Promise<void>;
  updateLabels(
    agentId: string,
    update: (labels: Readonly<Record<string, string>>) => Record<string, string>,
  ): Promise<void>;
  writeLabels(agentId: string, patch: Record<string, string | null>): Promise<unknown>;
}

/** What a person's own choice of connection carries, besides the host's admission checks. */
export type PersonSwitchOptions = Pick<
  AgentReloadOptions,
  "directKeyAdmission" | "initializationAdmission"
> & {
  /**
   * Carry a cut off request on once the chat is on the new connection, as a turn with these
   * checks: the ones a message from the same person would run with. Absent starts no turn.
   */
  resumeCutOffTurn?: AgentRunOptions;
};

const PICKING_UP = " Picking up the interrupted work.";

const AUTONOMOUS_CONTINUE_PROMPT =
  "The previous account reached its limit while you were working. Continue the interrupted work.";

export class AccountSwitchCoordinator {
  /** Chats whose cut off request is being carried on right now. */
  private readonly pickingUp = new Set<string>();

  /** Automatic account changes per chat across requests; in memory. */
  private readonly switchLoop = new SwitchLoopGuard(() => Date.now());
  private readonly failedStarts = new FailedStarts();

  constructor(private readonly host: AccountSwitchHost) {}

  async switchAgentDirectKey(
    agentId: string,
    provider: string,
    modelId: string,
    options?: PersonSwitchOptions,
  ): Promise<void> {
    const { resumeCutOffTurn, ...admission } = options ?? {};
    const previous = this.host.requireAgent(agentId);
    const previousProvider = previous.provider;
    const previousModel = previous.runtimeInfo?.model ?? previous.config.model;
    const selectedModel = modelId.trim();
    const changed =
      previousProvider !== provider || Boolean(selectedModel && selectedModel !== previousModel);
    await this.moveThenCarryOn(agentId, changed ? resumeCutOffTurn : undefined, (cutOff) =>
      this.applyDirectKeySwitch(agentId, provider, selectedModel, previousProvider, {
        admission,
        cutOff,
      }),
    );
  }

  private async applyDirectKeySwitch(
    agentId: string,
    provider: string,
    selectedModel: string,
    previousProvider: string,
    { admission, cutOff }: { admission: RoutingContinuationAdmission; cutOff: boolean },
  ): Promise<boolean> {
    const modeBefore = this.modeOf(agentId);
    // An explicit connection choice wins: the chat stops being routed and stays where it was put.
    await this.leaveRouting(agentId);
    // Manual switching retires the previous automatic continuation as before.
    if (admission.directKeyAdmission) this.retireAccountContinuation(agentId);
    await this.host.reloadAgentSession(
      agentId,
      selectedModel ? { model: selectedModel } : undefined,
      {
        ...admission,
        directKeyProvider: provider,
      },
    );
    if (previousProvider !== provider) await this.host.autoRestart?.cancel(agentId);
    if (previousProvider !== provider)
      await this.host.appendTimelineItem(agentId, {
        type: "notification",
        level: "info",
        message: `Switched to “${this.connectionName(provider)}”.${cutOff && !this.loosened(agentId, modeBefore) ? PICKING_UP : ""}`,
      });
    return cutOff && !this.loosened(agentId, modeBefore);
  }

  /**
   * Continue this chat on another provider, at the person's request. The agent keeps its ID,
   * timeline, title, labels and workspace; the native session underneath is replaced by one on the
   * target, seeded from the timeline. Unlike `switchAgentDirectKey` the target may be a different
   * model service, so the caller owns telling the person that the history goes there.
   *
   * Every refusal that can be decided up front happens before the chat leaves Amble Routing or
   * loses its session: a busy chat, the same provider, a disabled or unavailable target, and a
   * target with no permission mode as strict as the chat's. A reload that fails later is retained
   * like any other failed reload.
   */
  async continueOnProvider(
    agentId: string,
    target: { provider: string; model?: string },
    options?: PersonSwitchOptions,
  ): Promise<void> {
    const { resumeCutOffTurn, ...admission } = options ?? {};
    const existing = this.host.requireSessionAgent(agentId);
    const { provider, safeMode } = await this.preflightProviderContinuation(
      existing,
      target.provider,
    );
    const model = target.model?.trim();
    await this.moveThenCarryOn(agentId, resumeCutOffTurn, (cutOff) =>
      this.applyProviderContinuation(agentId, { provider, safeMode, model, admission, cutOff }),
    );
  }

  private async applyProviderContinuation(
    agentId: string,
    {
      provider,
      safeMode,
      model,
      admission,
      cutOff,
    }: Awaited<ReturnType<AccountSwitchCoordinator["preflightProviderContinuation"]>> & {
      model: string | undefined;
      admission: RoutingContinuationAdmission;
      cutOff: boolean;
    },
  ): Promise<boolean> {
    const modeBefore = this.modeOf(agentId);
    // An explicit provider choice wins: the chat stops being routed and stays where it was put.
    await this.leaveRouting(agentId);
    this.retireAccountContinuation(agentId);
    await this.host.reloadAgentSession(
      agentId,
      {
        // The target's own model, or its default; never a model id from the service being left.
        // Thinking options and feature values are service-specific ids, so they are dropped too.
        model: model || undefined,
        modeId: safeMode.kind === "set" ? safeMode.modeId : undefined,
        thinkingOptionId: undefined,
        providerOptions: undefined,
      },
      { ...admission, directKeyProvider: provider, providerContinuation: true },
    );
    await this.host.autoRestart?.cancel(agentId);
    const delivery =
      this.host.requireSessionAgent(agentId).runtimeInfo?.extra?.["lyre.instructionDelivery"];
    const historyLost = Boolean(
      delivery &&
      typeof delivery === "object" &&
      "status" in delivery &&
      delivery.status === "unsupported",
    );
    // Without the history there is nothing to carry on from; the person has to say what to do.
    const resume = cutOff && !historyLost && !this.loosened(agentId, modeBefore);
    await this.host.appendTimelineItem(agentId, {
      type: "notification",
      level: "info",
      message: `Continued on “${this.connectionName(provider)}”.${resume ? PICKING_UP : ""}`,
    });
    if (historyLost) {
      await this.host.appendTimelineItem(agentId, {
        type: "notification",
        level: "warning",
        message: `“${this.connectionName(
          provider,
        )}” can't receive this chat's earlier messages, so it starts without them. The full history stays saved in this chat.`,
      });
    }
    return resume;
  }

  /**
   * Put this chat on Amble Routing at the person's request. The routing list decides the starting
   * connection (`start`, from `resolveRoutingStart`); the chat keeps its ID, timeline and workspace
   * and moves there like `continueOnProvider` does, then becomes a routed chat: later failures and
   * limits fail over along the list instead of staying on one connection. Automatic switching turns
   * off, because a chat uses Amble Routing or Automatic, never both.
   */
  async continueOnRouting(
    agentId: string,
    start: RoutingStart,
    options?: PersonSwitchOptions & RoutingContinuationAdmission,
  ): Promise<void> {
    const { resumeCutOffTurn, ...admission } = options ?? {};
    const existing = this.host.requireSessionAgent(agentId);
    if (this.isRouted(agentId))
      throw providerContinuationError(
        "SAME_PROVIDER",
        "This conversation already uses Amble Routing.",
      );
    await this.moveThenCarryOn(agentId, resumeCutOffTurn, (cutOff) =>
      this.applyRoutingContinuation(existing, start, { admission, cutOff }),
    );
  }

  private async applyRoutingContinuation(
    existing: ActiveManagedAgent,
    start: RoutingStart,
    { admission, cutOff }: { admission: RoutingContinuationAdmission; cutOff: boolean },
  ): Promise<boolean> {
    const agentId = existing.id;
    const modeBefore = this.modeOf(agentId);
    const owned =
      admission?.routingEntryBlocked !== true && this.host.mayApplyOwnedRoutingEntry(existing);
    const savedMode = owned ? start.modeId : undefined;
    const currentId = this.routingCurrentModeId(existing);
    const assertEntryMode = (released?: boolean) => {
      if (!released && this.host.agents.get(agentId) !== existing)
        throw new Error("AGENT_KEY_CONTINUATION_CANCELED");
      this.assertRoutingEntryAuthority(existing, currentId);
    };
    if (start.providerId === existing.provider) {
      this.assertProviderContinuationIdle(existing);
      const choice = savedMode
        ? await this.safeModeChoice(existing, existing.provider, { savedMode, preferCurrent: true })
        : undefined;
      const modeId = choice?.kind === "set" ? choice.modeId : currentId;
      const model = start.modelId || undefined;
      const changesModel =
        model && model !== (existing.runtimeInfo?.model ?? existing.config.model);
      if (owned && (modeId !== currentId || changesModel)) {
        await this.host.reloadAgentSession(
          agentId,
          {
            ...(model ? { model } : {}),
            ...(modeId ? { modeId } : {}),
          },
          {
            ...admission,
            directKeyAdmission: (released) => {
              admission?.directKeyAdmission?.(released);
              if (!released) this.assertProviderContinuationIdle(existing);
              assertEntryMode(released);
            },
          },
        );
      }
    } else {
      await this.forkOntoRoutingStart(existing, start, savedMode, assertEntryMode, admission);
    }
    this.enrollRoutedChat(agentId, start.enrollment);
    await this.host.autoRestart?.cancel(agentId);
    await this.host.runLifecycleMutation(agentId, () =>
      this.host.writeLabels(agentId, routingCreationLabels({ entryId: start.enrollment.entryId })),
    );
    const resume = cutOff && !this.loosened(agentId, modeBefore);
    await this.host.appendTimelineItem(agentId, {
      type: "notification",
      level: "info",
      message: `Continued on Amble Routing, starting with “${this.connectionName(
        start.providerId,
      )}”.${resume ? PICKING_UP : ""}`,
    });
    return resume;
  }

  /**
   * Whether the chat's last turn failed and still waits for someone to carry it on. A waiting
   * approval or a running turn means there is nothing for the host to start.
   */
  async wasCutOff(agentId: string): Promise<boolean> {
    const agent = this.host.getAgent(agentId);
    if (!agent?.lastError || agent.pendingPermissions.size > 0) return false;
    if (this.host.hasInFlightRun(agentId)) return false;
    return lastTurnWasCutOff(agent.lastError, await this.host.getTimelineRows(agentId));
  }

  private modeOf(agentId: string): string | undefined {
    const agent = this.host.getAgent(agentId);
    return agent?.currentModeId ?? agent?.config.modeId ?? undefined;
  }

  /** Whether the move left the chat asking for less than before, or in a mode nobody can rank. */
  private loosened(agentId: string, before: string | undefined): boolean {
    const after = this.modeOf(agentId);
    if (after === before) return false;
    if (!after) return true;
    const rank = modeRestrictiveness({ id: after });
    return rank === null || rank < (before ? (modeRestrictiveness({ id: before }) ?? 3) : 3);
  }

  /**
   * Runs a person's move and, when the chat was cut off, asks the connection it is now on to
   * finish the request. The chat is claimed first, so two quick picks cannot send it twice.
   * `move` answers whether to carry on.
   */
  async moveThenCarryOn(
    agentId: string,
    runOptions: AgentRunOptions | undefined,
    move: (cutOff: boolean) => Promise<boolean>,
  ): Promise<void> {
    let claimed = false;
    if (runOptions && !this.pickingUp.has(agentId) && (await this.wasCutOff(agentId))) {
      claimed = !this.pickingUp.has(agentId);
      if (claimed) this.pickingUp.add(agentId);
    }
    let carryOn = false;
    try {
      carryOn = (await move(claimed)) && claimed;
    } finally {
      if (claimed && !carryOn) this.pickingUp.delete(agentId);
    }
    if (carryOn) this.continueCutOffTurn(agentId, runOptions);
  }

  /**
   * Nothing replays the person's message: the new session already holds the history. Any waiting
   * automatic continuation is dropped first, so the request is not picked up a second time later.
   * A failure there is an ordinary turn with its own switching and limit handling.
   */
  private continueCutOffTurn(agentId: string, runOptions: AgentRunOptions | undefined): void {
    this.retireAccountContinuation(agentId);
    const send = async () => {
      await this.host.autoRestart?.cancel(agentId);
      const agent = this.host.getAgent(agentId);
      if (!agent || agent.pendingPermissions.size > 0 || this.host.hasInFlightRun(agentId)) return;
      await this.host.continueAgent(agentId, SWITCH_CONTINUE_PROMPT, runOptions);
    };
    this.host.trackBackgroundTask(
      send()
        .catch((error) => {
          this.host.logger.warn(
            { agentId, ...keySwitchErrorDiagnostic(error) },
            "agent.switch_continue_failed",
          );
        })
        .finally(() => this.pickingUp.delete(agentId)),
    );
  }

  private async forkOntoRoutingStart(
    existing: ActiveManagedAgent,
    start: RoutingStart,
    savedMode: string | undefined,
    assertEntryMode: (released?: boolean) => void,
    admission?: RoutingContinuationAdmission,
  ): Promise<void> {
    const { provider, safeMode } = await this.preflightProviderContinuation(
      existing,
      start.providerId,
      { routingModeId: savedMode },
    );
    this.retireAccountContinuation(existing.id);
    await this.host.reloadAgentSession(
      existing.id,
      {
        model: start.modelId || undefined,
        modeId: safeMode.kind === "set" ? safeMode.modeId : undefined,
        thinkingOptionId: undefined,
        providerOptions: undefined,
      },
      {
        ...admission,
        directKeyProvider: provider,
        providerContinuation: true,
        ...(savedMode
          ? {
              directKeyAdmission: (released) => {
                admission?.directKeyAdmission?.(released);
                assertEntryMode(released);
              },
            }
          : {}),
      },
    );
  }

  /** Every refusal `continueOnProvider` can decide before the chat leaves its session. */
  async preflightProviderContinuation(
    existing: ActiveManagedAgent,
    selected: string,
    options?: { waitForTurn?: boolean; routingModeId?: string | undefined },
  ): Promise<{
    provider: string;
    safeMode: Awaited<ReturnType<AccountSwitchCoordinator["safeModeChoice"]>>;
  }> {
    const provider = this.continuationReloadProvider(existing, selected);
    if (options?.waitForTurn && !existing.pendingPermissions.size) {
      // A chat moving itself finishes its reply first; only unrelated busy state refuses.
    } else {
      this.assertProviderContinuationIdle(existing);
    }
    if (!(await this.host.getProviderAvailability(provider)).available)
      throw providerContinuationError(
        "PROVIDER_UNAVAILABLE",
        `“${this.connectionName(provider)}” is not available on this computer.`,
      );
    const safeMode = await this.safeModeChoice(existing, provider, {
      savedMode: options?.routingModeId,
    });
    if (safeMode.kind === "unmapped")
      throw providerContinuationError(
        "MODE_UNMAPPED",
        safeMode.unclassifiedSourceMode
          ? `Amble could not verify the approval restrictions for this chat’s “${safeMode.unclassifiedSourceMode}” mode. Select a source mode with known approval restrictions and retry, or start a new chat on the target connection.`
          : `“${this.connectionName(provider)}” has no permission mode as strict as this chat's. Pick another connection or review the current permission mode before retrying.`,
      );
    return { provider, safeMode };
  }

  /**
   * Read-only answer to "could this chat continue on that provider now?" using the exact refusals
   * of `continueOnProvider`. Nothing is closed, reloaded or sent. `waitForTurn` treats a running
   * reply as acceptable because the caller will switch once it ends.
   */
  async assessProviderContinuation(
    agentId: string,
    provider: string,
    options?: { waitForTurn?: boolean },
  ): Promise<ProviderContinuationAssessment> {
    try {
      const existing = this.host.requireSessionAgent(agentId);
      await this.preflightProviderContinuation(existing, provider, options);
      return { eligible: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const match = /^(AGENT_PROVIDER_CONTINUATION_[A-Z_]+): ([\s\S]*)$/.exec(message);
      // Only host-authored diagnostics are repeated; anything else gets a fixed sentence.
      return match
        ? { eligible: false, code: match[1], reason: match[2] }
        : {
            eligible: false,
            code: AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES.PROVIDER_UNAVAILABLE,
            reason: "This conversation cannot continue on that provider right now.",
          };
    }
  }

  async setAutoKeyFailover(agentId: string, enabled: boolean): Promise<void> {
    if (enabled && this.isRouted(agentId))
      throw new Error(
        `${AGENT_KEY_DIAGNOSTIC_CODES.AUTOMATIC_UNAVAILABLE}: This conversation uses Amble Routing, which replaces Automatic switching.`,
      );
    const switching = this.host.accountContinuations.get(agentId)?.switching;
    // The person changed how this chat switches: count its account changes from now.
    this.switchLoop.clear(agentId);
    if (!enabled) {
      this.retireAccountContinuation(agentId);
      await this.host.autoRestart?.cancel(agentId);
    }
    const agent = this.host.getAgent(agentId);
    if (!agent) throw new Error(`Unknown agent '${agentId}'`);
    if (!providerSwitchingSource(this.host.providerDefinitions.get(agent.provider))) {
      throw new Error(
        `${AGENT_KEY_DIAGNOSTIC_CODES.AUTOMATIC_UNAVAILABLE}: Automatic switching requires saved keys or separate native accounts for the same model service.`,
      );
    }
    const patch = { "lyre.keys.autoFailover": enabled ? "true" : "false" };
    if (switching)
      await this.host.runLifecycleMutation(agentId, () => this.host.writeLabels(agentId, patch));
    else await this.host.setLabels(agentId, patch);
  }

  nextDirectKey(
    provider: string,
    labels: Record<string, string>,
    continuation?: AccountContinuation,
    isCooling: (id: string) => boolean = (id) => this.isCooling(id, model),
    model?: string,
    rank: (ids: string[]) => string[] | null = (ids) =>
      this.host.credentialPoolBridge?.rank?.(ids, provider) ?? null,
  ): string | null {
    const selection = getAutomaticKeySelection(labels);
    const definition = this.host.providerDefinitions.get(provider);
    const poolFor = (source: string) => {
      const switchingSource = source.startsWith("connections:")
        ? connectionSwitchingSource
        : providerSwitchingSource;
      return distinctSwitchingProviders(
        selectAutomaticKeys(
          orderAutomaticKeys(
            Array.from(this.host.providerDefinitions.entries())
              .filter(
                ([id, candidate]) =>
                  switchingSource(candidate) === source &&
                  candidate.enabled &&
                  this.host.providerEnabled.get(id) !== false,
              )
              .map(([id, candidate]) => ({ id, cliAccountKey: candidate.cliAccountKey })),
            getAutomaticKeyOrder(labels),
          ),
          source,
          selection,
        ),
      );
    };
    let source = activeConnectionSwitchingSource(definition, selection);
    if (!source) return null;
    let ordered = poolFor(source);
    // A saved combined list can name only connections that were since removed. It then selects
    // nobody and hides the real pool, so no switch is ever offered. Fall back to the legacy pool.
    const legacySource = providerSwitchingSource(definition);
    if (!ordered.length && legacySource && legacySource !== source) {
      const legacyPool = poolFor(legacySource);
      if (legacyPool.length) {
        source = legacySource;
        ordered = legacyPool;
      }
    }
    const currentHome = this.host.providerDefinitions.get(provider)?.cliAccountKey;
    const index = ordered.findIndex(
      (key) => key.id === provider || (currentHome && key.cliAccountKey === currentHome),
    );
    if (index < 0 && !(selection && Object.hasOwn(selection, source))) return null;
    let coolingFallback: string | null = null;
    const walk = this.failoverWalk(ordered, index, labels, rank);
    for (const next of walk) {
      // A revoked or suspended grant stays out of rotation until a new sign-in (a dead grant).
      if (this.isDead(next.id)) continue;
      if (
        next.id !== provider &&
        (!currentHome || next.cliAccountKey !== currentHome) &&
        (!continuation ||
          (continuation.providers.has(next.id) &&
            !continuation.attempted.has(next.id) &&
            (!next.cliAccountKey || !continuation.attemptedHomes.has(next.cliAccountKey))))
      ) {
        if (!isCooling(next.id)) return next.id;
        coolingFallback ??= next.id;
      }
    }
    return coolingFallback;
  }

  private isDead(id: string): boolean {
    const saved = this.host.credentialPoolBridge?.health?.(id);
    return saved ? saved === "dead" : this.host.providerKeyHealth.isDead(id);
  }

  private isCooling(id: string, model?: string): boolean {
    const saved = this.host.credentialPoolBridge?.health?.(id, model);
    return saved ? saved !== "ready" : this.host.providerKeyHealth.isCooling(id, model);
  }

  recordSuccess(agent: ActiveManagedAgent): void {
    this.host.providerKeyHealth.recordSuccess(agent.provider);
    this.host.credentialPoolBridge?.recordSuccess?.(
      agent.provider,
      agent.runtimeInfo?.model ?? agent.config.model ?? undefined,
    );
  }

  /** A chat's own order wins. Otherwise the computer's pool order and strategy decide. */
  private failoverWalk<T extends { id: string }>(
    ordered: readonly T[],
    index: number,
    labels: Record<string, string>,
    rank: (ids: string[]) => string[] | null,
  ): T[] {
    const ranked = getAutomaticKeyOrder(labels).length ? null : rank(ordered.map((key) => key.id));
    if (ranked) return ranked.flatMap((id) => ordered.find((key) => key.id === id) ?? []);
    return ordered.map((_, offset) => ordered[(index + offset + 1) % ordered.length]);
  }

  /** Sampled once per failure, so the admission re-check cannot disagree with the choice. */
  private sampledRank(currentId: string): (ids: string[]) => string[] | null {
    let sampled: { ids: string; order: string[] | null } | undefined;
    return (ids) => {
      const key = JSON.stringify(ids);
      if (sampled?.ids !== key)
        sampled = {
          ids: key,
          order: this.host.credentialPoolBridge?.rank?.(ids, currentId) ?? null,
        };
      return sampled.order;
    };
  }

  connectionFailureDescription(name: string, failure: string, limit?: ProviderLimitSignal): string {
    const kind = limit?.kind ?? classifyProviderFailure(failure)?.kind;
    if (kind === "billing") return `“${name}” has no remaining credits.`;
    if (kind === "usage") return `“${name}” has reached its usage limit.`;
    if (kind === "rate") return `“${name}” has reached a rate limit.`;
    return `“${name}” could not authenticate or authorize this request.`;
  }

  connectionName(provider: string): string {
    return this.host.providerDefinitions.get(provider)?.label?.trim() || provider;
  }

  private failureResetAt(failure: string, limit?: ProviderLimitSignal): number | null {
    return limit?.resetsAt ?? classifyProviderFailure(failure, Date.now(), limit)?.resetAt ?? null;
  }

  async failoverAfterTurnFailure(
    agent: ActiveManagedAgent,
    failure: string,
    continuation: AccountContinuation,
    options?: AgentRunOptions,
    autonomous = false,
    limit?: ProviderLimitSignal,
  ): Promise<ActiveManagedAgent | null> {
    if (this.host.agents.get(agent.id) !== agent) return null;
    const held = this.heldByLimitPolicy(agent, failure, limit);
    if (held) {
      await this.holdOnLimit(agent, failure, continuation, options, held, limit);
      return null;
    }
    if (!this.host.shouldFailoverDirectKey(agent, failure, limit)) return null;
    if (this.isRouted(agent.id))
      return this.routingFailover(agent, failure, continuation, options, limit);
    const assertCurrent = await this.admitAccountFailover(agent, continuation, options);
    if (!assertCurrent) return null;
    const previousName = this.connectionName(agent.provider);
    const failureDetail = classifyProviderFailure(failure, Date.now(), limit);
    const model = agent.runtimeInfo?.model ?? agent.config.model ?? undefined;
    const plan = planPoolRecovery({
      message: failure,
      model,
      service: this.host.credentialPoolBridge?.service?.(agent.provider),
      oauth: Boolean(this.host.providerDefinitions.get(agent.provider)?.cliAccountKey),
      retriedSame: continuation.retriedSame?.has(agent.provider) === true,
      refreshTried: continuation.refreshedPooled?.has(agent.provider) === true,
    });
    const limitInfo = await this.limitWithReset(agent, failure, limit);
    (continuation.failureLimits ??= new Map()).set(agent.provider, limitInfo);
    this.switchLoop.noteLimit(agent.id, agent.provider, limitInfo);
    if (plan.action === "defer-fallback") {
      // A shared upstream is throttled; another key from the same aggregator hits the same wall.
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "warning",
        message: `${AGENT_KEY_DIAGNOSTIC_CODES.FAILOVER_NO_KEY}: “${previousName}” is limited by the provider's own upstream, so another saved key would hit the same limit. Wait a moment, then continue.`,
      });
      return null;
    }
    if (plan.action === "retry-same") {
      // The first 429 retries the same connection once; a second one rotates.
      (continuation.retriedSame ??= new Set()).add(agent.provider);
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "info",
        message: `“${previousName}” was rate limited. Retrying once before switching.`,
      });
      return agent;
    }
    if (plan.action === "refresh-then-rotate" && this.host.credentialPoolBridge) {
      // A pooled login is refreshed by the pool; retry once on the
      // same connection with the new token, and rotate only if refresh fails or the retry fails.
      (continuation.refreshedPooled ??= new Set()).add(agent.provider);
      if (await this.host.credentialPoolBridge.refresh(agent.provider)) {
        await this.host.appendTimelineItem(agent.id, {
          type: "notification",
          level: "info",
          message: `“${previousName}” sign-in was refreshed. Retrying once before switching.`,
        });
        return agent;
      }
    }
    if (plan.action === "rotate" || plan.action === "refresh-then-rotate") {
      // Without the pool, the vendor CLI owns OAuth refresh and a 401 rotates after its own retry.
      // One record: the pool's when it holds the connection, so Reset status there clears it.
      if (!this.host.credentialPoolBridge?.recordBench(agent.provider, plan.bench, model))
        this.host.providerKeyHealth.recordBench(agent.provider, plan.bench, model);
    } else if (failureDetail) {
      this.host.providerKeyHealth.recordFailure(
        agent.provider,
        failureDetail.kind,
        failureDetail.resetAt,
      );
    }
    // Health is sampled once so the admission re-check below cannot disagree with this
    // decision when a cooldown expires or another conversation changes it mid-switch.
    const coolingSnapshot = new Map<string, boolean>();
    const isCooling = (id: string): boolean => {
      let cooling = coolingSnapshot.get(id);
      if (cooling === undefined) {
        cooling = this.isCooling(id, model);
        coolingSnapshot.set(id, cooling);
      }
      return cooling;
    };
    const rank = this.sampledRank(agent.provider);
    const nextKey = this.nextDirectKey(
      agent.provider,
      agent.labels,
      continuation,
      isCooling,
      model,
      rank,
    );
    const nextName = nextKey ? this.connectionName(nextKey) : null;
    const reason = this.connectionFailureDescription(previousName, failure, limit);
    const resetAt = this.failureResetAt(failure, limit);
    const resetHint = resetAt
      ? ` The provider's reported reset is about ${new Date(resetAt).toISOString()}.`
      : "";
    if (!nextKey) {
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "warning",
        message: `${AGENT_KEY_DIAGNOSTIC_CODES.FAILOVER_NO_KEY}: ${reason} No eligible untried connection is available.${resetHint} Check or add an account or key, then continue.`,
      });
      await this.planAutoRestart(agent, continuation, options, "automatic", () =>
        this.automaticLimitedAccounts(continuation),
      );
      return null;
    }
    if (await this.stopSwitchLoop(agent, nextKey, continuation, options, "automatic")) return null;
    await this.host.appendTimelineItem(agent.id, {
      type: "notification",
      level: "info",
      message: `AGENT_ACCOUNT_FORK: ${reason} Switching to “${nextName}”…`,
    });
    if (this.host.agents.get(agent.id) !== agent) return null;
    const from = agent.provider;
    try {
      assertCurrent();
      continuation.switching = true;
      continuation.attempted.add(nextKey);
      const replacement = await this.host.reloadAgentSession(
        agent.id,
        { model: agent.runtimeInfo?.model ?? agent.config.model },
        {
          directKeyProvider: nextKey,
          interruptedRequest: true,
          initializationAdmission: options?.initializationAdmission,
          directKeyAdmission: (released) => {
            assertCurrent(released);
            // The current agent may still describe the original API connection.
            // Fence the actual replacement identity across every reload await.
            const proposed = { ...agent.config, provider: nextKey };
            options?.initializationAdmission?.assertCurrent({
              agentId: agent.id,
              config: proposed,
              launchConfig: proposed,
              workspaceId: agent.workspaceId,
              owner: agent.owner,
              labels: agent.labels,
            });
            this.host.requireEnabledProvider(nextKey);
            if (
              !released &&
              this.nextDirectKey(
                agent.provider,
                agent.labels,
                {
                  ...continuation,
                  attempted: new Set([...continuation.attempted].filter((id) => id !== nextKey)),
                },
                isCooling,
                model,
                rank,
              ) !== nextKey
            )
              throw new Error("AGENT_KEY_CONTINUATION_CANCELED");
          },
        },
      );
      if (!replacement.session) return null;
      this.switchLoop.record(agent.id, from, nextKey);
      continuation.switching = false;
      if (this.host.accountContinuations.get(agent.id) !== continuation) return null;
      // A different key id forks the chat, so say what the replacement leaves behind.
      const lost = nextKey === from ? "" : ` ${FORK_LOST_LINE}`;
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "info",
        message: autonomous
          ? `Switched to “${nextName}”. Continuing the interrupted work.${lost}`
          : `Switched to “${nextName}”. Continuing the interrupted request.${lost}`,
      });
      return this.host.requireSessionAgent(agent.id);
    } catch (error) {
      this.host.logger.warn(
        {
          agentId: agent.id,
          code: AGENT_KEY_DIAGNOSTIC_CODES.FAILOVER_FAILED,
          ...keySwitchErrorDiagnostic(error),
        },
        "agent.key_failover_failed",
      );
      await this.appendFailedFailoverNotice(agent, {
        type: "notification",
        level: "warning",
        message: `${AGENT_KEY_DIAGNOSTIC_CODES.FAILOVER_FAILED}: Could not switch from “${previousName}” to “${nextName}”. Check your provider accounts or keys, then retry.`,
      }).catch(() => {});
      return null;
    } finally {
      continuation.switching = false;
    }
  }

  /**
   * The cap on account changes across requests (`switch-loop-guard.ts`). When it stops this move,
   * say so, and ask Auto Restart to continue no earlier than the time the cap lifts.
   */
  private async stopSwitchLoop(
    agent: ActiveManagedAgent,
    to: string,
    continuation: AccountContinuation,
    options: AgentRunOptions | undefined,
    source: "routing" | "automatic",
  ): Promise<boolean> {
    const until = this.switchLoop.blockedUntil(agent.id, agent.provider, to);
    if (until === null) return false;
    const time = new Date(until).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
    await this.host.appendTimelineItem(agent.id, {
      type: "notification",
      level: "warning",
      message: `${
        AGENT_KEY_DIAGNOSTIC_CODES.FAILOVER_LOOP
      }: This chat changed accounts ${SWITCH_LOOP_LIMIT} times in the last ${
        SWITCH_LOOP_WINDOW_MS / 60_000
      } minutes and kept hitting limits, so Amble stopped switching. It stays on “${this.connectionName(
        agent.provider,
      )}” and can switch again after about ${time}.`,
    });
    await this.planAutoRestart(agent, continuation, options, source, () =>
      this.loopLimitedAccounts(agent.id, until),
    );
    return true;
  }

  /** Every account this chat hit in the window, none resetting before the cap lifts. */
  private loopLimitedAccounts(agentId: string, notBefore: number): LimitedAccount[] | null {
    const accounts: LimitedAccount[] = [];
    for (const [provider, limit] of this.switchLoop.limits(agentId)) {
      if (limit.reason === "authentication") continue;
      if (limit.reason === "error") return null;
      accounts.push({
        name: this.connectionName(provider),
        reason: limit.reason,
        ...(limit.resetsAt !== undefined ? { resetsAt: Math.max(limit.resetsAt, notBefore) } : {}),
      });
    }
    return accounts;
  }

  /**
   * The failure's limit. A usage limit whose text carries no time takes the reset from the
   * account's live usage windows or usage report (`features/providers/usage-resets`).
   */
  private async limitWithReset(
    agent: ActiveManagedAgent,
    failure: string,
    signal?: ProviderLimitSignal,
  ): Promise<LimitInfo> {
    const info = parseLimitInfo({ message: failure, now: Date.now(), signal });
    if (info.reason !== "usage" || info.resetsAt !== undefined || !this.host.usageResets)
      return info;
    const resolved = await this.host.usageResets.resolve({
      connectionId: agent.provider,
      agentId: agent.id,
      failure: { message: failure },
    });
    return resolved ? { ...info, resetsAt: resolved.resetsAt } : info;
  }

  /**
   * Every connection this request tried, when each failed on a limit or sign-in. Null when one
   * failed for anything else, so waiting for a reset is not the answer.
   */
  private automaticLimitedAccounts(continuation: AccountContinuation): LimitedAccount[] | null {
    const accounts: LimitedAccount[] = [];
    for (const [provider, limit] of continuation.failureLimits ?? []) {
      if (limit.reason === "authentication") continue;
      if (limit.reason === "error") return null;
      accounts.push({
        name: this.connectionName(provider),
        reason: limit.reason,
        ...(limit.resetsAt !== undefined ? { resetsAt: limit.resetsAt } : {}),
      });
    }
    return accounts;
  }

  /**
   * Ask Auto Restart to continue this chat when its soonest account resets. Only for the request
   * that is still current, and never for a run that carries its own delivery rules.
   */
  private async planAutoRestart(
    agent: ActiveManagedAgent,
    continuation: AccountContinuation,
    options: AgentRunOptions | undefined,
    source: AutoRestartRequest["source"],
    limitedAccounts: () => LimitedAccount[] | null,
  ): Promise<void> {
    const autoRestart = this.host.autoRestart;
    if (!autoRestart || agent.config.internal) return;
    if (options?.suppressRoutineCompletion || options?.deferSystemNotifications) return;
    if (!waitsOnLimit(this.limitPolicy(agent))) return;
    const isCurrent = () =>
      this.host.accountContinuations.get(agent.id) === continuation &&
      this.host.agents.get(agent.id) === agent &&
      (source === "same-account" || this.accountSwitchingEnabled(agent.id, agent.labels));
    const accounts = limitedAccounts();
    if (!accounts) return;
    await autoRestart.plan({
      agentId: agent.id,
      providerId: agent.provider,
      source,
      accounts,
      isCurrent,
    });
  }

  /** The chat's "When a limit is hit" policy; null when Auto Restart is off or none applies. */
  private limitPolicy(agent: ActiveManagedAgent): LimitPolicy | null {
    const autoRestart = this.host.autoRestart;
    if (!autoRestart) return null;
    const switching = this.accountSwitchingEnabled(agent.id, agent.labels);
    if (!autoRestart.limitPolicy) return switching ? "switch-then-wait" : null;
    return autoRestart.limitPolicy({
      labels: agent.labels,
      workspaceId: agent.workspaceId ?? null,
      switching,
    });
  }

  /**
   * The policy, when it rather than switching answers this failure: a usage limit on a chat set
   * to wait or ask, or on a chat with no switching list. Request throttling, billing and sign-in
   * failures are left to the ordinary paths.
   */
  private heldByLimitPolicy(
    agent: ActiveManagedAgent,
    failure: string,
    signal?: ProviderLimitSignal,
  ): LimitPolicy | null {
    if (
      agent.config.internal ||
      classifyProviderFailure(failure, Date.now(), signal)?.kind !== "usage"
    )
      return null;
    const policy = this.limitPolicy(agent);
    if (!policy || policy === "wait" || policy === "ask") return policy;
    return this.host.shouldFailoverDirectKey(agent, failure, signal) ? null : policy;
  }

  /** Whether a failed turn is one this coordinator acts on: a switch, or a limit policy. */
  handlesTurnFailure(
    agent: ActiveManagedAgent,
    failure: string,
    signal?: ProviderLimitSignal,
  ): boolean {
    // Another account cannot lift the host's own cap.
    if (isSpendLimitRefusal(failure)) return false;
    return (
      this.host.shouldFailoverDirectKey(agent, failure, signal) ||
      this.heldByLimitPolicy(agent, failure, signal) !== null
    );
  }

  /** The chat stays on its account: wait for the reset, or say when it is and let them choose. */
  private async holdOnLimit(
    agent: ActiveManagedAgent,
    failure: string,
    continuation: AccountContinuation,
    options: AgentRunOptions | undefined,
    policy: LimitPolicy,
    signal?: ProviderLimitSignal,
  ): Promise<void> {
    if (!waitsOnLimit(policy) && policy !== "ask") return;
    const limit = await this.limitWithReset(agent, failure, signal);
    const name = this.connectionName(agent.provider);
    if (policy === "ask") {
      const back =
        limit.resetsAt !== undefined
          ? ` Usage returns at ${formatResetTime(limit.resetsAt, { now: Date.now() })}.`
          : " The provider did not say when usage returns.";
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "info",
        message: `“${name}” has reached its usage limit.${back} Send a message to continue, or switch the account.`,
      });
      return;
    }
    await this.planAutoRestart(agent, continuation, options, "same-account", () => [
      {
        name,
        reason: "usage",
        ...(limit.resetsAt !== undefined ? { resetsAt: limit.resetsAt } : {}),
      },
    ]);
  }

  /**
   * A turn the provider started on its own (a background wake, a finished task) has no prompt
   * stream to retry, so the foreground failover loop never sees its failure. Run the same
   * admission and switch here, without replaying anything: the next message continues on the
   * replacement account. Foreground turns keep their own continuation and are never touched.
   */
  onAutonomousTurnFailed(
    agent: ActiveManagedAgent,
    event: Extract<AgentStreamEvent, { type: "turn_failed" }>,
  ): void {
    const failure = turnFailureText(event);
    if (!this.handlesTurnFailure(agent, failure, event.limit)) return;
    this.host.trackBackgroundTask(
      this.failoverAfterAutonomousTurnFailure(agent, failure, event.limit).catch((error) => {
        this.host.logger.warn(
          { agentId: agent.id, ...keySwitchErrorDiagnostic(error) },
          "agent.key_failover_autonomous_failed",
        );
      }),
    );
  }

  async failoverAfterAutonomousTurnFailure(
    agent: ActiveManagedAgent,
    failure: string,
    signal?: ProviderLimitSignal,
  ): Promise<void> {
    if (this.host.accountContinuations.has(agent.id)) return;
    if (this.host.agents.get(agent.id) !== agent) return;
    // A wait policy plans a continuation even when the chat has no switching list; the
    // foreground path already handles that, and an autonomous turn must reach it too.
    const held = this.heldByLimitPolicy(agent, failure, signal);
    if (!held && !this.host.shouldFailoverDirectKey(agent, failure, signal)) return;
    const continuation: AccountContinuation = {
      providers: new Set(this.host.providerDefinitions.keys()),
      attempted: new Set(),
      attemptedHomes: new Set(),
      onSettled: new Set(),
      switching: false,
      steers: [],
      startedAt: Date.now(),
      agent,
    };
    this.host.accountContinuations.set(agent.id, continuation);
    let switched: ActiveManagedAgent | null = null;
    try {
      switched = await this.failoverAfterTurnFailure(
        agent,
        failure,
        continuation,
        undefined,
        true,
        signal,
      );
    } finally {
      if (this.host.accountContinuations.get(agent.id) === continuation)
        this.retireAccountContinuation(agent.id);
    }
    // No prompt stream was waiting on this turn, so nothing resumes it. Continue once on the
    // replacement account; a failure there is an ordinary foreground turn with its own failover.
    if (switched) {
      this.host.trackBackgroundTask(
        this.host.continueAgent(agent.id, AUTONOMOUS_CONTINUE_PROMPT).catch((error) => {
          this.host.logger.warn(
            { agentId: agent.id, ...keySwitchErrorDiagnostic(error) },
            "agent.key_failover_autonomous_continue_failed",
          );
        }),
      );
    }
  }

  /** Shared safety gate for every automatic switch. Null means the switch must not happen. */
  async admitAccountFailover(
    agent: ActiveManagedAgent,
    continuation: AccountContinuation,
    options?: AgentRunOptions,
  ): Promise<((released?: boolean) => void) | null> {
    const declined = (reason: string): null => {
      // Switching is silent when declined, so say why; never include provider text.
      this.host.logger.info({ agentId: agent.id, reason }, "agent.key_failover_declined");
      return null;
    };
    if (agent.pendingPermissions.size || agent.inFlightPermissionResponses.size)
      return declined("pending-permission");
    // Both callers reach this only after the turn failed on an account limit or auth failure, so
    // children still marked running belong to that same exhausted account and cannot make
    // progress. Declining here left a chat stuck on the dead key forever (the children never
    // clear on their own). The reload that performs the switch closes the old session and marks
    // them canceled, so they are not a reason to refuse.
    const strandedChildren = (await this.host.providerSubagents.list(agent.id)).filter(
      (child) => child.status === "running",
    ).length;
    if (strandedChildren > 0)
      this.host.logger.info(
        { agentId: agent.id, strandedChildren },
        "agent.key_failover_ending_running_subagents",
      );
    const assertCurrent = this.accountContinuationAdmission(agent, continuation, options);
    try {
      assertCurrent();
      const turnSafety =
        agent.session.getAccountFailoverTurnSafety ?? agent.session.getIdleRuntimeReleaseSafety;
      if (await stillBusyAfterSettling(turnSafety?.bind(agent.session), assertCurrent)) {
        await this.host
          .appendTimelineItem(agent.id, {
            type: "notification",
            level: "warning",
            message: `${AGENT_KEY_DIAGNOSTIC_CODES.FAILOVER_FAILED}: “${this.connectionName(
              agent.provider,
            )}” reached its limit, but this chat is still busy, so Amble did not switch accounts. Stop the chat, then continue.`,
          })
          .catch(() => {});
        return declined("runtime-busy");
      }
      await options?.assertAdmissionCurrent?.();
      assertCurrent();
    } catch {
      return declined("admission-changed");
    }
    return assertCurrent;
  }

  /**
   * Routing state is host storage. Whatever labels the caller sent, none may claim it; the display
   * labels are written here, from the host's own enrollment.
   */
  withHostRoutingLabels(options: CreateAgentOptions): CreateAgentOptions {
    const mirror =
      options.routing && this.host.ambleRouting
        ? routingCreationLabels({ entryId: options.routing.entryId })
        : {};
    return { ...options, labels: { ...stripRoutingLabels(options.labels), ...mirror } };
  }

  enrollRoutedChat(agentId: string, routing: RoutingEnrollment | undefined): void {
    if (!this.host.ambleRouting) return;
    if (routing)
      this.host.ambleRouting.chats.set(agentId, {
        entryId: routing.entryId,
        services: [routing.service],
        strategy: routing.strategy,
        ...(routing.modeCeiling !== undefined ? { modeCeiling: routing.modeCeiling } : {}),
      });
    else this.host.ambleRouting.chats.leave(agentId);
  }

  /** Host storage decides; a chat label never does. */
  isRouted(agentId: string): boolean {
    return this.host.ambleRouting?.chats.has(agentId) === true;
  }

  /**
   * Stop routing a chat (an explicit manual model or connection choice). The chat keeps its
   * history and the connection it is on; the display labels are removed.
   */
  async leaveRouting(agentId: string): Promise<void> {
    await this.leaveRoutingWith(agentId, (write) => this.host.runLifecycleMutation(agentId, write));
  }

  /**
   * `leaveRouting` for a caller that already holds the chat's lifecycle lane (for example the
   * manual model change). Queueing a second mutation behind the caller's own would wait on itself
   * forever, so the label write runs in the caller's turn.
   */
  async leaveRoutingWithinMutation(agentId: string): Promise<void> {
    await this.leaveRoutingWith(agentId, (write) => write());
  }

  private async leaveRoutingWith(
    agentId: string,
    run: (write: () => Promise<unknown>) => Promise<unknown>,
  ): Promise<void> {
    if (!this.host.ambleRouting?.chats.leave(agentId)) return;
    this.failedStarts.clear(agentId);
    this.retireAccountContinuation(agentId);
    // Not awaited: this can run inside the chat's lifecycle lane. Cancelling takes effect now.
    void this.host.autoRestart?.cancel(agentId);
    const labels = this.host.agents.get(agentId)?.labels ?? {};
    const stale = Object.keys(labels).filter((key) => key.startsWith("lyre.routing."));
    if (stale.length === 0) return;
    await run(() =>
      this.host.writeLabels(agentId, Object.fromEntries(stale.map((key) => [key, null]))),
    );
  }

  /** Where a new `amble-routing` chat starts; null when routing is off or no entry can run. */
  getRoutingModeCeiling(agentId: string): number | undefined {
    return this.host.ambleRouting?.chats.get(agentId)?.modeCeiling;
  }

  resolveRoutingStart(strategy?: AmbleRoutingStrategy): RoutingStart | null {
    return this.host.ambleRouting?.resolveCreationStart(strategy) ?? null;
  }

  /**
   * The chat's routing state. The service the chat is on always holds its history, even when a
   * client created the chat with only the routing label, so consent can never be skipped.
   */
  routingChatState(agent: ActiveManagedAgent) {
    const chat = this.host.ambleRouting?.chats.get(agent.id) ?? {
      currentEntryId: null,
      usedServices: new Set<string>(),
    };
    const current = this.describeRoutingConnection(agent.provider)?.service;
    const backupEntryIds = parseRoutingBackupIds(agent.labels?.[LYRE_ROUTING_BACKUPS_LABEL]);
    return {
      ...chat,
      pausedEntryIds: this.failedStarts.paused(agent.id, this.host.ambleRouting?.currentTime()),
      ...(backupEntryIds.length > 0 ? { backupEntryIds } : {}),
      ...(current ? { usedServices: new Set([...chat.usedServices, current]) } : {}),
    };
  }

  /** The routing entry's connection as the routing feature sees it. */
  describeRoutingConnection(providerId: string): RoutingConnection | undefined {
    return describeRoutingConnection(
      providerId,
      this.host.providerDefinitions.get(providerId),
      this.host.providerEnabled.get(providerId) !== false,
    );
  }

  async routingFailover(
    agent: ActiveManagedAgent,
    failure: string,
    continuation: AccountContinuation,
    options?: AgentRunOptions,
    signal?: ProviderLimitSignal,
  ): Promise<ActiveManagedAgent | null> {
    const routing = this.host.ambleRouting;
    if (!routing) return null;
    const assertCurrent = await this.admitAccountFailover(agent, continuation, options);
    if (!assertCurrent) return null;
    const limit = await this.limitWithReset(agent, failure, signal);
    const input: FailoverInput = {
      chat: this.routingChatState(agent),
      attempted: (continuation.routingAttempted ??= new Set<string>()),
      limited: (continuation.routingLimited ??= new Set<string>()),
      failure: {
        message: failure,
        ...(signal ? { signal } : {}),
        ...(limit.resetsAt !== undefined ? { resetsAt: limit.resetsAt } : {}),
      },
    };
    const plan = routing.planFailover(input);
    if (plan.kind === "ignore") return null;
    this.switchLoop.noteLimit(agent.id, agent.provider, limit);
    if (plan.kind === "stop") {
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "warning",
        message: plan.notice,
      });
      await this.planAutoRestart(agent, continuation, options, "routing", () =>
        routing.limitedAccounts(this.routingChatState(agent)),
      );
      return null;
    }
    return this.walkRoutingEntries({ agent, plan, input, continuation, options, assertCurrent });
  }

  /** Try the planned entry, then each one after it, until one starts or none is left. */
  private async walkRoutingEntries(walk: RoutingWalk): Promise<ActiveManagedAgent | null> {
    const { input, continuation, options } = walk;
    let { agent, plan, assertCurrent } = walk;
    while (true) {
      const targetProvider = plan.target.entry.providerId;
      if (await this.stopSwitchLoop(agent, targetProvider, continuation, options, "routing"))
        return null;
      const result = await this.tryRoutingEntry({ ...walk, agent, plan, assertCurrent });
      if (!result.failed) return result.agent;
      input.attempted.add(plan.target.entry.id);
      const canceled = this.isCanceled(assertCurrent);
      // A person stopping the request says nothing about the connection.
      if (!canceled) this.pauseRoutingEntry(agent.id, plan.target.entry.id);
      const next = canceled ? null : this.host.ambleRouting?.planNextFailover(input);
      const continuing = next?.kind === "switch";
      await this.reportFailedRoutingSwitch(agent, plan, continuing);
      if (!continuing) return null;
      try {
        // A switch that failed after closing the old session left none to switch from.
        if (this.host.agents.get(agent.id) !== agent) {
          assertCurrent();
          continuation.switching = true;
          agent = await this.host.reopenAgent(agent.id);
          continuation.agent = agent;
          assertCurrent = this.accountContinuationAdmission(agent, continuation, options);
        }
        await options?.assertAdmissionCurrent?.();
        assertCurrent();
      } catch (error) {
        this.host.logger.warn(
          { agentId: agent.id, ...keySwitchErrorDiagnostic(error) },
          "agent.routing_reopen_failed",
        );
        return null;
      } finally {
        continuation.switching = false;
      }
      plan = next;
    }
  }

  private isCanceled(assertCurrent: () => void): boolean {
    try {
      assertCurrent();
      return false;
    } catch {
      return true;
    }
  }

  private pauseRoutingEntry(agentId: string, entryId: string): void {
    this.failedStarts.note(agentId, entryId, this.host.ambleRouting?.currentTime());
  }

  private async reportFailedRoutingSwitch(
    agent: ActiveManagedAgent,
    plan: RoutingSwitchPlan,
    continuing: boolean,
  ): Promise<void> {
    if (!plan.failed) return;
    await this.appendFailedFailoverNotice(agent, {
      type: "notification",
      level: "warning",
      message: switchFailedNotice({ from: plan.failed, to: plan.target, continuing }),
    }).catch(() => {});
  }

  private async tryRoutingEntry({
    agent,
    plan,
    input,
    continuation,
    options,
    assertCurrent,
  }: RoutingWalk): Promise<{ failed: true } | { failed: false; agent: ActiveManagedAgent | null }> {
    const from = agent.provider;
    const targetProvider = plan.target.entry.providerId;
    const done = (replaced: ActiveManagedAgent | null) => ({
      failed: false as const,
      agent: replaced,
    });
    try {
      assertCurrent();
      continuation.switching = true;
      const replacement = await this.switchToRoutingEntry(agent, plan.target, plan.mode, {
        assertCurrent,
        options,
        usedServices: input.chat.usedServices,
      });
      if (!replacement.session) return done(null);
      this.switchLoop.record(agent.id, from, targetProvider);
      continuation.switching = false;
      if (this.host.accountContinuations.get(agent.id) !== continuation) return done(null);
      if (plan.notice)
        await this.host.appendTimelineItem(agent.id, {
          type: "notification",
          level: "info",
          message: plan.notice,
        });
      return done(this.host.requireSessionAgent(agent.id));
    } catch (error) {
      this.host.logger.warn(
        {
          agentId: agent.id,
          code: "LYRE_ROUTING_SWITCH_FAILED",
          ...keySwitchErrorDiagnostic(error),
        },
        "agent.routing_switch_failed",
      );
      return { failed: true };
    } finally {
      continuation.switching = false;
    }
  }

  /**
   * Move a routed chat onto an entry: resume the native session inside one service, Fork across
   * services. Reuses the reload path, so host admission repeats for the actual replacement.
   */
  async switchToRoutingEntry(
    agent: ActiveManagedAgent,
    target: RoutingTarget,
    mode: SwitchMode,
    context: {
      assertCurrent: (released?: boolean) => void;
      options?: AgentRunOptions;
      usedServices: ReadonlySet<string>;
    },
  ): Promise<ManagedAgent> {
    const providerId = target.entry.providerId;
    const currentId = this.routingCurrentModeId(agent);
    const { savedMode, safeMode } = await this.resolveRoutingEntryMode(
      agent,
      target,
      mode,
      context.options,
    );
    const modeId = safeMode?.modeId ?? undefined;
    const replacement = await this.host.reloadAgentSession(
      agent.id,
      // The target's own model; never a model id from another service. A fork also drops the
      // thinking option and the provider options, which are service-specific: another service
      // refuses to start with options it does not know.
      {
        model: target.entry.modelId,
        ...(mode === "fork"
          ? { modeId, thinkingOptionId: undefined, providerOptions: undefined }
          : modeId
            ? { modeId }
            : {}),
      },
      {
        directKeyProvider: providerId,
        routingSwitch: { mode },
        initializationAdmission: context.options?.initializationAdmission,
        directKeyAdmission: (released) => {
          context.assertCurrent(released);
          if (savedMode) this.assertRoutingEntryAuthority(agent, currentId);
          const proposed = { ...agent.config, provider: providerId };
          context.options?.initializationAdmission?.assertCurrent({
            agentId: agent.id,
            config: proposed,
            launchConfig: proposed,
            workspaceId: agent.workspaceId,
            owner: agent.owner,
            labels: agent.labels,
          });
          this.host.requireEnabledProvider(providerId);
        },
      },
    );
    if (replacement.session) {
      this.failedStarts.clear(agent.id, target.entry.id);
      await this.recordRoutingEntry(agent, target, context.usedServices, safeMode?.modeless);
    }
    return replacement;
  }

  private async resolveRoutingEntryMode(
    agent: ActiveManagedAgent,
    target: RoutingTarget,
    mode: SwitchMode,
    options?: AgentRunOptions,
  ) {
    const providerId = target.entry.providerId;
    const blocked = options?.routingEntryBlocked === true;
    const routingState = this.host.ambleRouting?.chats.get(agent.id);
    const previousEntry = routingState?.currentEntryId;
    const savedMode =
      previousEntry &&
      previousEntry !== target.entry.id &&
      !blocked &&
      this.host.mayApplyOwnedRoutingEntry(agent)
        ? target.entry.defaultModeId
        : undefined;
    // A fork needs an equivalent in the new service's vocabulary. A resume with
    // an inapplicable saved mode keeps its mode when the target still offers it.
    const safeMode =
      mode === "fork" || savedMode || routingState?.modeCeiling !== undefined
        ? await this.routingSafeMode(agent, providerId, {
            acceptModeless:
              routingState?.modeCeiling === undefined &&
              target.entry.acceptProviderDefaultMode === true,
            savedMode,
            preferCurrent: mode === "resume",
            modeCeiling: routingState?.modeCeiling,
          })
        : null;
    return { savedMode, safeMode };
  }

  private async recordRoutingEntry(
    agent: ActiveManagedAgent,
    target: RoutingTarget,
    usedServices: ReadonlySet<string>,
    modeless: boolean | undefined,
  ): Promise<void> {
    // Host storage first; the labels are only a display mirror of it.
    const previous = this.host.ambleRouting?.chats.get(agent.id);
    this.host.ambleRouting?.chats.set(agent.id, {
      entryId: target.entry.id,
      services: [...usedServices, target.connection.service],
      ...(previous?.strategy ? { strategy: previous.strategy } : {}),
      ...(previous?.modeCeiling !== undefined ? { modeCeiling: previous.modeCeiling } : {}),
    });
    await this.host.updateLabels(agent.id, () => routingLabels({ entryId: target.entry.id }));
    // The owner opted in, but the chat must still be told its approvals are the provider's own.
    if (modeless)
      await this.host.appendTimelineItem(agent.id, {
        type: "notification",
        level: "info",
        message: `LYRE_ROUTING_DEFAULT_MODE: ${this.connectionName(
          target.entry.providerId,
        )} has no permission modes, so it runs in its own default approvals, as you allowed for this entry.`,
      });
  }

  /**
   * The target service's mode that is at least as restrictive as the chat's current one. Null when
   * the chat has no mode to preserve. Throws, before any session is closed, when the target has no
   * such mode: a switch must never leave the chat with fewer approvals than it had.
   */
  async routingSafeMode(
    agent: ActiveManagedAgent,
    targetProvider: string,
    options: RoutingModeOptions = {},
  ): Promise<{ modeId: string | null; modeless: boolean }> {
    const choice = await this.safeModeChoice(agent, targetProvider, options);
    if (choice.kind === "set") return { modeId: choice.modeId, modeless: false };
    if (choice.kind === "keep") return { modeId: null, modeless: choice.modeless === true };
    throw new Error(
      "LYRE_ROUTING_MODE_UNMAPPED: The next connection has no permission mode as strict as this chat's. Switch it yourself or change the permission mode first.",
    );
  }

  private routingCurrentModeId(agent: ActiveManagedAgent): string | null {
    return agent.currentModeId ?? agent.runtimeInfo?.modeId ?? agent.config.modeId ?? null;
  }

  private assertRoutingEntryAuthority(agent: ActiveManagedAgent, currentId: string | null): void {
    if (
      !this.host.mayApplyOwnedRoutingEntry(agent) ||
      this.routingCurrentModeId(agent) !== currentId
    )
      throw new Error("AGENT_KEY_CONTINUATION_CANCELED");
  }

  private async routingTargetModes(
    agent: ActiveManagedAgent,
    provider: string,
    modeCeiling?: number,
  ) {
    try {
      const client = this.host.requireClient(provider);
      // Discovery also lists models, which can start the provider and take seconds.
      const modes =
        client.fixedModes ??
        (await client.fetchCatalog({ scope: "workspace", cwd: agent.cwd, force: false })).modes;
      return modeCeiling === undefined
        ? modes
        : modes.filter((mode) => requestedTier(mode.id, [mode]) >= modeCeiling);
    } catch {
      return undefined;
    }
  }

  /** A verified saved mode may replace the safe mapping for a non-planning chat. */
  async safeModeChoice(
    agent: ActiveManagedAgent,
    targetProvider: string,
    options: RoutingModeOptions = {},
  ): Promise<RoutingModeChoice> {
    const currentId = options.savedMode
      ? this.routingCurrentModeId(agent)
      : (agent.currentModeId ?? agent.config.modeId ?? null);
    if (!currentId) return this.modeForModelessRoutingChat(agent, targetProvider, options);

    const { current, rank } = await this.readRoutingSourceMode(agent, currentId, options);
    const available = await this.routingTargetModes(agent, targetProvider, options.modeCeiling);
    if (options.savedMode) {
      const chosenByOwner = this.isCurrentEntrySavedMode(agent, currentId);
      if (
        rank !== 4 &&
        (rank !== null || chosenByOwner) &&
        available?.some((mode) => mode.id === options.savedMode)
      )
        return { kind: "set", modeId: options.savedMode };
      const fallback = this.savedRoutingModeFallback(currentId, current, rank, available, options);
      if (fallback.kind !== "unmapped" || rank === 4) return fallback;
    }
    // The owner's per-entry opt-in requires a successful read that found no modes.
    if (options.acceptModeless && available?.length === 0) return { kind: "keep", modeless: true };
    const choice = chooseSafeMode(current, available ?? []);
    if (choice.kind === "unmapped" && rank === null)
      return { ...choice, unclassifiedSourceMode: currentId };
    return choice;
  }

  private async modeForModelessRoutingChat(
    agent: ActiveManagedAgent,
    provider: string,
    options: RoutingModeOptions,
  ): Promise<RoutingModeChoice> {
    const { savedMode, modeCeiling } = options;
    if (savedMode) {
      const available = await this.routingTargetModes(agent, provider, modeCeiling);
      if (available?.some((mode) => mode.id === savedMode))
        return { kind: "set", modeId: savedMode };
    }
    return modeCeiling !== undefined && modeCeiling > 1 ? { kind: "unmapped" } : { kind: "keep" };
  }

  private async readRoutingSourceMode(
    agent: ActiveManagedAgent,
    currentId: string,
    options: RoutingModeOptions,
  ) {
    const own = await agent.session.getAvailableModes().catch(() => undefined);
    const live = own?.find((mode) => mode.id === currentId);
    const cached = options.savedMode
      ? agent.availableModes?.find((mode) => mode.id === currentId)
      : undefined;
    const planning = live?.colorTier === "planning" || cached?.colorTier === "planning";
    const current = {
      id: options.savedMode && planning ? "plan" : currentId,
      colorTier: live?.colorTier ?? cached?.colorTier,
    };
    const rank =
      modeRestrictiveness(current) ?? ((live || cached) && currentId === "build" ? 3 : null);
    return { current, rank };
  }

  private isCurrentEntrySavedMode(agent: ActiveManagedAgent, modeId: string): boolean {
    const routing = this.host.ambleRouting;
    const entryId = routing?.chats.get(agent.id)?.currentEntryId;
    return (
      routing
        ?.list()
        .entries.some(
          (entry) =>
            entry.id === entryId &&
            entry.providerId === agent.provider &&
            entry.defaultModeId === modeId,
        ) ?? false
    );
  }

  private savedRoutingModeFallback(
    currentId: string,
    current: ModeCandidate,
    rank: number | null,
    available: readonly AgentMode[] | undefined,
    options: RoutingModeOptions,
  ): RoutingModeChoice {
    const candidates =
      rank === 4
        ? available?.filter((mode) => !mode.isUnattended && modeRestrictiveness(mode) === 4)
        : available;
    if (options.preferCurrent && candidates?.some((mode) => mode.id === currentId))
      return { kind: "set", modeId: currentId };
    const fallback = chooseSafeMode(current, candidates ?? []);
    // A same-session resume previously kept its mode if it could not be remapped.
    if (options.preferCurrent && options.modeCeiling === undefined && fallback.kind === "unmapped")
      return { kind: "set", modeId: currentId };
    return fallback;
  }

  accountSwitchingEnabled(agentId: string, labels: Readonly<Record<string, string>>): boolean {
    return labels["lyre.keys.autoFailover"] === "true" || this.isRouted(agentId);
  }

  accountContinuationAdmission(
    agent: ActiveManagedAgent,
    continuation: AccountContinuation,
    options?: AgentRunOptions,
  ): (released?: boolean) => void {
    return (released = false) => {
      this.host.assertAcceptingAgentRegistrations();
      options?.assertCanRun?.();
      if (
        (!released &&
          (this.host.accountContinuations.get(agent.id) !== continuation ||
            !this.accountSwitchingEnabled(agent.id, agent.labels))) ||
        (this.host.agents.has(agent.id) && this.host.agents.get(agent.id) !== agent)
      )
        throw new Error("AGENT_KEY_CONTINUATION_CANCELED");
    };
  }

  async appendFailedFailoverNotice(
    original: ActiveManagedAgent,
    item: Extract<AgentTimelineItem, { type: "notification" }>,
  ): Promise<void> {
    if (this.host.agents.has(original.id)) {
      await this.host.appendTimelineItem(original.id, item);
      return;
    }
    // A rejected resume releases the old runtime but retains its host record.
    // Report the failure without reopening a writer or replacing that record.
    const saved = await this.host.registry?.get(original.id);
    if (
      !saved ||
      saved.provider !== original.provider ||
      saved.cwd !== original.cwd ||
      saved.persistence?.sessionId !== original.persistence?.sessionId ||
      !(await this.host.timeline.describe({ agentId: original.id }))
    )
      return;
    const { row, epoch } = await this.host.recordTimeline(original.id, item);
    this.host.dispatchStream(
      original.id,
      { type: "timeline", provider: original.provider, item },
      {
        seq: row.seq,
        epoch,
        timestamp: row.timestamp,
      },
    );
  }

  /** Amble Routing may cross services, but only for a chat that opted into it. */
  routingReloadProvider(existing: ActiveManagedAgent, selected?: string): string {
    if (!selected || !this.isRouted(existing.id))
      throw new Error(
        `${AGENT_KEY_DIAGNOSTIC_CODES.SWITCH_INVALID_SELECTION}: This conversation does not use Amble Routing.`,
      );
    this.host.requireEnabledProvider(selected);
    return selected;
  }

  checkedReloadProvider(existing: ActiveManagedAgent, selected?: string): string {
    const provider = selected ?? existing.persistence?.provider ?? existing.provider;
    if (!selected) return provider;
    const source = providerSwitchingSource(this.host.providerDefinitions.get(existing.provider));
    const nextSource = providerSwitchingSource(this.host.providerDefinitions.get(provider));
    const selection = getAutomaticKeySelection(existing.labels);
    const combined = activeConnectionSwitchingSource(
      this.host.providerDefinitions.get(existing.provider),
      selection,
    );
    const combinedSelection =
      combined?.startsWith("connections:") &&
      combined === connectionSwitchingSource(this.host.providerDefinitions.get(provider));
    if (!source || (source !== nextSource && !combinedSelection)) {
      throw new Error(
        `${AGENT_KEY_DIAGNOSTIC_CODES.SWITCH_INVALID_SELECTION}: Select a connection in this conversation's switching list from the same provider and model service.`,
      );
    }
    this.host.requireEnabledProvider(provider);
    return provider;
  }

  /**
   * The explicit continue-on-another-provider operation may cross model services; nothing else
   * may. Rejecting the current provider keeps a repeated request from rebuilding the session.
   */
  continuationReloadProvider(existing: ActiveManagedAgent, selected?: string): string {
    if (!selected) throw providerContinuationError("PROVIDER_UNAVAILABLE", "Select a provider.");
    if (selected === existing.provider)
      throw providerContinuationError(
        "SAME_PROVIDER",
        `This conversation is already on “${this.connectionName(selected)}”.`,
      );
    if (!this.host.clients.has(selected) || this.host.providerEnabled.get(selected) === false)
      throw providerContinuationError(
        "PROVIDER_UNAVAILABLE",
        `“${this.connectionName(selected)}” is not enabled on this computer.`,
      );
    return selected;
  }

  /** Which provider a reload lands on, and which kind of switch is allowed to choose it. */
  reloadTargetProvider(existing: ActiveManagedAgent, options?: AgentReloadOptions): string {
    if (options?.routingSwitch)
      return this.routingReloadProvider(existing, options.directKeyProvider);
    if (options?.providerContinuation)
      return this.continuationReloadProvider(existing, options.directKeyProvider);
    return this.checkedReloadProvider(existing, options?.directKeyProvider);
  }

  /** A switch never cancels the running turn; it waits for the reply to finish. */
  assertSwitchingIdle(existing: ActiveManagedAgent, options?: AgentReloadOptions): void {
    if (options?.providerContinuation) this.assertProviderContinuationIdle(existing);
    else if (options?.directKeyProvider && this.host.hasInFlightRun(existing.id)) {
      throw new Error(
        `${AGENT_KEY_DIAGNOSTIC_CODES.SWITCH_ACTIVE_TURN}: Wait for the current reply before switching keys.`,
      );
    }
  }

  assertProviderContinuationIdle(agent: ActiveManagedAgent): void {
    if (this.host.hasInFlightRun(agent.id) || agent.pendingPermissions.size > 0)
      throw providerContinuationError(
        "BUSY",
        "Wait for the current reply before continuing on another provider.",
      );
  }

  reloadContinuationHandle(
    existing: ActiveManagedAgent,
    handle: AgentPersistenceHandle | null,
    selected?: string,
  ): AgentPersistenceHandle | null {
    const sourceHomeKey = this.host.providerDefinitions.get(existing.provider)?.cliAccountKey;
    const accountSource = this.host.providerDefinitions.get(existing.provider)?.cliAccountSource;
    const homeField = `${accountSource ?? "codex"}HomeKey`;
    return handle && selected && sourceHomeKey
      ? {
          ...handle,
          metadata: {
            ...handle.metadata,
            [homeField]: handle.metadata?.[homeField] ?? sourceHomeKey,
          },
        }
      : handle;
  }

  async prepareAccountForkReload(
    agentId: string,
    storedConfig: AgentSessionConfig,
    launchConfig: AgentSessionConfig,
    options?: AgentReloadOptions,
  ): Promise<AgentSessionConfig> {
    if (!options?.accountFork) return launchConfig;
    const rows = await this.host.getTimelineRows(agentId);
    storedConfig.accountForkContext = buildAccountForkContext(rows, {
      interruptedRequest: options?.interruptedRequest,
    });
    return this.host.applyDaemonAppendSystemPrompt({
      ...launchConfig,
      accountForkContext: storedConfig.accountForkContext,
    });
  }

  async primeAccountForkHistory(
    existing: ActiveManagedAgent,
    options?: AgentReloadOptions,
  ): Promise<void> {
    if (options?.accountFork && !(await this.host.timeline.describe({ agentId: existing.id })))
      await this.host.hydrateTimelineFromProvider(existing.id);
  }

  accountForkReloadOptions(
    existing: ActiveManagedAgent,
    provider: string,
    options?: AgentReloadOptions,
  ): AgentReloadOptions | undefined {
    // Routing decides itself: same service resumes the native session, other services Fork.
    if (options?.routingSwitch)
      return options.routingSwitch.mode === "fork" ? { ...options, accountFork: true } : options;
    return (options?.directKeyProvider || options?.providerContinuation) &&
      provider !== existing.provider
      ? { ...options, accountFork: true }
      : options;
  }

  stageAccountSwitchIdentity(
    closed: ManagedAgentClosed,
    config: AgentSessionConfig,
    options?: AgentReloadOptions,
  ): void {
    if (!options?.directKeyAdmission) return;
    // Keep metadata available to host admission while the sole native writer is closed.
    // No live runtime or successful selection is published before registration.
    this.host.accountSwitchSnapshots.set(closed.id, {
      ...closed,
      provider: config.provider,
      config,
    });
  }

  finishReloadScopes(agentId: string, options?: AgentReloadOptions): void {
    if (options?.directKeyAdmission) this.host.accountSwitchSnapshots.delete(agentId);
  }

  /**
   * The input a replacement account continues: the newest accepted steer is the current
   * intent, with earlier attachments retained. Every accepted steer's admission checks
   * must still pass, so a later revocation prevents the replacement.
   */
  rebasedAccountInput(
    continuation: AccountContinuation,
    prompt: AgentPromptInput,
    options: AgentRunOptions | undefined,
  ): { prompt: AgentPromptInput; options: AgentRunOptions | undefined } {
    if (continuation.steers.length === 0) return { prompt, options };
    const inputs = [{ prompt }, ...continuation.steers];
    const latest = continuation.steers[continuation.steers.length - 1];
    const earlier = inputs.slice(0, -1).flatMap((input) => retainedAttachmentBlocks(input.prompt));
    const steerOptions = continuation.steers.map((steer) => steer.options);
    const latestOptions = this.host.stripSteerOptions(latest.options);
    // The newest input owns identity and semantics; original authority fences stay chained.
    const defined = Object.fromEntries(
      Object.entries(latestOptions ?? {}).filter(([, value]) => value !== undefined),
    ) as AgentRunOptions;
    const deny = () => new Error("AGENT_KEY_CONTINUATION_CANCELED");
    return {
      prompt: earlier.length > 0 ? [...earlier, ...promptBlocks(latest.prompt)] : latest.prompt,
      options: {
        ...options,
        ...defined,
        routingEntryBlocked: steerOptions.some((steer) => steer?.routingEntryBlocked)
          ? true
          : options?.routingEntryBlocked,
        // Identity is the newest input's, even when it has none; never inherit an older id.
        clientMessageId: latestOptions?.clientMessageId,
        initializationAdmission: {
          async recheck(context) {
            await options?.initializationAdmission?.recheck?.(context);
            for (const steer of steerOptions)
              await steer?.initializationAdmission?.recheck?.(context);
          },
          assertCurrent(context) {
            options?.initializationAdmission?.assertCurrent(context);
            for (const steer of steerOptions)
              steer?.initializationAdmission?.assertCurrent(context);
          },
        },
        assertCanRun: () => {
          options?.assertCanRun?.();
          for (const steer of steerOptions) {
            try {
              steer?.assertCanRun?.();
            } catch {
              throw deny();
            }
          }
        },
        assertAdmissionCurrent: async () => {
          await options?.assertAdmissionCurrent?.();
          for (const steer of steerOptions) {
            try {
              await steer?.assertAdmissionCurrent?.();
            } catch {
              throw deny();
            }
          }
        },
      },
    };
  }

  markForegroundRunAmended(agentId: string): void {
    const pending = this.host.runs.getPendingRun(agentId);
    const owner = pending ? this.host.foregroundRunOwners.get(pending) : undefined;
    if (owner) owner.amended = true;
  }

  beginSteerContinuation(agentId: string): SteerContinuationTracker {
    this.retireSwitchingAccountContinuation(agentId);
    return { continuation: this.host.accountContinuations.get(agentId), delivering: false };
  }

  retireCapturedAccountContinuation(
    agentId: string,
    tracker: SteerContinuationTracker | undefined,
  ): void {
    // Never remove a newer stream's or a replacement's owner.
    if (
      tracker?.continuation &&
      this.host.accountContinuations.get(agentId) === tracker.continuation
    )
      this.retireAccountContinuation(agentId);
  }

  rebaseAccountContinuation(
    agentId: string,
    tracker: SteerContinuationTracker,
    prompt: AgentPromptInput,
    options: AgentSteerOptions | undefined,
  ): void {
    const continuation = tracker.continuation;
    if (!continuation || this.host.accountContinuations.get(agentId) !== continuation) return;
    // One review/consent/ownership set covers only its own input. Earlier pixels cannot be
    // replayed under a newer input's review, so stop truthfully rather than broaden it.
    if (continuation.imageInputs || continuation.steers.some((s) => promptHasImages(s.prompt))) {
      this.retireAccountContinuation(agentId);
      return;
    }
    continuation.steers.push({ prompt, options });
  }

  retireSwitchingAccountContinuation(agentId: string): void {
    if (this.host.accountContinuations.get(agentId)?.switching)
      this.retireAccountContinuation(agentId);
  }

  retireAccountContinuation(agentId: string): void {
    this.host.accountContinuations.delete(agentId);
    this.host.startupCleanup.cancel(agentId);
  }

  /**
   * Start of a routed request: with return-to-top (the default) go back to the first entry that
   * has reset, otherwise stay. A failed move never blocks the request; the chat keeps its entry.
   */
  async prepareRoutingRequest(agentId: string, options?: AgentRunOptions): Promise<void> {
    const routing = this.host.ambleRouting;
    const agent = this.host.agents.get(agentId);
    if (!routing || !agent?.session || this.host.hasInFlightRun(agentId)) return;
    if (
      agent.pendingPermissions.size ||
      agent.inFlightPermissionResponses.size ||
      (await this.host.providerSubagents.list(agentId)).some((child) => child.status === "running")
    )
      return;
    const chat = this.routingChatState(agent);
    const plan = routing.planRequestStart(chat);
    if (plan.kind !== "switch") return;
    const from = agent.provider;
    const to = plan.target.entry.providerId;
    // Going back up the list is an account change like any other; over the cap the chat stays.
    if (this.switchLoop.blockedUntil(agentId, from, to) !== null) return;
    try {
      const replacement = await this.switchToRoutingEntry(agent, plan.target, plan.mode, {
        assertCurrent: () => options?.assertCanRun?.(),
        options,
        usedServices: chat.usedServices,
      });
      if (replacement.session) this.switchLoop.record(agentId, from, to);
      if (plan.notice)
        await this.host.appendTimelineItem(agentId, {
          type: "notification",
          level: "info",
          message: plan.notice,
        });
    } catch (error) {
      this.host.logger.warn(
        { agentId, code: "LYRE_ROUTING_SWITCH_FAILED", ...keySwitchErrorDiagnostic(error) },
        "agent.routing_return_failed",
      );
      // Without a pause every request would close this chat's session to try the same entry again.
      if (!this.isCanceled(() => options?.assertCanRun?.()))
        this.pauseRoutingEntry(agentId, plan.target.entry.id);
    }
  }

  streamAccountAgent(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    if (options?.goalUserRequest === true) void this.host.autoRestart?.cancel(agentId);
    // A native review belongs to this exact inspected account/runtime. Never fail
    // it over, replay it, or replace a different foreground operation.
    if (options?.nativeReview)
      return this.host.streamAgentTurn(
        agentId,
        prompt,
        options,
        {
          providers: new Set(),
          attempted: new Set(),
          attemptedHomes: new Set(),
          onSettled: new Set(),
          switching: false,
          steers: [],
        },
        promptStart,
      );
    const previous = this.host.accountContinuations.get(agentId);
    this.retireAccountContinuation(agentId);
    if (previous?.switching) {
      return async function* (this: AccountSwitchCoordinator) {
        await this.host.runLifecycleMutation(agentId, async () => {});
        yield* this.host.streamAgent(agentId, prompt, options, promptStart);
      }.call(this);
    }
    const continuation: AccountContinuation = {
      providers: new Set(this.host.providerDefinitions.keys()),
      attempted: new Set(),
      attemptedHomes: new Set(),
      onSettled: new Set(),
      switching: false,
      steers: [],
      imageInputs: promptHasImages(prompt),
      startedAt: Date.now(),
    };
    const initial = this.host.streamAgentTurn(agentId, prompt, options, continuation, promptStart);
    this.host.accountContinuations.set(agentId, continuation);
    return this.continueAccountTurn(agentId, prompt, options, continuation, initial, promptStart);
  }

  async *continueAccountTurn(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentRunOptions | undefined,
    continuation: AccountContinuation,
    stream: AsyncGenerator<AgentStreamEvent>,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    try {
      while (true) {
        continuation.failure = undefined;
        continuation.failureLimit = undefined;
        const outcome = yield* this.forwardAccountAttempt(agentId, stream);
        const agent = continuation.agent;
        const current = this.rebasedAccountInput(continuation, prompt, options);
        const replacement =
          agent && continuation.failure
            ? await this.host.failoverAfterTurnFailure(
                agent,
                continuation.failure,
                continuation,
                current.options,
                continuation.failureLimit,
              )
            : null;
        if (!replacement) {
          if (Object.hasOwn(outcome, "rejected")) throw outcome.rejected;
          if (outcome.failed) yield outcome.failed;
          return;
        }
        const assertCanRun = () => {
          current.options?.assertCanRun?.();
          if (
            this.host.accountContinuations.get(agentId) !== continuation ||
            this.host.agents.get(agentId) !== replacement ||
            !this.accountSwitchingEnabled(agentId, replacement.labels)
          )
            throw new Error("AGENT_KEY_CONTINUATION_CANCELED");
        };
        assertCanRun();
        stream = this.host.streamAgentTurn(
          agentId,
          current.prompt,
          { ...current.options, assertCanRun },
          continuation,
          promptStart,
        );
      }
    } finally {
      if (this.host.accountContinuations.get(agentId) === continuation)
        this.retireAccountContinuation(agentId);
      for (const settled of continuation.onSettled) settled();
      continuation.onSettled.clear();
    }
  }

  async *forwardAccountAttempt(
    agentId: string,
    stream: AsyncGenerator<AgentStreamEvent>,
  ): AsyncGenerator<
    AgentStreamEvent,
    { rejected?: unknown; failed?: Extract<AgentStreamEvent, { type: "turn_failed" }> }
  > {
    let failed: Extract<AgentStreamEvent, { type: "turn_failed" }> | undefined;
    try {
      for await (const event of stream) {
        // A completed turn means the chat is working again.
        if (event.type === "turn_completed") {
          this.switchLoop.clear(agentId);
          void this.host.autoRestart?.cancel(agentId);
        }
        if (event.type === "turn_failed") failed = event;
        else yield event;
      }
    } catch (rejected) {
      return { rejected, failed };
    }
    return { failed };
  }

  refreshConfigForReload(
    existing: ActiveManagedAgent,
    provider: string,
    overrides: Partial<AgentSessionConfig> | undefined,
    options: AgentReloadOptions | undefined,
  ): AgentSessionConfig {
    declareExternalMcpServers(overrides?.mcpServers);
    const refreshConfig = {
      ...existing.config,
      ...(options?.accountFork
        ? {
            model: existing.runtimeInfo?.model ?? existing.config.model,
            modeId:
              existing.currentModeId ?? existing.runtimeInfo?.modeId ?? existing.config.modeId,
            thinkingOptionId:
              existing.runtimeInfo?.thinkingOptionId ?? existing.config.thinkingOptionId,
          }
        : {}),
      ...overrides,
      provider,
      managerCoordinator: options?.managerRoleChange
        ? overrides?.managerCoordinator
        : existing.config.managerCoordinator,
    } as AgentSessionConfig;
    if (options?.freshContext) delete refreshConfig.accountForkContext;
    return refreshConfig;
  }

  /** A same-service switch resumes the native session; an account fork starts a new one. */
  openReloadedSession(input: {
    client: AgentClient;
    provider: AgentProvider;
    existing: ActiveManagedAgent;
    handle: AgentPersistenceHandle | null;
    options: AgentReloadOptions | undefined;
    config: AgentSessionConfig;
    context: AgentLaunchContext;
  }): Promise<AgentSession> {
    const { client, provider, existing, handle, options, config, context } = input;
    const resumeHandle = options?.managerContextTransition
      ? options.managerContextTransition.resume
      : this.reloadContinuationHandle(existing, handle, options?.directKeyProvider);
    return resumeHandle && !options?.accountFork && !options?.freshContext
      ? client.resumeSession({ ...resumeHandle, provider }, config, context)
      : client.createSession(config, context);
  }

  async admitReloadInitialization(
    existing: ActiveManagedAgent,
    storedConfig: AgentSessionConfig,
    launchConfig: AgentSessionConfig,
    options?: AgentReloadOptions,
  ): Promise<void> {
    const admission = options?.initializationAdmission;
    if (!admission) return;
    const initialization: AgentInitializationContext = {
      agentId: existing.id,
      config: storedConfig,
      launchConfig,
      workspaceId: existing.workspaceId,
      owner: existing.owner,
      labels: existing.labels,
    };
    await admission.recheck?.(initialization);
    this.host.assertAcceptingAgentRegistrations();
    this.assertReloadAdmission(options, true);
    admission.assertCurrent(initialization);
  }

  assertReloadAdmission(options?: AgentReloadOptions, released = false): void {
    options?.directKeyAdmission?.(released);
  }

  rememberAccountStartFailure(
    params: { agent: ActiveManagedAgent; accountContinuation?: AccountContinuation },
    message: string,
    signal?: ProviderLimitSignal | null,
  ): void {
    if (
      params.accountContinuation &&
      this.handlesTurnFailure(params.agent, message, signal ?? undefined)
    ) {
      params.accountContinuation.failure = message;
      if (signal) params.accountContinuation.failureLimit = signal;
    }
  }
}

/**
 * A provider that exits mid-turn reports a bare exit code as `error` and the real quota/auth
 * cause (captured stderr) as `diagnostic`. Only that generic crash message defers to the
 * diagnostic; a curated provider error is classified on its own so unrelated stderr cannot
 * switch accounts.
 */
export function turnFailureText(event: Extract<AgentStreamEvent, { type: "turn_failed" }>): string {
  return event.diagnostic &&
    /stopped unexpectedly|process exited|exited with code|exit code|terminated by signal|stream failed/i.test(
      event.error,
    )
    ? `${event.error}
${event.diagnostic}`
    : event.error;
}
