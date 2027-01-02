// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * Bots host composition. Moved verbatim out of `server/bootstrap.ts` so the Bots
 * service wiring no longer lives in that file. Bootstrap calls this once, at the position the
 * wiring always occupied, with the services it needs; the body below is the former inline code.
 * `connectionHostTier` and `isBotsManagedAgent` were outer `let` bindings in bootstrap, so they are
 * passed as a getter and a setter. Nothing here starts or stops on its own: `disposeBotsParity` is
 * returned and bootstrap registers it in its shutdown sequence where it always was.
 */
import { createSkillGuardScanner } from "../../../agent-learning/skill-authoring/index.js";
import {
  createSkillCompare,
  createToollessCall,
} from "../../../agent-learning/skill-compare/index.js";
import {
  createBotCorrections,
  FileCorrectionsPersistence,
  lastReplyBefore,
} from "../corrections/index.js";
import type { StandingIntentsOwnerService } from "../../../chat-agents/standing-intents/index.js";
import { withReactionNotes, type MessageReactionsService } from "../../message-reactions/index.js";
import { BOT_CALL_REQUEST_LABEL } from "../call-request/index.js";
import { botFolderPlaces } from "../folder-move/other-places/index.js";
import type { Logger } from "pino";
import type { PaseoDaemonConfig } from "../../../../server/bootstrap.js";
import type { OrchestrationSkills } from "../../../../server/orchestration-skills/index.js";
import type { HeadlessBrowserSetup } from "../../../../server/browser-tools/headless-host.js";
import type { WorkspaceProvisioningService } from "../../../../server/session/workspace-provisioning/workspace-provisioning-service.js";
import type { AgentProviderRuntime } from "../../../../server/agent/provider-runtime.js";
import type { ProviderSnapshotManager } from "../../../../server/agent/provider-snapshot-manager.js";
import type { AgentHistoryCache } from "../../../agent-tools/agent-history-cache/index.js";
import { readCachedAgentHistoryPage } from "../../../agent-tools/agent-history-cache/index.js";
import type { AgentSubscriptions } from "../../../../server/agent/agent-subscriptions/index.js";
import {
  createHostCloudEntitlementGate,
  createSupabaseCloudEntitlementReader,
} from "../../../account-billing/entitlements/index.js";
import { createBotsPagesHost } from "../pages-host/index.js";
import { cancelBotsAgentRun } from "./cancel-run.js";
import {
  BOTS_USAGE_HOLD_KIND,
  FileBotPauseStore,
  FileBotNotifyStore,
  FileBotsRuntimePersistence,
  FileBotsUsageHoldStore,
  BotsRuntimeService,
  BotsUsageHold,
  createBotsScheduleAdmission,
  createBotsSwitchedOffRead,
  usageHoldDescription,
  type BotsRuntimeActiveOperation,
} from "../runtime/index.js";
import {
  createChordsScheduleGuard,
  createFileChordsScheduleGuardStore,
} from "../schedule-guard/index.js";
import { classifyProviderAccountFailure } from "../../../../server/agent/providers/account-switching/index.js";
import { FileBotsWorkflowsPersistence, BotsWorkflowsService } from "../workflows/index.js";
import { createChannelRoomStore } from "../../../chat-agents/channel-rooms/index.js";
import {
  FileBotsMemoryHistoryPersistence,
  FileBotsSkillGrantsPersistence,
} from "../knowledge/index.js";
import { createBotsKnowledgeHost, createBotsThreadStampReader } from "../knowledge-host/index.js";
import {
  FileBotsConnectorEventsStore,
  type ConnectorEventInput,
} from "../connector-events/service.js";
import { createConnectorEventJudge } from "../connector-events/judge.js";
import { createBotsSlackToolsHost } from "../slack-tools/index.js";
import {
  createSlackAgentExecutionAdapter,
  createSlackAgentService,
  createSlackPromptApps,
  createSlackReplyClassifier,
  type SlackAgentConnectionStatus,
} from "../../../chat-agents/slack-agent/index.js";
import type { ChannelPromptBroker } from "../../../chat-agents/channel-prompts/index.js";
import { createSlackHostTransport } from "../../../../integrations/slack/index.js";
import type { QuietHours } from "@getpaseo/protocol/notification-preferences";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import { COORDINATOR_DOT_PREFIX, coordinatorHandoffScope } from "../bot-escalation/index.js";
import { createBotCostHistoryStore } from "../../../work-tracking/reply-costs/bot-history.js";
import { startBotCostHistory } from "../../../work-tracking/reply-costs/bot-history-recorder.js";
import { replyFrom } from "../../../work-tracking/reply-costs/reply.js";
import { createCoordinatorHost } from "../coordinator/index.js";
import { createBotChatCheck } from "../chat-membership/index.js";
import { botMissingPartsNote, type BotMissingPart } from "../parts-note/index.js";
import {
  createChordsBotHardening,
  createGrantComputerApplier,
  createGrantSpaceApplier,
  createFileSpaceCreatorStore,
  createPageBindingSync,
  createSpaceAccessFollow,
  readRecordedBots,
  watchTurnEnds,
  createResumeRuntimeApplier,
  applyChatRunSchedule,
  createBotsAgentSetups,
  type ChordsComputerControl,
  type ChordsRuntimeControl,
  type BotAssignmentStore,
} from "../agent-tools/index.js";
import { createBotsLiveBrowserWiring } from "../live-browser/index.js";
import { createBotsScheduleRemoval } from "../removal/index.js";
import { createBotReset } from "../reset/index.js";
import { archiveAgentCommand } from "../../../../server/agent/lifecycle-command.js";
import type { HostMemory } from "../../../agent-tools/host-memory/store.js";
import { OwnerApprovalService, createBotsOwnerApprovalsRpc } from "../owner-approvals/index.js";
import type { ProactiveNudges } from "../../../work-tracking/proactive-nudges/index.js";
import { createSpaceGrantHold } from "../bot-sync/space-grant-hold.js";
import { createBotsRunAuditAsk, createBotsRunAuditRpc } from "../run-audit/index.js";
import {
  BotsCheckpointsService,
  startBotDailyCopies,
  createBotsCheckpointsRpc,
} from "../checkpoints/index.js";
import {
  BOT_CURATOR_ARCHIVE_DAYS,
  BotsCuratorService,
  createBotsCuratorRpc,
  type CuratorSkillRecord,
} from "../curator/index.js";
import { BotsImportService, createBotsImportRpc } from "../import/index.js";
import type { SkillAuthoringService } from "../../../agent-learning/skill-authoring/index.js";
import {
  BotsComputerStandingAnswers,
  FileBotsComputerStandingPersistence,
  FileComputerPolicyStore,
  createBotsComputerPolicyHost,
  createBotsComputerPolicyRpc,
} from "../computer-policy/index.js";
import {
  createBotsAutoReviewShadow,
  readAutoReviewShadowFlag,
} from "../autoreview-shadow/index.js";
import { createBotsAutoReviewAct } from "../autoreview-act/index.js";
import {
  createBotsAutoReview,
  createBotsAutoReviewModel,
  createBotsAutoReviewRpc,
  createMessageCheck,
  type MessageCheck,
  listBotsAutoReviewModels,
} from "../auto-review/index.js";
import {
  FileBotsSpecialistsPersistence,
  BotsAccountSpecialistsService,
  BotsSpecialistsService,
} from "../specialists/index.js";
import type { BotsSessionServices } from "../session/index.js";
import { createBotsCreationAdmit, createBotsInitialAdmission } from "../creation/index.js";
import { createChordsMemoryBinding } from "../memory-binding/index.js";
import {
  createFileReflectionLedger,
  createRunReflectionMount,
  createUpkeepModelPort,
  createBotsRunReflectionRpc,
  type ReflectionMount,
  type ReflectionTurnSignal,
} from "../run-reflection/index.js";
import { createChordsMemoryMount, createChordsMemoryReviewRpc } from "../memory-mount/index.js";
import { FileUserMemoryStorage } from "../../../agent-tools/agent-memory/index.js";
import { createPersonMemory } from "../person-memory/index.js";
import { fenceMemoryContext } from "../../../agent-tools/agent-memory/memory-fence.js";
import { createChordsRunRecall, createRunRecallBotAuthority } from "../run-recall/index.js";
import { BotsMemorySourceService, FileMemorySourcePersistence } from "../memory-source/index.js";
import {
  createReplyHandoff,
  createRoomShared,
  createRoomTailReader,
  createRoomTranscript,
  watchReplies,
} from "../room/index.js";
import {
  BotHandoffRecoveryService,
  FileBotHandoffLedgerStore,
  watchHandoffTargets,
  type HandoffRecoveryLive,
} from "../handoff-recovery/index.js";
import { FileBotsPersistence, BotsService } from "../bot-sync/index.js";
import { BotLookService, FileBotLookStore } from "../bot-look/index.js";
import { createBotComputerEraseHost } from "../computer-erase/index.js";
import type { TerminalManager } from "../../../../terminal/terminal-manager.js";
import {
  BotCapabilityDefaultsService,
  createCapabilityFollow,
  FileBotCapabilityDefaultsStore,
} from "../capability-defaults/index.js";
import {
  BotExtrasSyncService,
  botRunExtrasContext,
  FileBotExtrasStore,
} from "../bot-extras-sync/index.js";
import { BotRunScheduleService, FileBotRunScheduleStore } from "../bot-run-schedule/index.js";
import {
  BotHandoffRuleService,
  FileBotHandoffRuleStore,
  botHandoffGate,
  createBotHandoffToolGuard,
} from "../handoff-rules/index.js";
import { FileBotsPetsStore, BotsPetsService } from "../pet-library/index.js";
import { createIsolationPreferenceReader } from "../bot-isolation-setting/index.js";
import {
  createFlyApiClient,
  createFlyBotDesktopSession,
  createFlyChordsRuntimeFromEnv,
  readFlyDesktopConfig,
} from "../bot-isolation-fly/index.js";
import { chooseBotDesktopSession, createBotDesktopService } from "../bot-isolation/index.js";
import { learningMessageRevision } from "../../../agent-learning/agent-engineering-learning-sources/index.js";
import { createBotsResearchToolPort } from "../research/index.js";
import { createBotsTrackingHost } from "../page-tracking/index.js";
import { FileBotsResearchAdmissions, BotsResearchRunner } from "../research-runner/index.js";
import { createBotsResearchConfiguration } from "../research-host/index.js";
import { createBotsConnectionsHost } from "../connections-host/index.js";
import { createServiceActionConnections } from "../../../connections/service-connections/index.js";
import { isConnectorServer } from "../../../connections/plan/index.js";
import { BotsStandingAnswers, FileBotsStandingPersistence } from "../connections/index.js";
import { createBotsResponsibilitiesHost } from "../responsibilities-host/index.js";
import { createBotsResponsibilityDelivery } from "../responsibility-updates/index.js";
import {
  canonicalComputerObservation,
  createBotsComputerHost,
  createRecordedBotLookup,
} from "../computer-actions-host/index.js";
import { FileBotsLearningPersistence, BotsLearningService } from "../learning/index.js";
import { createBotsDeliveryPolicy, createBotsTurnAdmission } from "../turn-admission/index.js";
import { callRulesContext } from "../call-request/index.js";
import { createBotChatTitler } from "../chat-title/index.js";
import { RemoteOwnerAdmission } from "../../../remote-routes/remote-access/index.js";
import { WebAccessService } from "../../../browser-access/web-access/index.js";
import { AccountAccessStore } from "../../../pairing/account-access/index.js";
import { createHostAccountAuthorization } from "../../../host-presence/host-account/index.js";
import { sendPromptToAgent, startAgentRun } from "../../../../server/agent/agent-prompt.js";
import { resolveAgentPrompt } from "../../../../server/agent/prompt-attachments.js";
import type { AgentMessageDelivery } from "../../../../server/agent/agent-messages/index.js";
import { createHash } from "node:crypto";
import path from "node:path";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../../server/agent/agent-storage.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../../server/workspace-registry.js";
import { ScheduleService } from "../../../../server/schedule/service.js";
import { DaemonConfigStore } from "../../../../server/daemon-config-store.js";
import { BrowserToolsBroker } from "../../../../server/browser-tools/broker.js";
import { DaemonConfigBrowserToolsPolicy } from "../../../../server/browser-tools/policy.js";
import type { AgentPromptInput } from "../../../../server/agent/agent-sdk-types.js";
import {
  bindChannelBotTargetToBots,
  type ChannelBotTargetBinding,
} from "../../../chat-agents/bot-target/index.js";
import {
  createBotsProactivityRpc,
  createLookActivity,
  createLookLog,
  createProactiveLooks,
  ProactivitySettingsStore,
} from "../proactivity/index.js";
import {
  ambleGatesOff,
  ambleOffAtLaunch,
  isAmbleOwnAgent,
  outsideSteeringFor,
} from "../../../safety/amble-permissions/index.js";

export interface BotsCompositionInput {
  /** The owner's Payments choice for the browser, which a Bot's payment click follows too. */
  asksPayments?(): boolean;
  /** The owner's view of standing intents (list and cancel), when the host keeps the store. */
  standingIntents?: StandingIntentsOwnerService;
  config: PaseoDaemonConfig;
  logger: Logger;
  daemonConfigStore: DaemonConfigStore;
  /** Refuses new model work on a cloud computer that may not start any. */
  assertNewWork(): void;
  orchestrationSkills: OrchestrationSkills;
  browserToolsPolicy: DaemonConfigBrowserToolsPolicy;
  browserToolsBroker: BrowserToolsBroker;
  headlessBrowserHost: ReturnType<HeadlessBrowserSetup["start"]>;
  serverId: string;
  /** Holds what the person muted and records what looks said. */
  proactiveNudges?: Pick<
    ProactiveNudges,
    | "dismiss"
    | "mutedTitles"
    | "noteLook"
    | "reactions"
    | "ignoring"
    | "personChatting"
    | "setCheck"
  >;
  /** The person's quiet hours from an active device, as nudges read them. */
  quietHours: () => QuietHours | null;
  webAccess: WebAccessService;
  workspaceRegistry: FileBackedWorkspaceRegistry;
  /** Shared in-chat prompt broker (Slack code prompts register their turns here). */
  channelPromptBroker: ChannelPromptBroker;
  accountAccessStore: AccountAccessStore | null;
  remoteOwner: RemoteOwnerAdmission;
  hostAccountAuthorization: ReturnType<typeof createHostAccountAuthorization>;
  agentStorage: AgentStorage;
  projectRegistry: FileBackedProjectRegistry;
  workspaceProvisioning: WorkspaceProvisioningService;
  agentProviderRuntime: AgentProviderRuntime;
  providerSnapshotManager: ProviderSnapshotManager;
  agentHistoryCache: AgentHistoryCache;
  agentManager: AgentManager;
  /** This computer's memory; a Bot reset moves that Bot's notes aside. */
  hostMemory: HostMemory;
  terminalManager: TerminalManager;
  emitWorkspaceUpdatesExternal: (workspaceIds: Iterable<string>) => Promise<void>;
  scheduleService: ScheduleService;
  agentSubscriptions: AgentSubscriptions;
  /** Late-bound: the websocket server owns delivery and starts after this composition. */
  agentMessages: () => AgentMessageDelivery;
  /** Late-bound: bootstrap assigns the tier reader after this composition runs. */
  connectionHostTier: () => (() => string | null) | null;
  /** COMPAT(botRunTarget): true only when a Cloud wake path or Cloud host can run the placement. */
  botCloudRunAvailable?: boolean;
  /** ADR-0361: the person's waiting reactions join the prompt after Bot turn admission. */
  messageReactions: MessageReactionsService;
  /** Bootstrap owns the `isBotsManagedAgent` binding other services read. */
  setIsBotsManagedAgent: (reader: (agentId: string) => Promise<boolean>) => void;
  /**
   * ADR-0319: late-bound reviewed skill authoring owner. Bootstrap builds it after this
   * composition runs; the curator reads it only when an owner request arrives.
   */
  skillAuthoring?: () => SkillAuthoringService | undefined;
  /** ADR-0350: chat execution is built first; this composition supplies its Bot checks. */
  channelBotTarget?: ChannelBotTargetBinding;
  /** Pushed to a closed phone for `request_call`; absent: only an open app rings. */
  ringPhone?(input: {
    requestId: string;
    expiresAt: number;
    conversationId: string;
    agentId: string;
    botId: string;
    name: string;
  }): Promise<void>;
}

/** The daemon's own TCP port, kept closed to Bots under the BASIC computer policy (ADR-0250). */
function listenPorts(listen: string | undefined): number[] {
  const match = /:(\d{1,5})$/.exec(listen ?? "");
  return match ? [Number(match[1])] : [];
}

function logFlyUnavailable(
  logger: BotsCompositionInput["logger"],
  result: { ok: true } | { ok: false; reason: unknown; detail?: unknown },
  message: string,
): void {
  if (!result.ok) logger.info({ code: result.reason, detail: result.detail }, message);
}

function bindNudgeCheck(
  nudges: Pick<ProactiveNudges, "setCheck"> | undefined,
  messageCheck: MessageCheck,
): void {
  nudges?.setCheck((nudge) => messageCheck.check({ ...nudge, kind: "nudge" }));
}

export async function createBotsComposition(input: BotsCompositionInput) {
  const {
    config,
    logger,
    daemonConfigStore,
    assertNewWork,
    orchestrationSkills,
    browserToolsPolicy,
    browserToolsBroker,
    headlessBrowserHost,
    serverId,
    quietHours,
    webAccess,
    workspaceRegistry,
    channelPromptBroker,
    accountAccessStore,
    remoteOwner,
    hostAccountAuthorization,
    agentStorage,
    projectRegistry,
    workspaceProvisioning,
    agentProviderRuntime,
    providerSnapshotManager,
    agentHistoryCache,
    agentManager,
    emitWorkspaceUpdatesExternal,
    scheduleService,
    agentSubscriptions,
    agentMessages,
  } = input;
  let invalidateBotsBinding: (agentId: string) => Promise<void> = async () => {};
  let botsResponsibilitiesHost:
    | Awaited<ReturnType<typeof createBotsResponsibilitiesHost>>
    | undefined;
  // Late-bound: the Slack tool host is composed after the pages, knowledge and connections hosts
  // whose ceilings it supplies.
  let botsSlackTools: ReturnType<typeof createBotsSlackToolsHost> | undefined;
  let botsSlackConnections: () => Promise<SlackAgentConnectionStatus[]> = async () => [];
  const botsPagesHost = createBotsPagesHost({
    agentCeiling: async (agentId) => (await botsSlackTools?.pagesCeiling(agentId)) ?? null,
    authorizeScopedAgent: async (scope) =>
      (await botsSlackTools?.authorizeScopedAgent(scope)) === true,
    directory: path.join(config.paseoHome, "bot", "pages"),
    onBindingInvalidated: (agentId) => botsResponsibilitiesHost?.invalidateAgent(agentId),
    onBindingChanged: (agentId) => invalidateBotsBinding(agentId),
    agentScope: async (agentId) => {
      const agent = agentManager.getAgent(agentId) ?? (await agentStorage.get(agentId));
      if (!agent) return null;
      const principalId =
        agent.owner?.kind === "device"
          ? agent.owner.principalId
          : agent.restartRecovery?.principalId;
      return {
        agentId: agent.id,
        principalId: principalId ?? null,
        workspaceId: agent.workspaceId ?? null,
        active: !agent.internal && !("archivedAt" in agent && agent.archivedAt),
        foreignExecution: agent.owner?.kind === "daemon",
      };
    },
    // Host-stamped local admissions; these never come from a request argument.
    principalIsOwner: (principalId) => {
      if (principalId === "owner" || principalId === "local-owner") return true;
      try {
        return remoteOwner.access
          .requirePrincipal(principalId)
          .permissions.includes("daemon.manage");
      } catch {
        return false;
      }
    },
    workspaceCurrent: async (workspaceId) => {
      const workspace = await workspaceRegistry.get(workspaceId);
      if (!workspace || workspace.archivedAt) return false;
      if (!workspace.projectId) return true;
      const project = await projectRegistry.get(workspace.projectId);
      return !!project && !project.archivedAt;
    },
    readTimeline: async (agentId) => {
      const snapshot = await agentManager.readCommittedTimeline(agentId);
      return { epoch: snapshot.epoch, sequence: snapshot.sequence, rows: snapshot.rows };
    },
  });
  const readMessageAgent = async (agentId: string) =>
    agentManager.getAgent(agentId) ?? (await agentStorage.get(agentId));
  const botsPageBindingsFor = async (agentId: string) => {
    const result = await botsPagesHost.service.execute(
      { ownerId: "owner", actor: "owner", authorize: async () => true },
      { action: "list_bindings" },
    );
    return result.type === "bindings"
      ? result.bindings.filter((binding) => binding.agentId === agentId)
      : [];
  };
  const botsPageMembership = async (agentId: string) =>
    (await botsPageBindingsFor(agentId)).length > 0;
  const botsAgentScope = async (agentId: string) => {
    const agent = await readMessageAgent(agentId);
    if (!agent) return null;
    const principalId =
      agent.owner?.kind === "device" ? agent.owner.principalId : agent.restartRecovery?.principalId;
    return {
      agentId: agent.id,
      principalId: principalId ?? null,
      workspaceId: agent.workspaceId ?? null,
      active: !agent.internal && !("archivedAt" in agent && agent.archivedAt),
      foreignExecution: agent.owner?.kind === "daemon",
    };
  };
  // ADR-0319: per-Bot working-file checkpoints in a private shadow git tree. The feature was
  // removed from Bot settings, so it is off whatever an earlier version saved.
  const botsCheckpoints = new BotsCheckpointsService({
    shadowRoot: path.join(config.paseoHome, "bot", "bot-checkpoints"),
    otherFolders: botFolderPlaces(config.paseoHome),
    readSettings: () => ({ enabled: false }),
    saveSettings: (next) => daemonConfigStore.saveBotCheckpoints(next),
    resolveBotWorkspace: async (botId) => {
      const agent = await readMessageAgent(botId);
      if (!agent || ("archivedAt" in agent && agent.archivedAt) || !agent.workspaceId) return null;
      if (!readBotAgentDescriptor(agent.labels ?? {})) return null;
      const workspace = await workspaceRegistry.get(agent.workspaceId);
      if (!workspace || workspace.archivedAt) return null;
      return { workspaceId: workspace.workspaceId, cwd: workspace.cwd };
    },
    log: (code, detail) => logger.warn({ code, ...detail }, "Bot checkpoint"),
  });
  const stopBotCheckpoints = agentManager.subscribe(
    (event) => {
      if (event.type !== "agent_stream" || event.event.type !== "turn_started") return;
      if (!readBotAgentDescriptor(agentManager.getAgent(event.agentId)?.labels ?? {})) return;
      void botsCheckpoints.snapshotOnTurnStart(event.agentId);
    },
    { replayState: false },
  );
  const stopBotDailyCopies = startBotDailyCopies({
    service: botsCheckpoints,
    listBotIds: async () => {
      const agents = [...agentManager.listAgents(), ...(await agentStorage.listAll())];
      return agents
        .filter((agent) => !("archivedAt" in agent && agent.archivedAt) && agent.workspaceId)
        .filter((agent) => readBotAgentDescriptor(agent.labels ?? {}))
        .map((agent) => agent.id);
    },
    log: (code, detail) => logger.warn({ code, ...detail }, "Bot daily copy"),
  });
  // ADR-0319: deterministic curator over the reviewed skill owner. It submits archive proposals;
  // it never removes a skill itself and never touches pinned, scheduled or owner-created skills.
  const curatorProjectIds = async (): Promise<string[]> => {
    const ids = new Set<string>();
    const seen = new Set<string>();
    for (const agent of [...agentManager.listAgents(), ...(await agentStorage.listAll())]) {
      if (seen.has(agent.id)) continue;
      seen.add(agent.id);
      if (("archivedAt" in agent && agent.archivedAt) || !agent.workspaceId) continue;
      if (!readBotAgentDescriptor(agent.labels ?? {})) continue;
      const workspace = await workspaceRegistry.get(agent.workspaceId);
      if (workspace?.projectId) ids.add(workspace.projectId);
    }
    return [...ids];
  };
  const botsCurator = new BotsCuratorService({
    readSettings: () => daemonConfigStore.getBotCurator(),
    saveSettings: (next) => daemonConfigStore.saveBotCurator(next),
    listSkills: async () => {
      const authoring = input.skillAuthoring?.();
      if (!authoring) throw new Error("BOT_CURATOR_UNAVAILABLE");
      const rows: CuratorSkillRecord[] = [];
      for (const projectId of await curatorProjectIds()) {
        const [installed, proposals] = await Promise.all([
          authoring.listSkills("project", projectId),
          authoring.listProposals({ projectId }),
        ]);
        for (const skill of installed) {
          const create = proposals.find(
            (proposal) =>
              proposal.action === "create" &&
              proposal.status === "approved" &&
              proposal.skillName === skill.name,
          );
          if (!create) continue;
          const approved = proposals
            .filter(
              (proposal) => proposal.skillName === skill.name && proposal.status === "approved",
            )
            .sort((a, b) => (b.decidedAt ?? b.createdAt) - (a.decidedAt ?? a.createdAt));
          if (approved[0]?.action === "archive") continue;
          rows.push({
            skillName: skill.name,
            scope: "project",
            projectId,
            origin: create.origin,
            status: "active",
            createdAt: create.decidedAt ?? create.createdAt,
            lastChangedAt: approved[0]?.decidedAt ?? approved[0]?.createdAt ?? create.createdAt,
            lastUsedAt: null,
          });
        }
      }
      return rows;
    },
    isScheduled: async (skill) => {
      const schedules = await scheduleService.list();
      return schedules.some(
        (schedule) =>
          schedule.status === "active" && schedule.prompt.includes(`/${skill.skillName}`),
      );
    },
    isProposed: async (skill) => {
      const authoring = input.skillAuthoring?.();
      if (!authoring) throw new Error("BOT_CURATOR_UNAVAILABLE");
      const pending = await authoring.listProposals({
        projectId: skill.projectId,
        status: "pending",
      });
      return pending.some(
        (proposal) =>
          proposal.origin === "curator" &&
          proposal.action === "archive" &&
          proposal.skillName === skill.skillName,
      );
    },
    submitArchiveProposal: async (skill) => {
      const authoring = input.skillAuthoring?.();
      if (!authoring) throw new Error("BOT_CURATOR_UNAVAILABLE");
      const installed = await authoring.listSkills(
        skill.scope,
        skill.scope === "project" ? skill.projectId : undefined,
      );
      const current = installed.find((row) => row.name === skill.skillName);
      if (!current) throw new Error("BOT_CURATOR_NOT_FOUND");
      const receipt = await authoring.submitSkillProposal({
        action: "archive",
        skillName: skill.skillName,
        scope: skill.scope,
        baseRevision: current.revision,
        rationale: `No recorded use or change for at least ${BOT_CURATOR_ARCHIVE_DAYS} days. Archive through owner review; the prior content is kept for restore.`,
        evidence: [{ kind: "curator-policy", ref: `unchanged>=${BOT_CURATOR_ARCHIVE_DAYS}d` }],
        origin: "curator",
        // Reserved host principal: the reviewed owner accepts it only for this host path.
        proposedBy: { agentId: "curator", projectId: skill.projectId },
        requestId: `curator:${skill.projectId}:${skill.skillName}:${current.revision}`.slice(
          0,
          120,
        ),
      });
      return {
        skillName: skill.skillName,
        projectId: skill.projectId,
        proposalId: receipt.proposalId,
      };
    },
    listArchived: async () => {
      const authoring = input.skillAuthoring?.();
      if (!authoring) throw new Error("BOT_CURATOR_UNAVAILABLE");
      const rows = await authoring.listProposals({ status: "approved" });
      return rows
        .filter((proposal) => proposal.action === "archive" && proposal.origin === "curator")
        .map((proposal) => ({
          proposalId: proposal.proposalId,
          skillName: proposal.skillName,
          projectId: proposal.projectId,
          archivedAt: proposal.decidedAt ?? proposal.createdAt,
        }))
        .slice(0, 100);
    },
    requestRestore: async (proposalId) => {
      const authoring = input.skillAuthoring?.();
      if (!authoring) throw new Error("BOT_CURATOR_UNAVAILABLE");
      const review = await authoring.getReview(proposalId);
      const proposal = review.proposal;
      if (
        proposal.action !== "archive" ||
        proposal.status !== "approved" ||
        proposal.origin !== "curator" ||
        proposal.beforeContent === null
      )
        throw new Error("BOT_CURATOR_NOT_FOUND");
      const receipt = await authoring.submitSkillProposal({
        action: "create",
        skillName: proposal.skillName,
        scope: proposal.scope,
        content: proposal.beforeContent,
        rationale: "Restore a curator-archived skill through owner review.",
        evidence: [{ kind: "curator-restore", ref: proposalId }],
        origin: "curator",
        proposedBy: { agentId: "curator", projectId: proposal.projectId },
        requestId: `curator-restore:${proposalId}`.slice(0, 120),
      });
      return {
        proposalId: receipt.proposalId,
        skillName: proposal.skillName,
        projectId: proposal.projectId,
        archivedAt: proposal.decidedAt ?? proposal.createdAt,
      };
    },
  });
  const botsImport = new BotsImportService();
  const botsRuntime: BotsRuntimeService = new BotsRuntimeService({
    persistence: new FileBotsRuntimePersistence(path.join(config.paseoHome, "bot", "runtime")),
    botPauses: new FileBotPauseStore(path.join(config.paseoHome, "bot", "runtime")),
    botNotify: new FileBotNotifyStore(path.join(config.paseoHome, "bot", "runtime")),
    isBotAgent: async (ownerId, agentId): Promise<boolean> =>
      (await botsPageMembership(agentId)) || botsWorkflows.isBotAgent(ownerId, agentId),
    recordedDotIds: async (_ownerId, agentId) => {
      const saved = await botsBotsService.execute(
        { actor: "owner", current: () => true },
        { action: "get" },
      );
      const links = saved.type === "document" ? saved.document.chats : [];
      return [...(await botsPageBindingsFor(agentId)), ...links]
        .filter((row) => row.agentId === agentId)
        .map((row) => row.dotId);
    },
    activeOperations: async (ownerId) => {
      const rows: BotsRuntimeActiveOperation[] = [];
      for (const agent of agentManager.listAgents()) {
        const run = agentManager.getBotRunIdentity(agent.id);
        if (!run || !(await botsRuntime.isBotAgent(ownerId, agent.id))) continue;
        rows.push({
          id: agent.id,
          kind: "turn",
          stop: async () => {
            const result = await agentManager.cancelBotRunIfCurrent(agent.id, run.runToken);
            if (result.status === "not_current" || result.status === "not_running")
              return "not_current" as const;
            if (result.status === "refused") throw new Error("BOT_RUNTIME_STOP_FAILED");
            return "stopped" as const;
          },
        });
      }
      return rows;
    },
  });
  const slackReplyClassifier = createSlackReplyClassifier({
    providers: providerSnapshotManager,
    store: daemonConfigStore,
    resolveModel: (agentId, request) => {
      const agent = agentManager.getAgent(agentId);
      const model = agent?.config.model ?? agent?.runtimeInfo?.model ?? request.modelHint;
      const provider = agent?.provider ?? request.providerHint;
      return provider && model ? { provider, model } : null;
    },
  });
  const botsWorkflows: BotsWorkflowsService = new BotsWorkflowsService({
    runtime: botsRuntime,
    persistence: new FileBotsWorkflowsPersistence(path.join(config.paseoHome, "bot", "workflows")),
    listSlackConnections: () => botsSlackConnections(),
    // Read-only here; the chat service that answers the Owner's RPC writes this file.
    rooms: createChannelRoomStore(path.join(config.paseoHome, "channel-agent")),
    classifyReply: (request) => slackReplyClassifier.shouldReply(request),
  });
  const slackEndpoint =
    config.accountAccess &&
    /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.accountAccess.projectUrl)
      ? `${config.accountAccess.projectUrl}/functions/v1/amble-slack`
      : null;
  const slackPromptApps = createSlackPromptApps({
    directory: path.join(config.paseoHome, "slack-agent"),
    broker: channelPromptBroker,
    connections: async () => (await slackAgentService?.list()) ?? [],
    onDiagnostic: (code) => logger.warn({ code }, "Slack prompts require attention"),
  });
  const slackAgentService = slackEndpoint
    ? createSlackAgentService({
        prompts: { broker: channelPromptBroker, apps: slackPromptApps },
        directory: path.join(config.paseoHome, "slack-agent"),
        endpoint: slackEndpoint,
        transport: createSlackHostTransport({ endpoint: slackEndpoint }),
        execution: botsWorkflows.wrapSlackExecution(
          createSlackAgentExecutionAdapter({
            agentManager,
            projects: projectRegistry,
            workspaces: workspaceRegistry,
            provisioning: workspaceProvisioning,
            paseoHome: config.paseoHome,
            providerDefinition: (provider) =>
              agentProviderRuntime.snapshotManager.getAgentManagerProviderState()
                .providerDefinitions[provider],
            chatTools: {
              prepare: (context) => {
                if (!botsSlackTools) throw new Error("BOT_SLACK_TOOLS_UNAVAILABLE");
                return botsSlackTools.adapter.prepare(context);
              },
              admit: (context) => {
                if (!botsSlackTools) throw new Error("BOT_SLACK_TOOLS_UNAVAILABLE");
                return botsSlackTools.adapter.admit(context);
              },
              authorize: (connection, job, conversation) => {
                if (!botsSlackTools) throw new Error("BOT_SLACK_TOOLS_UNAVAILABLE");
                return botsSlackTools.adapter.authorize(connection, job, conversation);
              },
            },
          }),
        ),
        onDiagnostic: (code) => logger.warn({ code }, "Slack integration requires attention"),
        onAdmittedMessage: (job) => {
          void botsConnectorEvents
            .ingest({
              platform: "slack",
              messageId: job.messageTs || job.id,
              senderId: job.userId,
              chatId: job.channelId,
              threadId: job.threadTs,
              text: job.text,
            })
            .catch(() => undefined);
        },
      })
    : undefined;
  botsSlackConnections = async () => (await slackAgentService?.list()) ?? [];
  let invalidateBotsResearch: (agentId: string) => void = () => {};
  let botsLearningService: BotsLearningService | undefined;
  const botsKnowledgeHost = createBotsKnowledgeHost({
    agentCeiling: async (agentId) => (await botsSlackTools?.knowledgeCeiling(agentId)) ?? null,
    invalidateAgent: (agentId) => invalidateBotsResearch(agentId),
    canDistill: async (access, agentId, dotId) =>
      (await botsLearningService?.isConfiguredCollector(access, agentId, dotId)) === true,
    directory: path.join(config.paseoHome, "bot", "knowledge"),
    pages: botsPagesHost.service,
    authorizeAgent: botsPagesHost.authorizeAgent,
    skills: orchestrationSkills,
    skillGrants: new FileBotsSkillGrantsPersistence(
      path.join(config.paseoHome, "bot", "skill-grants"),
    ),
    memoryHistory: new FileBotsMemoryHistoryPersistence(
      path.join(config.paseoHome, "bot", "memory-history"),
    ),
    readThreadStamp: createBotsThreadStampReader({ agents: agentManager }),
    resolveAgentProject: async (agentId) => {
      const agent = await readMessageAgent(agentId);
      const workspace = agent?.workspaceId ? await workspaceRegistry.get(agent.workspaceId) : null;
      const project = workspace?.projectId ? await projectRegistry.get(workspace.projectId) : null;
      if (!workspace || workspace.archivedAt || !project || project.archivedAt) return undefined;
      return {
        projectId: project.projectId,
        projectName: project.displayName,
        rootPath: project.rootPath,
      };
    },
  });
  const botsConnectorEvents = new FileBotsConnectorEventsStore(
    path.join(config.paseoHome, "bot", "connector-events"),
    {
      notice: async (agentId, text) => {
        await agentManager.appendTimelineItem(agentId, {
          type: "notification",
          level: "info",
          message: text,
        });
      },
      wake: async (agentId, text) => {
        // A paused Bot is told in its chat and not woken.
        if (await botsRuntime.isAgentPaused(agentId)) {
          await agentManager.appendTimelineItem(agentId, {
            type: "notification",
            level: "info",
            message: text,
          });
          return;
        }
        // The event's words stay framed outside content; the Bot keeps its own tools,
        // permission mode and budgets. This never grants anything.
        const result = await startAgentRun(agentManager, agentId, text, logger, {
          replaceRunning: false,
          runOptions: {
            goalUserRequest: false,
            personRequest: false,
            personMessage: false,
            clientMessageId: `connector-event-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          },
        });
        if (result.disposition !== "turn_started" && result.disposition !== "steered")
          throw new Error("BOT_CONNECTOR_EVENT_TURN_NOT_STARTED");
      },
      models: () => listBotsAutoReviewModels({ providers: providerSnapshotManager }),
      judge: createConnectorEventJudge({
        providers: providerSnapshotManager,
        store: daemonConfigStore,
        assertNewWork,
        chat: (agentId) => {
          const agent = agentManager.getAgent(agentId);
          const model = agent?.config.model ?? agent?.runtimeInfo?.model;
          return agent && model ? { provider: agent.provider, model } : null;
        },
      }),
    },
  );
  botsKnowledgeHost.tools.connectorEvents = botsConnectorEvents;
  const botsLearning = new BotsLearningService({
    persistence: new FileBotsLearningPersistence(path.join(config.paseoHome, "bot", "learning")),
    knowledge: botsKnowledgeHost.tools,
    assertRuntimeAllowed: (agentId, ownerId) => botsRuntime.assertAgentAllowed(agentId, ownerId),
    validateLearningAgent: async (access, agentId, model) => {
      if (!(await access.authorize()) || !(await botsPagesHost.authorizeAgent(agentId)))
        return false;
      const agent = await readMessageAgent(agentId);
      return (
        !!agent &&
        agent.provider === model.provider &&
        (agent.config?.model ?? "") === model.model &&
        (await access.authorize())
      );
    },
    readSchedule: async (access, scheduleId, agentId) => {
      if (!(await access.authorize()) || !(await botsPagesHost.authorizeAgent(agentId)))
        return null;
      const schedule = await scheduleService.inspect(scheduleId);
      if (
        schedule.target.type !== "agent" ||
        schedule.target.agentId !== agentId ||
        !(await access.authorize())
      )
        return null;
      return {
        id: schedule.id,
        enabled: schedule.status === "active",
        nextRunAt: schedule.nextRunAt,
      };
    },
  });
  botsLearningService = botsLearning;
  const botChatTitler = createBotChatTitler({
    agentManager,
    providerSnapshotManager,
    readDaemonConfig: () => ({ metadataGeneration: daemonConfigStore.get().metadataGeneration }),
    readAgent: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      return agent
        ? {
            title: agent.config.title ?? null,
            cwd: agent.cwd,
            provider: agent.provider,
            model: agent.config.model ?? null,
            thinkingOptionId: agent.config.thinkingOptionId ?? null,
          }
        : null;
    },
    setAgentTitle: (agentId, title) => agentManager.setTitle(agentId, title),
    retitleChat: (change) =>
      botsBotsService.retitleChatForAgent({ actor: "owner", current: () => true }, change),
    logger,
  });
  const botsExtras = new BotExtrasSyncService(
    new FileBotExtrasStore(path.join(config.paseoHome, "bot", "bots")),
  );
  const botOfAgent = async (agentId: string) =>
    readBotAgentDescriptor(agentManager.getAgent(agentId)?.labels ?? {})?.dotId ??
    (await botsRuntime.enrolledDotId(agentId));
  // Turn admission leases a Bot operation before its prompt runs and releases it after a
  // bounded settle, so unload and pause checks observe the real turn.
  /** Says in the chat which parts a turn goes on without. Never fails the turn. */
  const noteMissingBotParts = (agentId: string, parts: BotMissingPart[]) => {
    const message = botMissingPartsNote(parts);
    if (!message) return;
    void agentManager
      .appendTimelineItem(agentId, { type: "notification", level: "info", message })
      .catch((error: unknown) =>
        logger.warn({ err: error }, "Could not note a Bot's missing parts"),
      );
  };
  const botsTurnAdmission = createBotsTurnAdmission<AgentPromptInput>({
    runtime: botsRuntime,
    knowledge: botsKnowledgeHost.tools,
    deliveryEnabled: createBotsDeliveryPolicy({
      pages: botsPagesHost.service,
      knowledge: botsKnowledgeHost.service,
      authorizeAgent: botsPagesHost.authorizeAgent,
    }),
    learning: botsLearning,
    missingParts: (agentId, parts) => noteMissingBotParts(agentId, parts),
    grantedSkills: async (agentId, firstMessage, missed) => {
      const authorize = () => botsPagesHost.authorizeAgent(agentId);
      return botsKnowledgeHost.service.readGrantedSkills(
        {
          ownerId: "owner",
          actor: "owner",
          authorize,
          authorizeAgent: botsPagesHost.authorizeAgent,
        },
        agentId,
        undefined,
        firstMessage,
        missed,
      );
    },
    callRules: async (agentId) => {
      const dotId = await botOfAgent(agentId);
      if (!dotId) return null;
      const { document } = await chordsBotAssignmentStore.read();
      return callRulesContext(document.bots.find((bot) => bot.id === dotId)?.callRules ?? []);
    },
    scheduledExtras: async (agentId, job) => {
      const botId = await botOfAgent(agentId);
      if (!botId) return null;
      const agent = agentManager.getAgent(agentId);
      const { document } = await chordsBotAssignmentStore.read();
      return botRunExtrasContext({
        items: await botsExtras.current(),
        document,
        botId,
        job,
        known: [
          agent?.config.systemPrompt ?? "",
          readBotAgentDescriptor(agent?.labels ?? {})?.instructions ?? "",
        ].join("\n"),
      });
    },
    firstMessage: botChatTitler,
    appendContext: (prompt, context) =>
      typeof prompt === "string"
        ? `${prompt}\n\n${context}`
        : [...prompt, { type: "text", text: context }],
    stopIfCurrent: (agentId, runToken) => agentManager.cancelBotRunIfCurrent(agentId, runToken),
    diagnostic: (code) => logger.warn({ code }, "Bots turn cleanup requires attention"),
  });
  // Erasing a Bot's computer holds that Bot's new turns until it is done.
  const botComputerErase = createBotComputerEraseHost({
    serverId,
    paseoHome: config.paseoHome,
    agentManager,
    agentStorage,
    terminalManager: input.terminalManager,
    document: async () => (await chordsBotAssignmentStore.read()).document,
    enrolledDotId: (agentId) => botsRuntime.enrolledDotId(agentId),
    stopDesktop: async (dotId) => {
      await botDesktopSession?.stop(dotId);
    },
    audit: {
      startRun: (binding) => chordsHardening.audit.startRun(binding),
      failRun: (runId, reason) => chordsHardening.audit.failRun(runId, reason),
    },
  });
  agentManager.setBotTurnAdmission(
    botComputerErase.guard(
      withReactionNotes(botsTurnAdmission.admission, input.messageReactions, (error, message) =>
        logger.warn({ err: error }, message),
      ),
    ),
  );
  const botsLearningTools = {
    service: botsLearning,
    knowledge: botsKnowledgeHost.tools,
    assertSnapshotCurrent: botsTurnAdmission.assertSnapshotCurrent,
  };
  const authorizeBotsAgentSetup = async (callerId: string, targetId?: string) => {
    for (const agentId of new Set([callerId, ...(targetId ? [targetId] : [])])) {
      const agent = await readMessageAgent(agentId);
      if (
        !agent ||
        agent.internal ||
        agent.owner?.kind === "daemon" ||
        !(await botsPagesHost.authorizeAgent(agentId))
      )
        return false;
      const principalId =
        agent.owner?.kind === "device"
          ? agent.owner.principalId
          : agent.restartRecovery?.principalId;
      if (!principalId || principalId === "owner" || principalId === "local-owner") continue;
      try {
        const principal = remoteOwner.access.requirePrincipal(principalId);
        if (principal.developer || !principal.permissions.includes("daemon.manage")) return false;
      } catch {
        return false;
      }
    }
    return true;
  };
  // Fly bot compute. Absent config means bots stay on the host.
  const flyBots = createFlyChordsRuntimeFromEnv({ env: process.env });
  logFlyUnavailable(logger, flyBots, "Fly bot compute unavailable");
  // COMPAT(botCloudDesktop): a host with its own desktop image and Fly credentials runs the desktop
  // directly (self-hosting). Every other host uses the Amble Cloud control service (ADR-0169), which
  // holds the provider credential and applies the Pro entitlement and allowance. The host reads its
  // own verified tier, late bound; unknown means no entitlement.
  const flyDesktopConfig = readFlyDesktopConfig(process.env);
  logFlyUnavailable(
    logger,
    flyDesktopConfig,
    "No direct bot desktop configuration; Amble Cloud runs the desktop when signed in",
  );
  // The add-on is read on the host owner account's own bearer, held in the in-process
  // hostAccountAuthorization created with the owner routes. Installers: the desktop main
  // process over /api/host-account (local IPC owner only) or the operator-configured headless
  // account loop. With no signed-in account the holder is empty, so only the Amble AI tier
  // qualifies and everything else fails closed.
  const botDesktopEntitlement = createHostCloudEntitlementGate({
    tier: () => input.connectionHostTier()?.(),
    tokens: hostAccountAuthorization,
    read: config.accountAccess
      ? createSupabaseCloudEntitlementReader(config.accountAccess)
      : undefined,
  });
  const flyDesktopSession = flyDesktopConfig.ok
    ? createFlyBotDesktopSession({
        api: createFlyApiClient({ getAccessToken: () => flyDesktopConfig.accessToken }),
        config: flyDesktopConfig.config,
        gates: {
          hasCloudEntitlement: botDesktopEntitlement,
          isWebAccessOn: async () => webAccess.state().enabled,
          // The runtime enforces its own machine cap on every start.
          hasCapacity: async () => true,
          isRevoked: async () => false,
        },
      })
    : undefined;
  // ADR-0169: no image of its own means the Cloud control service brokers the desktop.
  const botDesktopSession = chooseBotDesktopSession({
    direct: flyDesktopSession,
    env: process.env,
    accessToken: () => hostAccountAuthorization.current()?.token ?? null,
  });
  const botDesktopService = botDesktopSession
    ? createBotDesktopService(botDesktopSession)
    : undefined;
  // Direct adapter only (the broker's control service runs its own maintenance): stop desktops
  // whose entitlement ended or that sat idle. Cleared by `disposeBotsParity`.
  const botDesktopSweepTimer = flyDesktopSession?.sweep
    ? setInterval(() => void flyDesktopSession.sweep?.().catch(() => undefined), 5 * 60_000)
    : undefined;
  botDesktopSweepTimer?.unref();
  // A project Coordinator started from the Bots screen is an ordinary agent; the host knows it from
  // the owner's Bots document, so the Coordinator tools and the handoff scope read it from there.
  const botsCoordinator = createCoordinatorHost({
    readDocument: async () => {
      const result = await botsBotsService.execute(
        { actor: "owner", current: () => true },
        { action: "get" },
      );
      if (result.type !== "document") throw new Error("CHORDS_BOT_ASSIGNMENT_UNAVAILABLE");
      return result.document;
    },
    agents: async () =>
      (await agentStorage.listAll()).map((agent) => ({
        agentId: agent.id,
        labels: agent.labels,
        archived: !!agent.archivedAt,
        title: agentManager.getAgent(agent.id)?.config.title ?? agent.title,
        status: agentManager.getAgent(agent.id)?.lifecycle ?? agent.lastStatus,
      })),
    schedules: () => scheduleService.list(),
    pages: botsPagesHost.tools,
    log: (entry, message) => logger.info(entry, message),
  });
  const { setups: botsAgentSetups, publishedDotId } = await createBotsAgentSetups(
    config.paseoHome,
    (code) => logger.warn({ code }, "Published Bot record needs attention"),
  );
  // The Owner's "Can hand work to" rule per Bot, applied to hand-offs and to the tool catalog.
  const botsHandoffRules = new BotHandoffRuleService(
    new FileBotHandoffRuleStore(path.join(config.paseoHome, "bot", "bots")),
  );
  const handoffGate = async (callerAgentId: string) => {
    // Amble permissions off: the owner's "can hand work to" rule is kept but not applied.
    if (await ambleGatesOff(callerAgentId)) return null;
    // One document read per decision, however long the lineage.
    let documentRead: ReturnType<typeof chordsBotAssignmentStore.read> | undefined;
    return botHandoffGate(
      {
        rules: () => botsHandoffRules.rules(),
        agents: async () =>
          (await agentStorage.listAll()).map((agent) => ({
            agentId: agent.id,
            labels: agent.labels,
          })),
        botIds: async (agent) => {
          const { document } = await (documentRead ??= chordsBotAssignmentStore.read());
          const ids = [
            readBotAgentDescriptor(agent.labels as Record<string, string>)?.dotId,
            ...document.chats
              .filter((chat) => chat.agentId === agent.agentId)
              .map((chat) => chat.dotId),
            await botsRuntime.enrolledDotId(agent.agentId),
            (await botsCoordinator.identify(agent.agentId))?.dotId,
          ];
          return [...new Set(ids.filter((id): id is string => !!id))];
        },
      },
      callerAgentId,
    );
  };
  const assertBotHandoffRule = createBotHandoffToolGuard({
    serverId,
    gate: handoffGate,
    agentIds: async () => [
      ...new Set([
        ...(await agentStorage.listAll()).map((agent) => agent.id),
        ...agentManager.listAgents().map((agent) => agent.id),
      ]),
    ],
    scheduleTarget: async (scheduleId) =>
      (await scheduleService.list()).find((schedule) => schedule.id === scheduleId)?.target ?? null,
  });
  let botsHandoffRecovery: BotHandoffRecoveryService | undefined;
  const chordsHardening = createChordsBotHardening({
    handoffGate,
    cloudRuntime: flyBots.ok ? flyBots.runtime : undefined,
    paseoHome: config.paseoHome,
    readIsolationPreference: createIsolationPreferenceReader(daemonConfigStore),
    provisionHostWorkspace: async ({ botId, hostWorkspaceHint }) => {
      const workspace = await workspaceProvisioning.createBotWorkspace(config.paseoHome, botId, {
        expectsInitialAgent: true,
        title: `Bots: ${hostWorkspaceHint ?? botId}`,
      });
      await emitWorkspaceUpdatesExternal([workspace.workspaceId]);
      return { workspaceId: workspace.workspaceId };
    },
    isWebAccessOn: () => webAccess.state().enabled,
    onHandoffDelivered: (handoff) =>
      botsCoordinator.tracker?.recordHandoff(handoff) ?? Promise.resolve(),
    handoffLedger: {
      delivered: async (event) => {
        const runToken = agentManager.getBotRunIdentity(event.targetAgentId)?.runToken ?? null;
        await botsHandoffRecovery?.recordDelivered({ ...event, runToken });
      },
      failed: async (event) => {
        await botsHandoffRecovery?.recordDeliveryFailed(event);
      },
    },
    coordinatorDotId: async (agentId) =>
      (await botsCoordinator.identify(agentId).catch(() => null))?.dotId ?? null,
    enrolledDotId: (agentId) => botsRuntime.enrolledDotId(agentId),
    publishedDotId,
    coordinatorHandoffScope: async (callerDotId) =>
      coordinatorHandoffScope((await chordsBotAssignmentStore.read()).document, callerDotId),
    botIdOfAgent: async (agentId) =>
      (await chordsBotAssignmentStore.read()).document.chats.find(
        (chat) => chat.agentId === agentId,
      )?.dotId ?? null,
    authorize: authorizeBotsAgentSetup,
    listBots: async () =>
      (await agentStorage.listAll()).map((agent) => ({
        agentId: agent.id,
        labels: agent.labels,
        archived: !!agent.archivedAt,
        title: agentManager.getAgent(agent.id)?.config.title ?? agent.title,
      })),
    resolveConversation: async (agentId) => {
      const agent = await readMessageAgent(agentId);
      if (!agent || agent.internal || ("archivedAt" in agent && agent.archivedAt)) return null;
      return { conversationId: agentId, ownerVisible: true };
    },
    raiseNeedsInput: async (request) => {
      const choices = request.choices?.length ? `\nChoices: ${request.choices.join(" / ")}` : "";
      const context = request.context ? `\n${request.context}` : "";
      await agentManager.appendTimelineItem(request.agentId, {
        type: "notification",
        level: request.urgency === "urgent" ? "warning" : "info",
        message: `Needs your input: ${request.question}${context}${choices}`,
      });
    },
    currentRunId: (agentId) => agentManager.getAgent(agentId)?.activeForegroundTurnId ?? null,
    sendPrompt: async ({ askerAgentId, targetAgentId, prompt, attachments }) => {
      // A paused Bot takes no hand-offs; the ledger records the failed delivery for a later retry.
      if (await botsRuntime.isAgentPaused(targetAgentId)) throw new Error("BOT_PAUSED");
      // A hand-off carries its asker's words, so it carries who steered them.
      if (!(await isAmbleOwnAgent(askerAgentId)))
        outsideSteeringFor(agentManager)?.mark(targetAgentId);
      const files = attachments ?? [];
      const resolved =
        files.length > 0
          ? await resolveAgentPrompt({
              paseoHome: config.paseoHome,
              text: prompt,
              attachments: [...files],
              logger,
            })
          : null;
      const displayAttachments = files.filter((file) => file.role !== "image");
      await sendPromptToAgent({
        agentMessages: agentMessages(),
        agentManager,
        agentStorage,
        agentId: targetAgentId,
        prompt: resolved ? resolved.prompt : prompt,
        ...(files.length > 0
          ? {
              text: prompt,
              attachments: files,
              ...(resolved?.uploadedImages.length
                ? { uploadedImages: resolved.uploadedImages }
                : {}),
              ...(displayAttachments.length > 0
                ? { runOptions: { submittedAttachments: displayAttachments } }
                : {}),
            }
          : {}),
        source: { kind: "agent-message", agentId: askerAgentId },
        activeTurnBehavior: "steer",
        taskMode: "multitask",
        clearPendingPermissions: false,
        unarchive: false,
        logger,
      });
    },
    announce: async (conversationId, text) => {
      await agentManager.appendTimelineItem(conversationId, {
        type: "notification",
        level: "warning",
        message: text,
      });
    },
    notice: async (conversationId, text) => {
      await agentManager.appendTimelineItem(conversationId, {
        type: "notification",
        level: "info",
        message: text,
      });
    },
    // `request_call`: the open phone reads this label from ordinary agent updates.
    writeCallRequestLabel: async (conversationId, value) => {
      await agentManager.updateLabels(conversationId, () => ({ [BOT_CALL_REQUEST_LABEL]: value }));
    },
    // The same request rings a closed phone, when one registered a PushKit token.
    ...(input.ringPhone ? { ringPhone: input.ringPhone } : {}),
    // The asking bot gets the target's result through the agent-subscription owner.
    // Peer mode keeps the notice informational and never tells the asker to approve the
    // target's permission request.
    subscribeFinish: async ({ callerAgentId, childAgentId }) => {
      await agentSubscriptions.subscribe({
        subscriberAgentId: callerAgentId,
        targetAgentId: childAgentId,
        peer: true,
        initiallyActive: true,
        awaitingInitialRun: true,
      });
      return {
        accept: () => {},
        reject: async () => {
          await agentSubscriptions.unsubscribe({
            subscriberAgentId: callerAgentId,
            targetAgentId: childAgentId,
          });
        },
      };
    },
    log: (entry, message) => logger.info(entry, message),
  });
  // COMPAT(botHandoffRecovery): Owner view and recovery of Bot-to-Bot handoffs. The ledger is
  // host-owned; retry/reassign goes back through chordsHardening.recoverHandoff, never around it.
  const handoffRecoveryLedger = new FileBotHandoffLedgerStore(
    path.join(config.paseoHome, "bot", "handoff-recovery"),
  );
  const describeHandoffAgents = async (agentIds: readonly string[]) => {
    const { document } = await chordsBotAssignmentStore.read();
    const found = new Map<
      string,
      { agentId: string; botId: string | null; name: string; projectIds: readonly string[] }
    >();
    const projectsOf = (botId: string | null) =>
      botId
        ? document.projects
            .filter(
              (project) => project.dotIds.includes(botId) || `coordinator-${project.id}` === botId,
            )
            .map((project) => project.id)
        : [];
    for (const agentId of agentIds) {
      const stored = await agentStorage.get(agentId).catch(() => null);
      const live = agentManager.getAgent(agentId);
      const labels = (live?.labels ?? stored?.labels ?? {}) as Record<string, string>;
      const linked = document.chats.find((chat) => chat.agentId === agentId)?.dotId ?? null;
      const coordinator = await botsCoordinator.identify(agentId).catch(() => null);
      const botId = readBotAgentDescriptor(labels)?.dotId ?? linked ?? coordinator?.dotId ?? null;
      const storedName = botId ? document.bots.find((bot) => bot.id === botId)?.name.trim() : "";
      found.set(agentId, {
        agentId,
        botId,
        name: storedName || live?.config.title || stored?.title || "Bot",
        projectIds: projectsOf(botId),
      });
    }
    return found;
  };
  const handoffTargetState = async (agentId: string): Promise<HandoffRecoveryLive> => {
    const live = agentManager.getAgent(agentId);
    if (!live) {
      const stored = await agentStorage.get(agentId).catch(() => null);
      if (!stored) return { state: "unknown" };
      return { state: stored.lastStatus === "error" ? "failed" : "idle" };
    }
    if (live.pendingPermissions.size > 0) return { state: "waiting_for_you" };
    if (
      live.lifecycle === "running" ||
      live.lifecycle === "initializing" ||
      agentManager.hasInFlightRun(agentId)
    )
      return { state: "working" };
    if (live.lifecycle === "error" || live.lastError) return { state: "failed" };
    return { state: "idle" };
  };
  const handoffRecoveryService = new BotHandoffRecoveryService({
    store: handoffRecoveryLedger,
    describe: describeHandoffAgents,
    live: handoffTargetState,
    targets: (askerAgentId, targetAgentId) =>
      chordsHardening.handoffTargets(askerAgentId, targetAgentId),
    deliver: async (delivery) => {
      await chordsHardening.recoverHandoff(delivery);
      return { runToken: agentManager.getBotRunIdentity(delivery.targetAgentId)?.runToken ?? null };
    },
    stopRun: (targetAgentId, runToken) =>
      agentManager.cancelBotRunIfCurrent(targetAgentId, runToken).then((result) => result.status),
    log: (entry, message) => logger.info(entry, message),
  });
  botsHandoffRecovery = handoffRecoveryService;
  const stopHandoffTargetWatch = watchHandoffTargets(
    (callback, options) => agentManager.subscribe(callback, options),
    (result) => {
      void handoffRecoveryService
        .recordTargetFinished(result.agentId, {
          outcome: result.outcome,
          progress: result.progress,
        })
        .catch((error) =>
          logger.warn(
            { code: "BOT_HANDOFF_RECOVERY_WATCH_FAILED", error: String(error) },
            "A handoff target finish was not recorded",
          ),
        );
    },
  );
  const stopChordsIsolationSweeper = chordsHardening.startIsolationSweeper();
  const isChordsBusy = (agentId: string) => {
    const agent = agentManager.getAgent(agentId);
    return (
      agentManager.hasInFlightRun(agentId) ||
      agent?.lifecycle === "initializing" ||
      agent?.lifecycle === "running" ||
      !!agent?.pendingPermissions.size
    );
  };
  const stopChordsBusyTracking = agentManager.subscribe(
    (event) => {
      if (event.type !== "agent_state") return;
      const descriptor = readBotAgentDescriptor(event.agent.labels);
      if (!descriptor) return;
      chordsHardening.placement.setBusy(descriptor.dotId, isChordsBusy(event.agent.id));
      const runId = event.agent.activeForegroundTurnId;
      if (runId) chordsHardening.noteRun(event.agent.id, runId);
    },
    { replayState: false },
  );
  // Bots background-wake admission: a globally paused runtime or a provider out of usage defers
  // the wake without spending its due cursor or run budget. The observer learns how the run ended.
  const botsUsageHold: BotsUsageHold = new BotsUsageHold({
    now: () => Date.now(),
    classify: classifyProviderAccountFailure,
    isBotAgent: (agentId) => botsRuntime.isBotAgent(agentId),
    target: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      if (!agent) return null;
      return {
        provider: agent.provider,
        model: agent.runtimeInfo?.model ?? agent.config.model ?? null,
      };
    },
    // The failure's own time, else the account's live usage window or usage report.
    resetsAt: async (_provider, _observedAt, { agentId, messages }) => {
      for (const message of messages) {
        const reset = await agentManager.resolveUsageReset(agentId, message);
        if (reset !== null) return reset;
      }
      return null;
    },
    store: new FileBotsUsageHoldStore(config.paseoHome),
    // Shown on the Bot's chat as background work; Stop lets the next wake try again now.
    publish: (agentId, hold) => {
      const key = { agentId, namespace: "usage-hold" as const, id: "provider" };
      if (!hold) {
        agentManager.removeDaemonBackgroundWork(key);
        return;
      }
      agentManager.setDaemonBackgroundWork({
        ...key,
        kind: BOTS_USAGE_HOLD_KIND,
        description: usageHoldDescription(hold, Date.now()),
        startedAt: new Date().toISOString(),
        countsAsRunning: false,
        nextRunAt: new Date(hold.resumesAt).toISOString(),
        stop: async () => botsUsageHold.release(agentId),
      });
    },
    diagnostic: (code) => logger.info({ code }, "Bots provider usage held"),
  });
  scheduleService.setBotAdmission(
    createBotsScheduleAdmission({
      runtime: botsRuntime,
      isBusy: isChordsBusy,
      usageHold: botsUsageHold,
    }),
  );
  scheduleService.setBotsSwitchedOff(createBotsSwitchedOffRead(botsRuntime));
  scheduleService.setBotWakeObserver({
    failed: async (agentId, error) => {
      await botsUsageHold.observeFailure(agentId, [error]);
    },
    succeeded: (agentId) => botsUsageHold.succeeded(agentId),
    manual: (agentId) => botsUsageHold.release(agentId),
  });
  // COMPAT(chordsScheduleGuard): Chords schedules only, checked on create/update/resume and never
  // on load. Every schedule that already exists when the guard is first installed is recorded once
  // as exempt, so switching the guard on cannot reject, pause or skip an existing schedule. New
  // schedules get the cadence floor, enabled cap, missed-window skip and failure fatigue; all Chords
  // runs get the schedule.run audit rows.
  const existingScheduleIds = (await scheduleService.list()).map((schedule) => schedule.id);
  scheduleService.setChordsGuard(
    createChordsScheduleGuard({
      // Amble permissions off sets the Bot schedule floor and cap aside.
      isChordsAgent: async (agentId) =>
        !(await ambleGatesOff(agentId)) && (await botsRuntime.isBotAgent(agentId)),
      store: createFileChordsScheduleGuardStore(
        path.join(config.paseoHome, "bot", "schedule-guard"),
      ),
      notify: async (agentId, text) => {
        await agentManager.appendTimelineItem(agentId, {
          type: "notification",
          level: "warning",
          message: text,
        });
      },
      audit: chordsHardening.audit,
      grandfatheredScheduleIds: existingScheduleIds,
    }),
  );
  // Chords live browser view. The gate wraps the broker for bot actions only.
  const botsLiveBrowser = createBotsLiveBrowserWiring({
    paseoHome: config.paseoHome,
    broker: browserToolsBroker,
    turnId: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      if (agent?.lifecycle !== "running") return null;
      return agent.activeForegroundTurnId ?? "autonomous";
    },
    audit: { startRun: (binding) => chordsHardening.audit.startRun(binding) },
    isBotAgent: async (agentId) => {
      const result = await botsPagesHost.service.execute(
        { ownerId: "owner", actor: "owner", authorize: async () => true },
        { action: "list_bindings" },
      );
      return result.type === "bindings" && result.bindings.some((item) => item.agentId === agentId);
    },
    grant: async (botId) => {
      const resolved = await botsComputerHost.tools.resolve(botId);
      if (!resolved) return null;
      const status = await botsComputerHost.service.request(
        { ownerId: "owner", actor: "owner", authorize: async () => true },
        { action: "status", ...resolved.target },
      );
      if (!status.grant) return null;
      return {
        browserId: status.grant.browserId,
        workspaceId: resolved.target.workspaceId,
        active: status.grant.enabled && status.browserToolsEnabled,
      };
    },
    initiator: (botId) => ({
      kind: "agent",
      sourceId: agentManager.getAgent(botId)?.activeForegroundTurnId ?? null,
    }),
    announce: async (botId, text) => {
      await agentManager.appendTimelineItem(botId, {
        type: "notification",
        level: "warning",
        message: text,
      });
    },
    // Owner-only: the existing Activity "Needs your input" and push owners. The host notice is
    // generic, so the request's reason (which may name page content) never reaches a notification.
    raiseAttention: (botId) => agentManager.raiseBotBrowserHelpAttention(botId),
    clearAttention: (botId) => agentManager.clearBotBrowserHelpAttention(botId),
    log: (entry, message) => logger.warn(entry, message),
    principalIsOwner: (principalId) => {
      if (principalId === "owner" || principalId === "local-owner") return true;
      try {
        const principal = remoteOwner.access.requirePrincipal(principalId);
        return !principal.developer && principal.permissions.includes("daemon.manage");
      } catch {
        return false;
      }
    },
  });
  const stopLiveBrowserSweep = botsLiveBrowser.start();
  void botsLiveBrowser.init().catch((error) => {
    logger.warn({ err: error }, "Chords live browser holds could not be restored");
  });
  // COMPAT(botComputerPolicy): per-bot computer rules, egress filter and dry run (added in 0.2.0).
  // ADR-0160: the Owner's saved "Always allow here" answers for computer actions, in their own file.
  // Smart auto-review (ADR-0160 Part B): manual until the Owner enables it, and only on the model
  // the Owner chose. Every decision is recorded before it takes effect.
  const botsAutoReview = createBotsAutoReview({
    directory: path.join(config.paseoHome, "bot", "auto-review"),
    models: () => listBotsAutoReviewModels({ providers: providerSnapshotManager }),
    model: createBotsAutoReviewModel({
      providers: providerSnapshotManager,
      store: daemonConfigStore,
    }),
  });
  const botsConnectionStanding = new BotsStandingAnswers(
    new FileBotsStandingPersistence(path.join(config.paseoHome, "bot", "connections-standing")),
  );
  const botsComputerStanding = new BotsComputerStandingAnswers(
    new FileBotsComputerStandingPersistence(path.join(config.paseoHome, "bot", "computer-policy")),
  );
  const botsComputerPolicy = createBotsComputerPolicyHost({
    store: new FileComputerPolicyStore(path.join(config.paseoHome, "bot", "computer-policy")),
    // chordsOwnerApprovals is built below; the port is only called after startup.
    approvals: { prepare: (approval) => chordsOwnerApprovals.prepare(approval) },
    standing: botsComputerStanding,
    // botsConnectionsHost is built below and owns the setting; only called after startup.
    asksKind: (kind) => botsConnectionsHost.service.asksKind("owner", kind),
    reviewerAnswer: (decisionId, answer) => botsAutoReview.noteOwnerAnswer(decisionId, answer),
    protectedLoopbackPorts: listenPorts(config.listen),
    audit: async (event) => {
      const runId = await chordsHardening.audit.startRun({
        botId: event.agentId,
        initiator: { kind: "agent", sourceId: event.agentId },
        action: `computer.${event.kind}.blocked`,
      });
      await chordsHardening.audit.failRun(
        runId,
        `${event.code} phase=${event.phase} host=${event.host ?? "none"} rule=${event.ruleIndex ?? "default"} reason=${event.reason}`,
      );
    },
  });
  // Auto-review shadow mode (ADR-0180): internal flag, off by default. Records only; never changes an action.
  const botsAutoReviewShadow = createBotsAutoReviewShadow({
    enabled: readAutoReviewShadowFlag(process.env),
    directory: path.join(config.paseoHome, "bot", "autoreview-shadow"),
  });
  // Auto-review act (ADR-0185): inert without the shadow log, the Owner's per-Bot setting AND the sign-off file.
  const botsAutoReviewAct = createBotsAutoReviewAct({
    directory: path.join(config.paseoHome, "bot", "autoreview-shadow"),
    log: botsAutoReviewShadow.log,
  });
  // Smart auto-review (ADR-0160 Part B): manual until the Owner enables it, and only on the model
  // the Owner chose. Every decision is recorded before it takes effect.
  const botsComputerHost = createBotsComputerHost({
    policy: botsComputerPolicy.port,
    asksPayments: input.asksPayments,
    protectedPorts: listenPorts(config.listen),
    shadow: botsAutoReviewShadow.observer,
    autoReview: botsAutoReviewAct,
    reviewer: botsAutoReview,
    audit: chordsHardening.audit,
    directory: path.join(config.paseoHome, "bot", "computer"),
    serverId,
    pages: botsPagesHost.service,
    authorizeAgent: botsPagesHost.authorizeAgent,
    recordedDotId: createRecordedBotLookup({
      serverId,
      enrolledDotId: (agentId) => botsRuntime.enrolledDotId(agentId),
      document: async () => (await chordsBotAssignmentStore.read()).document,
    }),
    diagnose: (refusal) => logger.info(refusal, "Bots computer request refused"),
    broker: botsLiveBrowser.gate(browserToolsBroker),
    hostBrowser: headlessBrowserHost.host,
    browserEnabled: () => browserToolsPolicy.isEnabled(),
    beginOperation: (agentId, signal) =>
      botsRuntime.beginAgentOperation(agentId, "computer", signal),
    agentScope: async (agentId) => {
      if (!(await botsPagesHost.authorizeAgent(agentId))) return null;
      const agent = await readMessageAgent(agentId);
      if (!agent?.workspaceId) return null;
      const workspace = await workspaceRegistry.get(agent.workspaceId);
      if (!workspace || workspace.archivedAt) return null;
      return { workspaceId: agent.workspaceId, cwd: workspace.cwd };
    },
  });
  const botsResearchTools = createBotsResearchToolPort(botsKnowledgeHost.tools);
  const botsResearchConfiguration = createBotsResearchConfiguration({
    providers: providerSnapshotManager,
    store: daemonConfigStore,
  });
  const researchAdmissions = new FileBotsResearchAdmissions(
    path.join(config.paseoHome, "bot", "research-admissions"),
  );
  const botsResearchRunner = new BotsResearchRunner({
    serverId,
    knowledge: botsKnowledgeHost.tools,
    ...botsResearchConfiguration,
    agentScope: async (agentId) => {
      if (!(await botsPagesHost.authorizeAgent(agentId))) return null;
      const scope = await botsAgentScope(agentId);
      return scope?.active && scope.workspaceId ? { workspaceId: scope.workspaceId } : null;
    },
    beginOperation: (agentId, signal) => botsRuntime.beginAgentOperation(agentId, "tool", signal),
    reserveRun: (ownerId, runId) => researchAdmissions.reserve(ownerId, runId),
  });
  invalidateBotsResearch = (agentId) => botsResearchRunner.invalidateAgent(agentId);
  const stopBotsComputerJournal = agentManager.subscribe(
    (event) => {
      if (event.type !== "agent_stream" || event.event.type !== "timeline") return;
      const timestamp = event.timestamp ? Date.parse(event.timestamp) : Date.now();
      const observation = canonicalComputerObservation(event.agentId, event.event.item, timestamp);
      if (observation)
        void botsComputerHost
          .observeCanonicalAction(observation)
          .catch(() =>
            logger.warn(
              { code: "BOT_COMPUTER_JOURNAL_UNAVAILABLE" },
              "Bots computer history could not be saved",
            ),
          );
    },
    { replayState: false },
  );
  const serviceActions = createServiceActionConnections({ paseoHome: config.paseoHome });
  const botsConnectionsHost = createBotsConnectionsHost({
    agentCeiling: async (agentId) => (await botsSlackTools?.connectionsCeiling(agentId)) ?? null,
    prelaunchMcpQualified: async (agentId) => {
      const agent = await readMessageAgent(agentId);
      return (
        !!agent &&
        (ambleOffAtLaunch(agentId) || agentManager.isBotNativeMcpProviderQualified(agent.provider))
      );
    },
    monitorContext: async (agentId) => {
      if (!botsResponsibilitiesHost) throw new Error("BOT_RESPONSIBILITY_UNAVAILABLE");
      return botsResponsibilitiesHost.monitorContext(agentId);
    },
    directory: path.join(config.paseoHome, "bot", "connections"),
    planRefuses: (name, server) =>
      !agentManager.connectionsIncluded() &&
      (isConnectorServer(name, server) || serviceActions.owns(server)),
    hostActions: serviceActions,
    pages: botsPagesHost.service,
    authorizeAgent: botsPagesHost.authorizeAgent,
    agentScope: botsAgentScope,
    registrySnapshot: () => {
      const servers = structuredClone(daemonConfigStore.get().mcp?.servers ?? {});
      return {
        servers,
        revision: createHash("sha256").update(JSON.stringify(servers)).digest("hex"),
      };
    },
    nativeMcpSuppressed: (agentId) => agentManager.isBotNativeMcpSuppressed(agentId),
    cancelAgentRun: (agentId) => cancelBotsAgentRun(agentManager, agentId),
    audit: chordsHardening.audit,
    standing: botsConnectionStanding,
    reviewer: botsAutoReview,
  });
  invalidateBotsBinding = async (agentId) => {
    botsResponsibilitiesHost?.invalidateAgent(agentId);
    invalidateBotsResearch(agentId);
    await botsConnectionsHost.service.invalidateAgent(agentId);
    await botsComputerHost.service.invalidateAgent(agentId);
    // A removed or rebound conversation ends its computer answers too.
    await botsComputerStanding.clearAgent(agentId).catch(() => undefined);
  };
  // Install before any startup restoration/native creation. Corrupt reservations fail closed.
  agentManager.setBotNativeMcpAuthority((agentId) =>
    botsConnectionsHost.service.isManaged("owner", agentId),
  );
  // Background Chords/Bot bots stay off the desktop even when the owner turned computer use on.
  input.setIsBotsManagedAgent((agentId) => botsConnectionsHost.service.isManaged("owner", agentId));
  const slackToolPrincipalId = (agent: NonNullable<Awaited<ReturnType<typeof readMessageAgent>>>) =>
    agent.owner?.kind === "device" ? agent.owner.principalId : agent.restartRecovery?.principalId;
  botsSlackTools = createBotsSlackToolsHost({
    workflows: botsWorkflows,
    pages: botsPagesHost.service,
    knowledge: botsKnowledgeHost.service,
    connections: botsConnectionsHost.service,
    runtime: botsRuntime,
    models: async () => {
      const entries = await providerSnapshotManager.listProviders({
        cwd: null,
        providers: ["claude"],
        wait: true,
      });
      return entries
        .filter((entry) => entry.provider === "claude" && entry.enabled && entry.status === "ready")
        .flatMap((entry) =>
          (entry.models ?? [])
            .filter(
              (model) =>
                model.isSelectable !== false && model.id.length > 0 && model.id.length <= 1000,
            )
            .map((model) => ({ id: model.id, label: (model.label || model.id).slice(0, 160) })),
        )
        .slice(0, 256);
    },
    readAgent: async (agentId) => {
      const agent = await readMessageAgent(agentId);
      return agent
        ? {
            id: agent.id,
            workspaceId: agent.workspaceId ?? null,
            principalId: slackToolPrincipalId(agent) ?? null,
            provider: agent.provider,
            model: agent.config?.model ?? null,
            connectionId: agent.labels?.["amble.slack.connection"] ?? null,
            mode: agent.labels?.["amble.slack.mode"] ?? null,
            active: !agent.internal && !("archivedAt" in agent && agent.archivedAt),
          }
        : null;
    },
    workspaceCurrent: async (workspaceId) => {
      const workspace = await workspaceRegistry.get(workspaceId);
      if (!workspace || workspace.archivedAt) return false;
      if (!workspace.projectId) return true;
      const project = await projectRegistry.get(workspace.projectId);
      return !!project && !project.archivedAt;
    },
    nativeProfileVerified: (agentId) => agentManager.isBotSlackToolProfileVerified(agentId),
    invalidateAgent: (agentId) => {
      invalidateBotsResearch(agentId);
      botsPagesHost.service.authorizationChanged();
      const run = agentManager.getBotRunIdentity(agentId);
      if (run)
        void agentManager
          .cancelBotRunIfCurrent(agentId, run.runToken)
          .catch(() =>
            logger.warn(
              { code: "BOT_SLACK_TOOLS_STOP_FAILED" },
              "Bots Slack work requires attention",
            ),
          );
      void botsConnectionsHost.service
        .invalidateAgent(agentId)
        .catch(() =>
          logger.warn(
            { code: "BOT_SLACK_TOOLS_CLEANUP_FAILED" },
            "Bots Slack work requires attention",
          ),
        );
    },
  });
  botsWorkflows.setToolGrantPorts(botsSlackTools.workflowPorts);
  agentManager.setBotSlackToolProfileAuthority((agentId) => botsSlackTools!.nativeProfile(agentId));
  const botsResponsibilityDelivery = createBotsResponsibilityDelivery({
    loaded: (agentId) => !!agentManager.getAgent(agentId),
    loadStoredHistory: (agentId) => agentManager.loadStoredAgentHistory(agentId),
    readCommitted: async (agentId) => (await agentManager.readCommittedTimeline(agentId)).rows,
    append: (agentId, item) => agentManager.appendTimelineItem(agentId, item),
    attention: (agentId, attention) =>
      agentManager.raiseBotResponsibilityAttention(agentId, attention),
  });
  botsResponsibilitiesHost = await createBotsResponsibilitiesHost({
    serverId,
    directory: path.join(config.paseoHome, "bot", "responsibilities"),
    storage: agentStorage,
    manager: agentManager,
    authority: {
      workspaces: workspaceRegistry,
      projects: projectRegistry,
      principal: (id) => remoteOwner.access.requirePrincipal(id),
      // Model lending is Developer-only and retired; Owner sessions hold every model.
      allowsModel: () => true,
      isRemoteProvider: (provider) => agentManager.isRemoteModelProvider(provider),
    },
    pages: botsPagesHost.service,
    connections: botsConnectionsHost.service,
    runtime: botsRuntime,
    schedules: {
      list: (...args) => scheduleService.list(...args),
      inspect: (...args) => scheduleService.inspect(...args),
      pause: (...args) => scheduleService.pause(...args),
      reserveResponsibilityWake: (...args) => scheduleService.reserveResponsibilityWake(...args),
      setResponsibilityAdmission: (...args) => scheduleService.setResponsibilityAdmission(...args),
      // The responsibility port has no "not_running" or "refused" status: a run that is not
      // running is not the current run, and a refused cancellation fails closed.
      cancelRun: async (runInput, authorize) => {
        const result = await scheduleService.cancelRun(runInput, authorize);
        if (result.status === "not_running") return { status: "not_current" };
        if (result.status === "refused") return { status: "failed" };
        return result;
      },
    },
    delivery: botsResponsibilityDelivery.delivery,
    diagnostic: (code) => logger.warn({ code }, "Bots responsibility recovery is pending"),
  });
  const botsResponsibilitiesReady = botsResponsibilitiesHost;
  // Only a real removal calls this; archive, pause, a missing sync row and an offline host do not.
  const botsScheduleRemoval = createBotsScheduleRemoval({
    listSchedules: () => scheduleService.list(),
    deleteForAgent: (agentId) => scheduleService.deleteForAgent(agentId),
    listAgents: () => agentStorage.listAll(),
  });
  const botsCostHistory = createBotCostHistoryStore(
    path.join(config.paseoHome, "reply-costs", "bots"),
  );
  const botsReset = createBotReset({
    warn: (error, botId) => logger.warn({ err: error, botId }, "Could not reset Bot"),
    serverId,
    directory: path.join(config.paseoHome, "bot", "reset-archive"),
    listAgents: () => agentStorage.listAll(),
    archiveAgent: async (agentId) => {
      await archiveAgentCommand({ agentManager, agentStorage, logger }, agentId);
    },
    listSchedules: () => scheduleService.list(),
    deleteSchedules: (agentId) => scheduleService.deleteForAgent(agentId),
    goals: botsResponsibilitiesReady.goals,
    standing: {
      list: async (botId, agentIds) => {
        const rows = new Map<string, { id: string }>();
        // "Always allow" on a connection is the Bot's, with or without a conversation.
        for (const agentId of ["", ...agentIds])
          for (const row of await botsConnectionStanding.list({ dotId: botId, agentId }))
            rows.set(row.id, row);
        for (const agentId of agentIds)
          for (const row of await botsComputerStanding.list(agentId)) rows.set(row.id, row);
        return [...rows.values()];
      },
      revoke: async (botId, agentIds) => {
        for (const agentId of ["", ...agentIds]) {
          const owner = { dotId: botId, agentId };
          for (const row of await botsConnectionStanding.list(owner))
            await botsConnectionStanding.revoke(row.id, owner);
        }
        for (const agentId of agentIds)
          for (const row of await botsComputerStanding.list(agentId))
            await botsComputerStanding.revoke(row.id, agentId);
      },
    },
    notes: (botId) => input.hostMemory.forBot(botId),
    memorySources: {
      list: (botId) => botsMemorySource.listDot(botId),
      remove: (botId) => botsMemorySource.removeDot(botId),
    },
  });
  const botsBotsService = new BotsService(
    new FileBotsPersistence(path.join(config.paseoHome, "bot", "bots")),
    {
      deleteForDot: async (dotId) => {
        // ADR-0349: the removed Bot's app memory goes with it, before its schedules.
        await botsMemorySource.removeDot(dotId);
        return botsScheduleRemoval.deleteForDot(dotId);
      },
    },
    async (previous, next) => {
      const kept = new Set(next.document.bots.map((bot) => bot.id));
      const removed = previous.document.bots
        .map((bot) => bot.id)
        .filter((botId) => !kept.has(botId));
      for (const botId of removed) {
        try {
          await botsCostHistory.remove(botId);
        } catch (error) {
          logger.warn({ err: error, botId }, "Could not delete Bot cost history");
        }
      }
      await botSpaceAccess.afterOwnerSave(previous.document, next.document);
      await botCapabilities.afterOwnerSave(previous.document, next.document);
    },
    botsReset,
  );
  const botsCapabilityDefaults = new BotCapabilityDefaultsService(
    new FileBotCapabilityDefaultsStore(path.join(config.paseoHome, "bot", "bots")),
    (previous, next) => void botCapabilities.afterDefaults(previous, next),
  );
  // The global look follows this computer, beside its Bots document in the same feature directory.
  const botsBotLookService = new BotLookService(
    new FileBotLookStore(path.join(config.paseoHome, "bot", "bots")),
  );
  const botsRunSchedules = new BotRunScheduleService(
    new FileBotRunScheduleStore(path.join(config.paseoHome, "bot", "bots")),
  );
  const botsPetsService = new BotsPetsService(
    new FileBotsPetsStore(path.join(config.paseoHome, "bot", "pets")),
  );
  const chordsRuntimeControl: ChordsRuntimeControl = {
    status: async () => {
      const result = await botsRuntime.execute(
        { ownerId: "owner", actor: "owner", authorize: async () => true },
        { action: "status" },
      );
      return { paused: result.paused, revision: result.revision, updatedAt: result.updatedAt };
    },
    setPaused: async ({ paused, expectedRevision, requestId }) => {
      const result = await botsRuntime.execute(
        { ownerId: "owner", actor: "owner", authorize: async () => true },
        { action: "set_paused", paused, expectedRevision, requestId },
      );
      return { paused: result.paused, revision: result.revision, updatedAt: result.updatedAt };
    },
  };
  const chordsBotAssignmentStore: BotAssignmentStore = {
    read: async () => {
      const result = await botsBotsService.execute(
        { actor: "owner", current: () => true },
        { action: "get" },
      );
      if (result.type !== "document") throw new Error("CHORDS_BOT_ASSIGNMENT_UNAVAILABLE");
      return { generation: result.generation, document: result.document };
    },
    write: async (expectedGeneration, document) => {
      const result = await botsBotsService.execute(
        { actor: "owner", current: () => true },
        { action: "save", expectedGeneration, document },
      );
      if (result.type === "conflict") return { type: "conflict", generation: result.generation };
      if (result.type !== "document") throw new Error("CHORDS_BOT_ASSIGNMENT_UNAVAILABLE");
      return { type: "saved", generation: result.generation, document: result.document };
    },
  };
  const recordedBotDotId = createRecordedBotLookup({
    serverId,
    enrolledDotId: (agentId) => botsRuntime.enrolledDotId(agentId),
    document: async () => (await chordsBotAssignmentStore.read()).document,
  });
  const stopBotCostHistory = startBotCostHistory({
    store: botsCostHistory,
    agentManager,
    resolveBotId: async (agentId) => {
      const labelled = readBotAgentDescriptor(agentManager.getAgent(agentId)?.labels)?.dotId;
      if (labelled && !labelled.startsWith(COORDINATOR_DOT_PREFIX)) return labelled;
      const dotId = await recordedBotDotId(agentId);
      return dotId && !dotId.startsWith(COORDINATOR_DOT_PREFIX) ? dotId : null;
    },
    warn: (error, message) => logger.warn({ err: error }, message),
  });
  const chordsSpaceCreators = createFileSpaceCreatorStore(
    path.join(config.paseoHome, "bot", "space-creators.json"),
  );
  const ownerComputerAccess = {
    ownerId: "owner",
    actor: "owner" as const,
    authorize: async () => true,
  };
  const resolveChordsComputerTarget = async (botAgentId: string) => {
    const resolved = await botsComputerHost.tools.resolve(botAgentId);
    if (!resolved) throw new Error("CHORDS_COMPUTER_UNAVAILABLE");
    return resolved.target;
  };
  const chordsComputerControl: ChordsComputerControl = {
    status: async (botAgentId) => {
      const target = await resolveChordsComputerTarget(botAgentId);
      const result = await botsComputerHost.service.request(ownerComputerAccess, {
        action: "status",
        ...target,
      });
      return { granted: result.grant?.enabled === true, revision: result.grant?.revision ?? 0 };
    },
    revoke: async (botAgentId, expectedRevision) => {
      const target = await resolveChordsComputerTarget(botAgentId);
      await botsComputerHost.service.request(ownerComputerAccess, {
        action: "revoke",
        ...target,
        expectedRevision,
      });
    },
    grantHostBrowser: async (botAgentId, expectedRevision) => {
      const target = await resolveChordsComputerTarget(botAgentId);
      await botsComputerHost.service.request(ownerComputerAccess, {
        action: "grant_host_browser",
        ...target,
        expectedRevision,
      });
    },
  };
  if (botDesktopSession) {
    // The desktop belongs to the Bot the app shows it under, and follows its computer grant.
    const dotIdFor = createRecordedBotLookup({
      serverId,
      enrolledDotId: (agentId) => botsRuntime.enrolledDotId(agentId),
      document: async () => (await chordsBotAssignmentStore.read()).document,
    });
    botsComputerHost.tools.desktop = {
      session: botDesktopSession,
      resolve: async (agentId) =>
        (await chordsComputerControl.status(agentId)).granted ? dotIdFor(agentId) : null,
    };
  }
  const syncBotPages = createPageBindingSync({
    serverId,
    pages: botsPagesHost.service,
    access: {
      ownerId: "owner",
      actor: "owner",
      authorize: async () => true,
      authorizeAgent: botsPagesHost.authorizeAgent,
    },
  });
  const botSpaceAccess = createSpaceAccessFollow({
    serverId,
    sync: syncBotPages,
    document: async () => (await chordsBotAssignmentStore.read()).document,
    enrollments: () => botsRuntime.enrollments(),
    idle: async (agentId) => {
      const agent = agentManager.getAgent(agentId) ?? (await agentStorage.get(agentId));
      if (!agent || ("archivedAt" in agent && agent.archivedAt)) return false;
      return !agentManager.hasInFlightRun(agentId);
    },
    diagnose: (code, detail) => logger.info({ code, ...detail }, "Bot Space page access"),
  });
  const botCapabilities = createCapabilityFollow({
    pages: botsPagesHost.service,
    knowledge: botsKnowledgeHost.service,
    access: {
      ownerId: "owner",
      actor: "owner",
      authorize: async () => true,
      authorizeAgent: botsPagesHost.authorizeAgent,
    },
    document: async () => (await chordsBotAssignmentStore.read()).document,
    defaults: () => botsCapabilityDefaults.current(),
    hasOwnGrant: async (agentId) => !!(await botsSlackTools?.knowledgeCeiling(agentId)),
    diagnose: (code, detail) => logger.info({ code, ...detail }, "Bot capability switches"),
  });
  const botsRecordedChats = () =>
    readRecordedBots({
      serverId,
      document: async () => (await chordsBotAssignmentStore.read()).document,
      enrollments: () => botsRuntime.enrollments(),
    });
  const stopSpaceAccessWatch = watchTurnEnds(agentManager, (agentId) => {
    void botSpaceAccess.follow(agentId).then(() => botCapabilities.follow(agentId));
  });
  const chordsOwnerApprovals = new OwnerApprovalService({
    appliers: {
      resume_runtime: createResumeRuntimeApplier(chordsRuntimeControl),
      grant_computer: createGrantComputerApplier(chordsComputerControl),
      grant_space: createGrantSpaceApplier(chordsBotAssignmentStore, syncBotPages),
      ...botsComputerPolicy.appliers,
    },
    audit: async (event) => {
      logger.info(event, "Chords owner approval");
      // ADR-0160: one audit row per decision, and a failed write denies an approval. A Bots-wide
      // change names the "bots" scope; the run-audit store's binding never comes from this record.
      await chordsHardening.audit.startRun({
        botId: event.targetBotId ?? "bots",
        initiator: { kind: "person", sourceId: null },
        action: `approval.${event.kind}.${event.outcome}`,
      });
    },
  });
  // Without workspace placement proofs the binding is undefined and the Memory mount stays off.
  const chordsMemoryLifetime = new AbortController();
  const chordsMemoryBinding = createChordsMemoryBinding({
    readAgent: async (agentId) => {
      const agent = await readMessageAgent(agentId);
      if (!agent) return null;
      return {
        id: agent.id,
        labels: agent.labels,
        archived: !!("archivedAt" in agent && agent.archivedAt),
        internal: !!agent.internal,
        workspaceId: agent.workspaceId ?? null,
        cwd: agent.cwd,
      };
    },
    capturePlacement: (workspaceId) => workspaceRegistry!.capturePlacement(workspaceId),
    authorizeAgent: async (agentId) =>
      !(await chordsRuntimeControl.status()).paused && (await authorizeBotsAgentSetup(agentId)),
    sessionIdOf: (agentId) => agentManager.getAgent(agentId)?.persistence?.sessionId ?? null,
    readMessageRevision: async (conversationId, messageId) => {
      try {
        const snapshot = await agentManager.readCommittedTimeline(conversationId);
        const row = snapshot.rows.find(
          (candidate) =>
            (candidate.item.type === "user_message" ||
              candidate.item.type === "assistant_message") &&
            (candidate.item.messageId === messageId || candidate.providerMessageId === messageId),
        );
        if (
          !row ||
          (row.item.type !== "user_message" && row.item.type !== "assistant_message") ||
          !row.item.text.trim()
        )
          return null;
        return learningMessageRevision(snapshot.epoch, row);
      } catch {
        return null;
      }
    },
    signal: chordsMemoryLifetime.signal,
  });
  // Shared person-level facts: the owner's own store, private to this host, one per owner.
  const botsPersonMemory = createPersonMemory({
    persistence: new FileUserMemoryStorage(path.join(config.paseoHome, "bot", "person-memory"))
      .profile,
  });
  const chordsMemory = chordsMemoryBinding
    ? createChordsMemoryMount({
        resolveBot: chordsMemoryBinding.resolveBot,
        authorizeBot: chordsMemoryBinding.authorizeBot,
        memoryEnabled: chordsMemoryBinding.memoryEnabled,
        resolveSessionId: chordsMemoryBinding.resolveSessionId,
        projectMemory: chordsMemoryBinding.projectMemory,
      })
    : undefined;
  const chordsRunRecall = createChordsRunRecall({
    authorizeBot: createRunRecallBotAuthority({
      readAgent: (botId) => agentStorage.get(botId),
      isHostBot: async (botId) =>
        (await botsCoordinator.identify(botId).catch(() => null)) !== null ||
        (await botsRecordedChats().catch(() => null))?.has(botId) === true,
      authorize: authorizeBotsAgentSetup,
    }),
    // Pause is a safety stop: recall fails closed while it holds.
    assertRuntimeRunning: () => botsRuntime.assertOwnerRunning("owner"),
    describeBot: async (botId) => {
      const agent = await agentStorage.get(botId);
      return agent ? { title: agentManager.getAgent(botId)?.config.title ?? agent.title } : null;
    },
    history: {
      cache: agentHistoryCache,
      readRecord: (id) => agentStorage.get(id),
      resolveProjectId: async (id) =>
        id ? ((await workspaceRegistry?.get(id))?.projectId ?? null) : null,
    },
  });
  // ADR-0349: one reviewed read-only app operation per Bot, copied as untrusted memory. It reads
  // only while the Bot is live, authorized, not paused and has memory on.
  const botsMemorySource = new BotsMemorySourceService({
    persistence: new FileMemorySourcePersistence(
      path.join(config.paseoHome, "bot", "memory-sources"),
    ),
    connections: botsConnectionsHost.service,
    memoryAllowed: async (agentId) => {
      const bound = await chordsMemoryBinding?.resolveBot(agentId);
      if (!bound || !chordsMemoryBinding) return false;
      return (
        (await chordsMemoryBinding.authorizeBot(agentId, bound.projectId)) &&
        (await chordsMemoryBinding.memoryEnabled(bound.projectId))
      );
    },
    audit: chordsHardening.audit,
    log: (entry, message) => logger.warn(entry, message),
  });
  botsMemorySource.start();
  const chordsMemoryReview =
    chordsMemory && chordsMemoryBinding
      ? createChordsMemoryReviewRpc({
          mount: chordsMemory,
          resolveBot: chordsMemoryBinding.resolveBot,
        })
      : undefined;
  const admitBotsCreation = createBotsInitialAdmission({
    pages: botsPagesHost.service,
    knowledge: botsKnowledgeHost.service,
  });
  // COMPAT(botRunReflection): off by default (daemon.chordsRunReflection.enabled). The mount owns its
  // turn subscription and disposes it on shutdown. A failure to build it leaves the feature absent
  // (the capability flag stays false) and never blocks the daemon.
  const chordsReflection = ((): {
    mount: ReflectionMount | undefined;
    services: Pick<BotsSessionServices, "runReflection">;
  } => {
    try {
      const mount = createRunReflectionMount({
        readSettings: () => daemonConfigStore.getChordsRunReflection(),
        subscribeTurns: (listener) =>
          agentManager.subscribe(
            (event) => {
              if (event.type !== "agent_stream") return;
              const kinds = {
                turn_started: "started",
                turn_completed: "completed",
                turn_failed: "failed",
                turn_canceled: "canceled",
              } as const;
              const kind = kinds[event.event.type as keyof typeof kinds];
              const runId = (event.event as { turnId?: string }).turnId;
              if (!kind || !runId) return;
              if (!readBotAgentDescriptor(agentManager.getAgent(event.agentId)?.labels ?? {}))
                return;
              const parsedAt = event.timestamp ? Date.parse(event.timestamp) : Number.NaN;
              const signal: ReflectionTurnSignal = {
                kind,
                agentId: event.agentId,
                runId,
                atMs: Number.isFinite(parsedAt) ? parsedAt : Date.now(),
              };
              listener(signal);
            },
            { replayState: false },
          ),
        assertRuntimeRunning: () => botsRuntime.assertOwnerRunning("owner"),
        isChordsBot: async (agentId) => {
          const agent = await agentStorage.get(agentId);
          return !!agent && !agent.archivedAt && !!readBotAgentDescriptor(agent.labels);
        },
        authorize: async (agentId) => {
          const agent = await agentStorage.get(agentId);
          if (!agent || agent.archivedAt || !readBotAgentDescriptor(agent.labels)) return false;
          return authorizeBotsAgentSetup(agentId);
        },
        canAdmitTurn: async (agentId) => {
          // The settlement event can arrive just before the manager clears its in-flight state for
          // the run that produced it. Give that a short, bounded moment instead of skipping the run;
          // a bot that is genuinely busy with another turn is still skipped.
          for (let attempt = 0; attempt < 10 && isChordsBusy(agentId); attempt += 1)
            await new Promise((resolve) => setTimeout(resolve, 200));
          const agent = agentManager.getAgent(agentId);
          if (!agent || isChordsBusy(agentId) || agent.managedGoal?.goal.status === "active")
            return false;
          try {
            await botsTurnAdmission.admission.assertRunning(agentId);
            return true;
          } catch {
            return false;
          }
        },
        // Committed rows after the write barrier; without a durable store the live rows are exact.
        // A lagging read can only under-count tool calls, never invent them.
        readTimeline: async (agentId) =>
          agentManager.readCommittedTimeline(agentId).then(
            (committed) => committed.rows,
            () => agentManager.getTimelineRows(agentId),
          ),
        latestInitiator: async (agentId, actions) => {
          const row = await chordsHardening.audit.latestStart(agentId, actions);
          return row
            ? { kind: row.initiator.kind, sourceId: row.initiator.sourceId, at: row.at }
            : null;
        },
        audit: chordsHardening.audit,
        // A normal turn on the bot's own conversation through the existing turn-admission path
        // (agent-manager prepares it with botTurnAdmission). Never replaces or steers a running turn.
        sendReflectionTurn: async ({ agentId, prompt, clientMessageId }) => {
          const result = await startAgentRun(agentManager, agentId, prompt, logger, {
            replaceRunning: false,
            runOptions: { goalUserRequest: false, clientMessageId },
          });
          if (result.disposition !== "turn_started")
            throw new Error("BOT_RUN_REFLECTION_TURN_NOT_STARTED");
        },
        // The Bot's own `amble.upkeep.model`, for this one turn; its chosen model is put back after.
        useUpkeepModel: createUpkeepModelPort({
          getAgent: (agentId) => agentManager.getAgent(agentId),
          listModels: (provider) => providerSnapshotManager.listModels({ provider, wait: false }),
          setModel: (agentId, model) => agentManager.setAgentModel(agentId, model),
        }),
        ledger: createFileReflectionLedger({
          directory: path.join(config.paseoHome, "bot", "run-reflection"),
          diagnostic: (code) => logger.warn({ code }, "Chords run reflection ledger"),
        }),
        now: () => Date.now(),
        diagnostic: (code, detail) => logger.debug({ code, ...detail }, "Chords run reflection"),
      });
      const runReflection = createBotsRunReflectionRpc({
        read: () => daemonConfigStore.getChordsRunReflection(),
        write: (next) => daemonConfigStore.saveChordsRunReflection(next),
      });
      return { mount, services: { runReflection } };
    } catch (error) {
      logger.warn(
        { code: "BOT_RUN_REFLECTION_UNAVAILABLE", err: error },
        "Chords run reflection is not mounted",
      );
      return { mount: undefined, services: {} };
    }
  })();
  const toollessCall = createToollessCall({
    providers: providerSnapshotManager,
    store: daemonConfigStore,
    assertNewWork,
  });
  // A Bot made in the app has no label; the host's own records say which chat is its.
  const learningBotId = async (agent: { id: string; labels: Record<string, string> }) => {
    const labelled = readBotAgentDescriptor(agent.labels)?.dotId;
    const dotId = labelled ?? (await recordedBotDotId(agent.id).catch(() => null));
    return dotId && !dotId.startsWith(COORDINATOR_DOT_PREFIX) ? dotId : null;
  };
  const readChatModel = async (agentId: string) => {
    const agent = agentManager.getAgent(agentId);
    const model = agent?.config.model ?? agent?.runtimeInfo?.model;
    return agent && model ? { provider: agent.provider, model } : null;
  };
  const assertBotRunning = async (agentId: string) => {
    const agent = agentManager.getAgent(agentId);
    if (agent && (await learningBotId(agent)))
      await botsTurnAdmission.admission.assertRunning(agentId);
  };
  // Rules learned from corrections: off per Bot until the owner turns it on; proposal only.
  const botCorrections = createBotCorrections({
    persistence: new FileCorrectionsPersistence(
      path.join(config.paseoHome, "bot", "corrections", "state.json"),
    ),
    lastReply: async (agentId, message) =>
      lastReplyBefore(await agentManager.getTimelineRows(agentId), message),
    chatModel: readChatModel,
    assertRunning: assertBotRunning,
    call: toollessCall,
    scanner: createSkillGuardScanner(),
    diagnostic: (code) => logger.warn({ code }, "Bot corrections"),
  });
  agentManager.setBotCorrections({
    ...botCorrections,
    botIdOf: learningBotId,
    missed: (agentId) => noteMissingBotParts(agentId, [{ kind: "rules" }]),
  });
  // Trying a skill change before approving it: owner-only, tool-free, runs only when asked.
  const skillCompare = createSkillCompare({
    // A chat that is not loaded keeps its provider and model in storage.
    chatModel: async (agentId) => {
      const live = await readChatModel(agentId);
      if (live) return live;
      const saved = await agentStorage.get(agentId);
      const model = saved?.config?.model ?? saved?.runtimeInfo?.model;
      return saved && !saved.archivedAt && model ? { provider: saved.provider, model } : null;
    },
    readProposal: async (proposalId) => {
      const review = await input.skillAuthoring?.()?.getReview(proposalId);
      const after = review?.proposal.afterContent;
      return review && typeof after === "string"
        ? {
            agentId: review.proposal.proposedBy.agentId,
            before: review.proposal.beforeContent,
            after,
          }
        : null;
    },
    assertRunning: assertBotRunning,
    call: toollessCall,
    pastRequests: async (agentId) => {
      const agents = agentManager.listAgents();
      const dots = await Promise.all(agents.map(learningBotId));
      const bot = dots[agents.findIndex((agent) => agent.id === agentId)];
      const ids = [
        agentId,
        ...agents
          .filter((agent, index) => bot && agent.id !== agentId && dots[index] === bot)
          .slice(0, 4)
          .map((agent) => agent.id),
      ];
      const rows = await Promise.all(ids.map((id) => agentManager.getTimelineRows(id)));
      return rows
        .flat()
        .flatMap((row) =>
          row.item.type === "user_message"
            ? [{ text: row.item.text, at: Date.parse(row.timestamp) || 0 }]
            : [],
        );
    },
  });
  const disposeChordsReflection = () => chordsReflection.mount?.dispose();
  // Background looks: at the times the person chose (proactivity settings), each Bot gets one
  // ordinary, audited turn per slot asking what changed. Same admission and authority checks as a
  // reflection turn; nothing starts for a paused runtime, a busy Bot or an unauthorized one.
  const proactivitySettings = new ProactivitySettingsStore(config.paseoHome);
  // The Owner's second model checks nudges and look replies before the person gets them, when those
  // switches are on. This is not one of Amble's permission gates, so that switch leaves it alone.
  const messageCheck = createMessageCheck({
    reviewer: botsAutoReview,
    doNotWantToHear: async () => (await proactivitySettings.get()).doNotWantToHear,
    mutedTopics: async (agentId) => (await input.proactiveNudges?.mutedTitles(agentId)) ?? [],
    timeline: (agentId) => agentManager.getTimelineRows(agentId),
  });
  bindNudgeCheck(input.proactiveNudges, messageCheck);
  const lookActivity = createLookActivity(agentManager, {
    now: () => Date.now(),
    said: (agentId, text, sourceId) =>
      void input.proactiveNudges
        ?.noteLook(agentId, text, sourceId)
        .catch(() => logger.warn({ code: "BOT_PROACTIVE_LOOK_ROW_FAILED" }, "Look not recorded")),
  });
  const lookLog = createLookLog(config.paseoHome, async (agentId) =>
    (await agentManager.getTimelineRows(agentId)).map((row) => row.item),
  );
  const stopLookLog = agentManager.subscribe(
    (event) => {
      if (event.type !== "agent_stream") return;
      const type = event.event.type;
      if (type !== "turn_completed" && type !== "turn_failed" && type !== "turn_canceled") return;
      const agent = agentManager.getAgent(event.agentId);
      if (!agent) return;
      const reply = replyFrom(
        event.event,
        { id: agent.id, title: null, provider: agent.provider },
        new Date().toISOString(),
      );
      void lookLog
        .finished(agent.id, {
          failed: type !== "turn_completed",
          costUsd: reply?.costUsd ?? null,
        })
        .catch((error: unknown) => logger.warn({ err: error }, "Could not record a Bot's look"));
    },
    { replayState: false },
  );
  const proactiveLooks = createProactiveLooks(
    {
      log: lookLog,
      readSettings: () => proactivitySettings.get(),
      listBotIds: async () =>
        (await agentStorage.listAll())
          .filter((agent) => !agent.archivedAt && !!readBotAgentDescriptor(agent.labels))
          .map((agent) => agent.id),
      assertRuntimeRunning: () => botsRuntime.assertOwnerRunning("owner"),
      authorize: async (agentId) => authorizeBotsAgentSetup(agentId),
      canAdmitTurn: async (agentId) => {
        const agent = agentManager.getAgent(agentId);
        if (!agent || isChordsBusy(agentId) || agent.managedGoal?.goal.status === "active")
          return false;
        try {
          await botsTurnAdmission.admission.assertRunning(agentId);
          if (await botsRuntime.isAgentPaused(agentId)) return false;
          return true;
        } catch {
          return false;
        }
      },
      audit: chordsHardening.audit,
      sendTurn: async ({ agentId, prompt, clientMessageId }) => {
        lookActivity.begin(agentId, clientMessageId);
        if (await messageCheck.covers("look"))
          agentManager.replyHolds.begin(agentId, clientMessageId, {
            check: (message) =>
              messageCheck.check({ agentId, kind: "look", message, at: Date.now() }),
          });
        try {
          const result = await startAgentRun(agentManager, agentId, prompt, logger, {
            replaceRunning: false,
            runOptions: { goalUserRequest: false, clientMessageId },
          });
          if (result.disposition !== "turn_started")
            throw new Error("BOT_PROACTIVE_LOOK_TURN_NOT_STARTED");
        } catch (error) {
          lookActivity.abandon(agentId);
          agentManager.replyHolds.abandon(agentId);
          throw error;
        }
      },
      quietHours,
      lastActivityAt: lookActivity.lastAt,
      hasOutsideSources: async (botId) => {
        if (Object.keys(daemonConfigStore.get().mcp?.servers ?? {}).length > 0) return true;
        if (await botsConnectionsHost.service.hasBindings("owner", botId)) return true;
        const resolved = await botsComputerHost.tools.resolve(botId);
        if (!resolved) return false;
        const status = await botsComputerHost.service.request(
          { ownerId: "owner", actor: "owner", authorize: async () => true },
          { action: "status", ...resolved.target },
        );
        return !!status.grant?.enabled;
      },
      mutedTopics: async (botId) => (await input.proactiveNudges?.mutedTitles(botId)) ?? [],
      reactions: async (botId) => (await input.proactiveNudges?.reactions(botId)) ?? [],
      ignored: async (botId) => (await input.proactiveNudges?.ignoring(botId)) ?? false,
      personChatting: () => input.proactiveNudges?.personChatting() ?? false,
      now: () => new Date(),
      diagnostic: (code, detail) => logger.debug({ code, ...detail }, "Bot proactive look"),
    },
    { directory: path.join(config.paseoHome, "bot", "proactivity") },
  );
  proactiveLooks.start();
  // COMPAT(botTracking, ADR-0179): the Owner's page Trackings. Every port is an existing owner: the
  // shared public page reader, the Bot's own granted browser, the Connections service, the live-browser
  // help request, the run audit and the Bot's chat. Nothing runs until the Owner resumes a Tracking.
  const botsTracking = createBotsTrackingHost({
    directory: path.join(config.paseoHome, "bot", "page-tracking"),
    authorizeBot: (botId) => botsPagesHost.authorizeAgent(botId),
    held: (botId) => botsRuntime.isAgentPaused(botId),
    readPage: (url, options) => {
      if (!botsResearchTools.readPage) throw new Error("BOT_TRACKING_UNAVAILABLE");
      return botsResearchTools.readPage(url, options);
    },
    computer: {
      resolve: (agentId) => botsComputerHost.tools.resolve(agentId),
      action: (resolved, action, signal) =>
        botsComputerHost.tools.service.action(resolved.access, resolved.target, action, signal),
    },
    connections: {
      execute: (request, signal) =>
        botsConnectionsHost.service.execute(
          {
            ownerId: "owner",
            callerId: "local-owner",
            actor: "owner",
            authorize: async () => true,
          },
          request,
          signal,
        ),
    },
    requestHelp: (botId, initiator, reason) =>
      botsLiveBrowser.control.requestHelp(botId, initiator, reason),
    notify: async (botId, text) => {
      await agentManager.appendTimelineItem(botId, {
        type: "notification",
        level: "info",
        message: text,
      });
    },
    audit: chordsHardening.audit,
    log: (entry, message) => logger.warn(entry, message),
  });
  const stopTracking = botsTracking.service.start();
  // COMPAT(botRoomTranscript, ADR-0186): one attributed transcript per Project room, read by the Owner
  // from the room's own Bots' conversations. The room is read from the Owner's Bots document; every
  // conversation is checked with the same Owner authority the hand-off tool uses. No Bot has a tool for it.
  const roomAgentRecords = async () =>
    (await agentStorage.listAll()).map((agent) => ({
      agentId: agent.id,
      labels: agent.labels,
      archived: !!agent.archivedAt,
    }));
  // Never launches or resumes a provider, and never reads a whole conversation: the host history
  // snapshot (bound to the agent's current identity) or a bounded tail of the canonical store.
  const readRoomTail = createRoomTailReader({
    isLoaded: (agentId) => !!agentManager.getAgent(agentId),
    readCachedPage: async (agentId) => {
      const cached = await readCachedAgentHistoryPage({
        agentId,
        cache: agentHistoryCache,
        readRecord: (id) => agentStorage.get(id),
        resolveProjectId: async (id) =>
          id ? ((await workspaceRegistry?.get(id))?.projectId ?? null) : null,
        isActive: () => true,
      }).catch(() => null);
      return cached?.isCurrent() ? cached.snapshot : null;
    },
    readStoredTail: (agentId, limit) => agentManager.fetchStoredTail(agentId, limit),
  });
  const botsRoomTranscript = createRoomTranscript({
    readDocument: async () => (await chordsBotAssignmentStore.read()).document,
    agents: roomAgentRecords,
    authorizeAgent: (agentId) => authorizeBotsAgentSetup(agentId),
    readTail: readRoomTail,
  });
  // COMPAT(botRoom): the shared Project room. One Owner message is delivered to each member Bot's
  // own conversation through the existing send path. Each target is authorized again, receives
  // only the Owner's text and a fixed room frame, and keeps its own permissions, memory, connected
  // accounts and budget. Bot replies never trigger another room send.
  const botsRoom = createRoomShared({
    readDocument: async () => (await chordsBotAssignmentStore.read()).document,
    agents: roomAgentRecords,
    authorizeAgent: (agentId) => authorizeBotsAgentSetup(agentId),
    readTail: readRoomTail,
    isWorking: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      return (
        agentManager.hasInFlightRun(agentId) ||
        agent?.lifecycle === "initializing" ||
        agent?.lifecycle === "running" ||
        !!agent?.pendingPermissions.size
      );
    },
    needsYou: (agentId) => !!agentManager.getAgent(agentId)?.pendingPermissions.size,
    activeRun: (agentId) => agentManager.getBotRunIdentity(agentId)?.runToken ?? null,
    stopRun: (agentId) => cancelBotsAgentRun(agentManager, agentId),
    sendToAgent: async ({ agentId, prompt, messageId }) => {
      await sendPromptToAgent({
        agentMessages: agentMessages(),
        agentManager,
        agentStorage,
        agentId,
        prompt,
        messageId,
        activeTurnBehavior: "steer",
        clearPendingPermissions: false,
        unarchive: false,
        logger,
      });
    },
  });
  // ADR-0186: `@Name, ...` in a Bot's finished reply is the existing hand-off to that Bot of the same
  // room, through the hand-off service above (allowlist, depth, per-run and exchange caps, duplicates,
  // audit). It reads the host's own agent events and adds no authority; a permission request raised
  // anywhere in the chain still waits for the Owner.
  const botsReplyHandoff = createReplyHandoff({
    unlimited: ambleGatesOff,
    readDocument: async () => (await chordsBotAssignmentStore.read()).document,
    agents: roomAgentRecords,
    handoff: (callerAgentId, runId, request) =>
      chordsHardening.handoffFromReply(callerAgentId, runId, request),
    announce: async (conversationId, text, level) => {
      await agentManager.appendTimelineItem(conversationId, {
        type: "notification",
        level,
        message: text,
      });
    },
    log: (entry, message) => logger.info(entry, message),
  });
  const stopReplyHandoff = watchReplies(
    (callback, options) => agentManager.subscribe(callback, options),
    (reply) => void botsReplyHandoff.onReply(reply),
  );
  const botsCapabilities: BotsSessionServices = {
    // Clients cannot widen a Bot's Spaces by saving; that is an Owner approval.
    bots: createSpaceGrantHold(botsBotsService, {
      approvals: chordsOwnerApprovals,
      diagnose: (detail) => logger.warn(detail, "Bot Space request could not be raised"),
    }),
    botLook: botsBotLookService,
    botCapabilityDefaults: botsCapabilityDefaults,
    botExtras: botsExtras,
    botRunSchedules: botsRunSchedules,
    botHandoffRules: botsHandoffRules,
    costHistory: {
      read: async (access, request) => {
        if (!access.ownerAllowed()) throw new Error("BOT_COST_HISTORY_DENIED");
        return botsCostHistory.read(request.botId, {
          days: request.days,
          today: request.today,
        });
      },
    },
    roomTranscript: botsRoomTranscript,
    room: botsRoom,
    handoffRecovery: handoffRecoveryService,
    tracking: botsTracking.service,
    pets: botsPetsService,
    runAudit: createBotsRunAuditRpc(
      chordsHardening.audit,
      // ADR-0348: a question becomes log filters through the same no-tool model owner as
      // auto-review, on the model the Owner picks for the question.
      createBotsRunAuditAsk(chordsHardening.audit, {
        models: () => listBotsAutoReviewModels({ providers: providerSnapshotManager }),
        model: createBotsAutoReviewModel({
          providers: providerSnapshotManager,
          store: daemonConfigStore,
        }),
        botName: async (botId) =>
          agentManager.getAgent(botId)?.config.title ??
          (await agentStorage.get(botId))?.title ??
          null,
      }),
    ),
    // ADR-0319: Owner-only checkpoints, curator and import preview.
    botCheckpoints: createBotsCheckpointsRpc(botsCheckpoints),
    botCurator: createBotsCuratorRpc(botsCurator),
    botImport: createBotsImportRpc(botsImport),
    ownerApprovals: createBotsOwnerApprovalsRpc(chordsOwnerApprovals),
    personMemory: botsPersonMemory,
    standingIntents: input.standingIntents,
    reports: botsKnowledgeHost.reports,
    connectorEvents: botsConnectorEvents,
    memorySource: botsMemorySource,
    ...(chordsMemory && chordsMemoryReview
      ? {
          chordsMemory: {
            kind: "bot-memory" as const,
            execute: (
              access: { ownerAllowed(): boolean },
              request: Parameters<typeof chordsMemoryReview.execute>[1],
            ) => chordsMemoryReview.execute(access, request),
          },
        }
      : {}),
    // COMPAT(botRunReflection): present only while the reflection service is mounted.
    ...chordsReflection.services,
    botCorrections,
    skillCompare,
    proactivity: createBotsProactivityRpc(proactivitySettings, input.proactiveNudges, lookLog),
    responsibilities: botsResponsibilitiesReady,
    accountSpecialists: new BotsAccountSpecialistsService({
      ownerAccountId: () => accountAccessStore?.ownerAccountId() ?? null,
      allowsCaller: (callerId, userId) => {
        if (callerId === "local-owner" || callerId === "owner") return true;
        return remoteOwner.access.allowsAccountOwner(callerId, userId);
      },
      persistence: (userId) =>
        new FileBotsSpecialistsPersistence(
          path.join(config.paseoHome, "bot", "account-specialists", userId),
        ),
    }),
    specialists: new BotsSpecialistsService(
      new FileBotsSpecialistsPersistence(path.join(config.paseoHome, "bot", "specialists")),
    ),
    runtime: botsRuntime,
    ...(input.botCloudRunAvailable ? { botCloudRun: { available: true as const } } : {}),
    learning: botsLearning,
    computer: botsComputerHost.service,
    computerErase: botComputerErase.service,
    // ADR-0173: the Owner's computer rules editor, on the existing computer request.
    computerPolicy: createBotsComputerPolicyRpc({
      serverId,
      store: botsComputerPolicy.store,
      approvals: { prepare: (approval) => chordsOwnerApprovals.prepare(approval) },
      standing: botsComputerStanding,
      askKinds: () => botsConnectionsHost.service.askKinds("owner"),
      audit: chordsHardening.audit,
      scope: (access, agentId) => botsComputerHost.rulesScope(access, agentId),
      diagnose: (refusal) => logger.warn(refusal, "Bots computer rules request refused"),
      botName: async (agentId) => agentManager.getAgent(agentId)?.config.title ?? null,
      protectedLoopbackPorts: listenPorts(config.listen),
    }),
    // ADR-0160 Part B: the Owner's auto-review setting and guidance, on the existing computer request.
    autoReview: createBotsAutoReviewRpc({
      serverId,
      service: botsAutoReview,
      scope: (access, agentId) => botsComputerHost.scope(access, agentId),
    }),
    hostBrowser: headlessBrowserHost.host ? { kind: "headless-chromium" as const } : undefined,
    botDesktop: botDesktopService,
    liveBrowser: botsLiveBrowser.host,
    get liveBrowserChannel() {
      return botsLiveBrowser.channelAvailable() ? botsLiveBrowser.host : undefined;
    },
    research: {
      execute: (access, request, signal) => botsResearchRunner.request(access, request, signal),
    },
    knowledge: botsKnowledgeHost.service,
    connections: botsConnectionsHost.service,
    workflows: botsWorkflows,
    slackTools: botsSlackTools,
    creation: {
      reserve: async (access, target) => {
        await botsConnectionsHost.service.reserveManagedAgent(access, target);
      },
      admit: createBotsCreationAdmit({
        runtime: botsRuntime,
        bind: admitBotsCreation,
        connections: botsConnectionsHost.service,
        schedule: (agentId, dotId, choice) =>
          applyChatRunSchedule({
            agentId,
            dotId,
            choice,
            saved: (id) => botsRunSchedules.chosen(id),
            getAgent: (id) => agentManager.getAgent(id),
            scheduleService,
            setLabels: (id, labels) => agentManager.updateAgentMetadata(id, { labels }),
            log: (entry, message) => logger.info(entry, message),
          }),
      }),
    },
  };
  let botsParityDisposed = false;
  // ADR-0350: chat connections may name a Bot; unbound again on dispose.
  const unbindChannelBotTarget = bindChannelBotTargetToBots(input.channelBotTarget, {
    agentScope: botsAgentScope,
    pages: botsPagesHost.service,
    runtime: botsRuntime,
    audit: chordsHardening.audit,
  });
  const disposeBotsParity = () => {
    unbindChannelBotTarget();
    if (botDesktopSweepTimer) clearInterval(botDesktopSweepTimer);
    if (botsParityDisposed) return;
    botsParityDisposed = true;
    stopBotsComputerJournal();
    stopSpaceAccessWatch();
    botSpaceAccess.dispose();
    botCapabilities.dispose();
    stopBotCheckpoints();
    stopBotDailyCopies();
    stopLiveBrowserSweep();
    stopChordsBusyTracking();
    stopReplyHandoff();
    stopHandoffTargetWatch();
    stopBotCostHistory();
    stopLookLog();
    stopChordsIsolationSweeper();
    chordsMemoryLifetime.abort();
    chordsMemory?.dispose();
    void botsMemorySource.dispose();
    disposeChordsReflection();
    proactiveLooks.dispose();
    stopTracking();
    botsResearchRunner.dispose();
    botsComputerHost.service.dispose();
    void botsAutoReviewShadow.dispose();
    botsConnectionsHost.service.dispose();
    botsResponsibilitiesReady.dispose();
    botsResponsibilityDelivery.dispose();
  };
  // Everything a binding change touches now exists. Startup does not wait for this.
  void botSpaceAccess.followAll().then(() => botCapabilities.followAll());
  // Every record that makes a conversation a Bot's, for guards such as shared chat.
  const isBotChat = createBotChatCheck({
    enrolledDotId: (agentId) => botsRuntime.enrolledDotId(agentId),
    isBotAgent: (agentId) => botsRuntime.isBotAgent(agentId),
    assignedChats: async () => (await chordsBotAssignmentStore.read()).document.chats,
    managedConnections: (agentId) => botsConnectionsHost.service.isManaged("owner", agentId),
    pageBound: botsPageMembership,
    coordinator: (agentId) => botsCoordinator.identify(agentId),
  });
  return {
    assertBotHandoffRule,
    isBotChat,
    ingestConnectorEvent: (event: ConnectorEventInput) => botsConnectorEvents.ingest(event),
    botsPagesHost,
    botsRuntime,
    botsRunSchedules,
    slackAgentService,
    botsKnowledgeHost,
    botsLearningTools,
    authorizeBotsAgentSetup,
    chordsHardening,
    botsCoordinator,
    botsRecordedChats,
    botsLiveBrowser,
    botsComputerPolicy,
    botsComputerHost,
    botsResearchConfiguration,
    botsResearchTools,
    botsConnectionsHost,
    botsResponsibilitiesReady,
    botsScheduleRemoval,
    botsPetsService,
    chordsRuntimeControl,
    chordsBotAssignmentStore,
    chordsSpaceCreators,
    syncBotPages,
    chordsComputerControl,
    chordsOwnerApprovals,
    chordsMemory,
    chordsRunRecall,
    botsMemorySource,
    botsAgentSetups,
    botsCapabilities,
    disposeBotsParity,
    /**
     * For the owner's own Bot chats: shared facts, fenced as reference data, then the owner's
     * instructions for every Bot, which are instructions and so not fenced.
     */
    ownerSharedPrompt: async () => {
      const facts = await botsPersonMemory.snapshotText(async () => true);
      const instructions = await botsPersonMemory.instructionsText(async () => true);
      return [fenceMemoryContext(facts), instructions].filter(Boolean).join("\n\n");
    },
  };
}
