import { isBotNotifyRequest, isBotPauseRequest } from "@getpaseo/protocol/bot-runtime";
import type { BotNotifyLevels, BotPauses, BotRuntimeResult } from "@getpaseo/protocol/bot-runtime";
import type {
  BotsSpecialistsService,
  BotsSpecialistsAccess,
  BotsAccountSpecialistsService,
} from "../specialists/index.js";
import { BotSpecialistsErrorSchema } from "@getpaseo/protocol/bot-specialists";
import {
  downgradeCallRules,
  downgradeHandoffNotes,
  downgradeHostBrowserSources,
  downgradeMascots,
  type BotsResult,
} from "@getpaseo/protocol/bots";
import { ConnectorEventRequestSchema } from "@getpaseo/protocol/bot-knowledge";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { BotCreationIntent } from "@getpaseo/protocol/bot-creation";
import {
  isBotAccessRequest,
  type BotAccessRequest,
  type BotConnectionTarget,
} from "@getpaseo/protocol/bot-connections";
import type {
  BotResponsibilitiesRequest,
  BotResponsibilitiesResult,
} from "@getpaseo/protocol/bot-responsibilities";
import type { BotsPagesAccess } from "../pages/index.js";
import type { BotsKnowledgeService } from "../knowledge/index.js";
import type { PersonMemory } from "../person-memory/index.js";
import type { StandingIntentsOwnerService } from "../../../chat-agents/standing-intents/index.js";
import type {
  BotKnowledgeAnyRequest,
  BotKnowledgeRequest,
  BotPersonMemoryRequest,
  BotStandingIntentRequest,
} from "@getpaseo/protocol/bot-knowledge";
import type { BotsWorkflowsService } from "../workflows/index.js";
import type { BotsRuntimeService } from "../runtime/index.js";
import type { BotComputerErase } from "../computer-erase/index.js";
import type { BotsLearningService } from "../learning/index.js";
import type { BotsComputerService } from "../computer-actions/index.js";
import type { BotsComputerPolicyRpc } from "../computer-policy/index.js";
import {
  isBotComputerAutoReviewRequest,
  isBotComputerBrowserLogRequest,
  isBotComputerEraseRequest,
  isBotComputerSignInsRequest,
  isBotComputerPolicyRequest,
} from "@getpaseo/protocol/bot-computer";
import type { BotsAutoReviewRpc } from "../auto-review/rpc.js";
import type { BotsLiveBrowserHost } from "../live-browser/index.js";
import { randomUUID } from "node:crypto";
import type { BotResearchRequest, BotResearchResult } from "@getpaseo/protocol/bot-research";
import type { BotSlackToolsRequest, BotSlackToolsResult } from "@getpaseo/protocol/bot-slack-tools";
export { deliverBotsCallEnded } from "./delivery.js";
export { botsSessionFeatureFlags } from "./features.js";
import { legacyBotsConnectionsResult } from "./connections-compat.js";
import { legacyBotsResponsibilityResult } from "../responsibilities/index.js";
import type {
  BotsConnectionsService,
  BotsConnectionsReservationAccess,
} from "../connections/index.js";

export interface BotsOwnerAccess extends BotsPagesAccess {
  actor: "owner";
  callerId: string;
  current(): boolean;
  sourceRulesSupported?: boolean;
}
export interface BotsSessionServices {
  bots?: import("../bot-sync/space-grant-hold.js").BotsClientDocument;
  /** COMPAT(botLook): the computer's global Bot look; present only when mounted; drives the flag. */
  botLook?: {
    execute(
      access: { actor: string; current(): boolean },
      input: unknown,
      signal?: AbortSignal,
    ): Promise<import("@getpaseo/protocol/bots").BotsResult>;
  };
  /** COMPAT(botChatCreation): each Bot's run schedule on this computer. */
  botRunSchedules?: {
    execute(
      access: { actor: string; current(): boolean },
      input: unknown,
      signal?: AbortSignal,
    ): Promise<import("@getpaseo/protocol/bots").BotsResult>;
  };
  /** COMPAT(botCostHistory): owner-only per-Bot daily cost totals. */
  costHistory?: {
    read(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-cost-history").BotCostHistoryRequest,
    ): Promise<import("@getpaseo/protocol/bot-cost-history").BotCostHistory>;
  };
  /** COMPAT(botHandoffRules): who each Bot may hand work to on this computer. */
  botHandoffRules?: {
    execute(
      access: { actor: string; current(): boolean },
      input: unknown,
      signal?: AbortSignal,
    ): Promise<import("@getpaseo/protocol/bots").BotsResult>;
  };
  /** COMPAT(botExtrasSync): playbooks and the other Bot extras; present only when mounted. */
  botExtras?: {
    execute(
      access: { actor: string; current(): boolean } | null,
      input: unknown,
      signal?: AbortSignal,
    ): Promise<BotsResult>;
  };
  /** COMPAT(botCapabilityDefaults): the Bots defaults; present only when mounted; drives the flag. */
  botCapabilityDefaults?: {
    execute(
      access: { actor: string; current(): boolean },
      input: unknown,
      signal?: AbortSignal,
    ): Promise<import("@getpaseo/protocol/bots").BotsResult>;
  };
  /** COMPAT(botPetLibrary): the owner's library of imported Bot sprite sheets. */
  pets?: import("../pet-library/index.js").BotsPetsService;
  /** COMPAT(botTracking, ADR-0179): the Owner's page Trackings; present only when mounted; drives the flag. */
  tracking?: {
    execute(
      access: { actor: "owner" | "agent"; current(): boolean },
      request: import("@getpaseo/protocol/bot-tracking").BotTrackingRequest,
    ): Promise<import("@getpaseo/protocol/bot-tracking").BotTrackingResult>;
  };
  /**
   * COMPAT(agUiProviders, ADR-0183): the Owner's AG-UI agent endpoints; present only when mounted;
   * drives the flag. The actor is always the Owner here: the session handler refuses anyone else.
   */
  agUi?: {
    execute(
      actor: "owner",
      request: import("@getpaseo/protocol/ag-ui-providers").AgUiProvidersRequest,
    ): Promise<import("@getpaseo/protocol/ag-ui-providers").AgUiProvidersResult>;
  };
  /**
   * COMPAT(botRoomTranscript, ADR-0186): the Owner's attributed Project room transcript; present
   * only when mounted; drives the flag. Owner-only: the session refuses anyone else first.
   */
  roomTranscript?: {
    read(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-room-transcript").BotRoomTranscriptRequest,
    ): Promise<import("@getpaseo/protocol/bot-room-transcript").BotRoomTranscriptResult>;
  };
  /**
   * COMPAT(botRoom): the Owner's shared Project room. Owner-only; each Bot keeps its own access.
   */
  room?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-room").BotRoomRequest,
    ): Promise<import("@getpaseo/protocol/bot-room").BotRoomResult>;
  };
  /**
   * COMPAT(botHandoffRecovery): the Owner's view and recovery of Bot-to-Bot handoffs; present
   * only when mounted; drives the flag. Owner-only: the session refuses anyone else first.
   */
  handoffRecovery?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-handoff-recovery").BotHandoffRecoveryRequest,
    ): Promise<import("@getpaseo/protocol/bot-handoff-recovery").BotHandoffRecoveryResult>;
  };
  /**
   * COMPAT(eventTriggers, ADR-0184): the Owner's event triggers; present only when mounted; drives the
   * flag. The actor is always the Owner here: the session handler refuses anyone else.
   */
  eventTriggers?: {
    execute(
      actor: "owner",
      request: import("@getpaseo/protocol/event-triggers").EventTriggersRequest,
    ): Promise<import("@getpaseo/protocol/event-triggers").EventTriggersResult>;
  };
  runAudit?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-run-audit").BotRunAuditRequest,
    ): Promise<import("@getpaseo/protocol/bot-run-audit").BotRunAuditResult>;
  };
  /** COMPAT(botCheckpoints, ADR-0319): owner-only Bot working-file checkpoints. */
  botCheckpoints?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsRequest,
    ): Promise<import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsResult>;
  };
  /** COMPAT(botMemorySource, ADR-0349): owner-only memory from one connected app per Bot. */
  memorySource?: {
    execute(
      session: { authorize(): Promise<boolean> },
      request: import("@getpaseo/protocol/bot-memory-source").BotMemorySourceRequest,
    ): Promise<import("@getpaseo/protocol/bot-memory-source").BotMemorySourceResult>;
  };
  /** COMPAT(botCurator, ADR-0319): owner-only deterministic skill curator. */
  botCurator?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-curator").BotCuratorRequest,
    ): Promise<import("@getpaseo/protocol/bot-curator").BotCuratorResult>;
  };
  /** COMPAT(botImport, ADR-0319): owner-only Bot package preview. */
  botImport?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-import").BotImportRequest,
    ): Promise<import("@getpaseo/protocol/bot-import").BotImportResult>;
  };
  /** ADR-0108: owner-session approval of agent-prepared Chords changes. */
  ownerApprovals?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-owner-approvals").BotOwnerApprovalsRequest,
      options?: { approvalAnswers?: boolean; spaceGrants?: boolean },
    ): Promise<import("@getpaseo/protocol/bot-owner-approvals").BotOwnerApprovalsResult>;
  };
  /**
   * COMPAT(botChordsMemory): present only when the Chords Memory mount is built with a working
   * project binding; drives the flag. `execute` is the owner review (list/decide) of bot proposals.
   */
  chordsMemory?: {
    readonly kind: "bot-memory";
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-chords-memory").BotChordsMemoryRequest,
    ): Promise<import("@getpaseo/protocol/bot-chords-memory").BotChordsMemoryResult>;
  };
  /** COMPAT(botRunReflection): present only when the reflection service is mounted; drives the flag. */
  runReflection?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-run-reflection").BotRunReflectionRequest,
    ): Promise<import("@getpaseo/protocol/bot-run-reflection").BotRunReflectionResult>;
  };
  /** COMPAT(botCorrections): rules suggested from the owner's corrections. */
  botCorrections?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-corrections").BotCorrectionsRequest,
    ): Promise<import("@getpaseo/protocol/bot-corrections").BotCorrectionsResult>;
  };
  /** COMPAT(botSkillCompare): trying a skill change before approving it. */
  skillCompare?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-skill-compare").BotSkillCompareRequest,
    ): Promise<import("@getpaseo/protocol/bot-skill-compare").BotSkillCompareResult>;
  };
  /** Present only when the proactivity setting is mounted; drives the botProactivity flag. */
  proactivity?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-proactivity").BotProactivityRequest,
    ): Promise<
      | import("@getpaseo/protocol/bot-proactivity").BotProactivitySettings
      | import("@getpaseo/protocol/bot-proactivity").BotLooks
    >;
  };
  specialists?: BotsSpecialistsService;
  responsibilities?: {
    execute(
      access: BotsOwnerAccess,
      request: BotResponsibilitiesRequest,
      signal?: AbortSignal,
    ): Promise<BotResponsibilitiesResult>;
    assertDelivery(
      access: BotsOwnerAccess,
      request: BotResponsibilitiesRequest,
      result: BotResponsibilitiesResult,
      signal?: AbortSignal,
    ): Promise<() => void>;
  };
  accountSpecialists?: BotsAccountSpecialistsService;
  knowledge?: BotsKnowledgeService;
  /** Owner-only shared person-level facts; rides `bot.knowledge.request` person_* actions. */
  personMemory?: PersonMemory;
  /** Owner-only list and cancel of standing intents; rides `bot.knowledge.request` intent_* actions. */
  standingIntents?: StandingIntentsOwnerService;
  /** Reports inbox feeds and reports; rides `bot.knowledge.request` report_* actions. */
  reports?: import("../reports/service.js").FileBotsReportsStore;
  /** Connector event rules and recent events; rides `bot.knowledge.request` connector_* actions. */
  connectorEvents?: import("../connector-events/service.js").FileBotsConnectorEventsStore;
  workflows?: BotsWorkflowsService;
  connections?: BotsConnectionsService;
  runtime?: BotsRuntimeService;
  /** COMPAT(botRunTarget): present only when a Cloud wake path or Cloud host can run one. */
  botCloudRun?: { readonly available: true };
  learning?: BotsLearningService;
  computer?: BotsComputerService;
  /** COMPAT(botComputerErase): the owner erases one Bot's computer, on `bot.computer.request`. */
  computerErase?: Pick<BotComputerErase, "execute">;
  /** ADR-0173: the Owner's computer rules, carried by `bot.computer.request` (`policy_*` actions). */
  computerPolicy?: BotsComputerPolicyRpc;
  autoReview?: BotsAutoReviewRpc;
  /** COMPAT(botHostBrowser): present only when this host runs a daemon-owned headless browser. */
  hostBrowser?: { readonly kind: "headless-chromium" };
  liveBrowser?: BotsLiveBrowserHost;
  /**
   * COMPAT(botCloudDesktop): present only when a real desktop runtime is configured on this host;
   * drives the advertised flag. Gating (entitlement, Web Access, capacity, revocation) is inside it.
   */
  botDesktop?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/bot-desktop").BotDesktopRequest,
    ): Promise<import("@getpaseo/protocol/bot-desktop").BotDesktopResult>;
  };
  /** Same host, present only while an owner-device channel exists; drives the advertised flag. */
  liveBrowserChannel?: BotsLiveBrowserHost;
  slackTools?: {
    execute(
      access: BotsOwnerAccess,
      request: BotSlackToolsRequest,
      signal?: AbortSignal,
    ): Promise<BotSlackToolsResult>;
  };
  research?: {
    execute(
      access: BotsOwnerAccess,
      request: BotResearchRequest,
      signal?: AbortSignal,
    ): Promise<BotResearchResult>;
  };
  creation?: {
    reserve(access: BotsConnectionsReservationAccess, target: BotConnectionTarget): Promise<void>;
    admit(
      access: BotsOwnerAccess,
      target: BotConnectionTarget,
      intent: BotCreationIntent,
      signal?: AbortSignal,
    ): Promise<void>;
  };
}
export type BotsSessionFeature = keyof BotsSessionServices;

/**
 * Adds services without evaluating the base's getters. Object spread would read a live getter such
 * as `liveBrowserChannel` once at startup (before any desktop browser registers) and freeze it,
 * leaving `botLiveBrowser` false and every Bot Computer tab uncontrollable.
 */
export function extendBotsSessionServices(
  base: BotsSessionServices,
  extra: Partial<BotsSessionServices>,
): BotsSessionServices {
  const merged = Object.defineProperties({}, Object.getOwnPropertyDescriptors(base));
  return Object.defineProperties(
    merged,
    Object.getOwnPropertyDescriptors(extra),
  ) as BotsSessionServices;
}

const INTENT_ACTIONS = new Set(["intent_list", "intent_cancel"]);
const isStandingIntentRequest = (
  request: BotKnowledgeAnyRequest,
): request is BotStandingIntentRequest =>
  INTENT_ACTIONS.has((request as { action?: string } | null)?.action ?? "");
const PERSON_ACTIONS = new Set(["person_list", "person_save", "person_delete"]);
const isPersonMemoryRequest = (
  request: BotKnowledgeAnyRequest,
): request is BotPersonMemoryRequest =>
  PERSON_ACTIONS.has((request as { action?: string } | null)?.action ?? "");
const REPORT_ACTIONS = new Set([
  "report_feeds",
  "report_list",
  "report_get",
  "report_mark",
  "report_delete",
  "report_mark_all_read",
  "report_create_feed",
  "report_post",
]);
const isReportRequest = (
  request: BotKnowledgeAnyRequest,
): request is import("@getpaseo/protocol/bot-knowledge").BotReportRequest =>
  REPORT_ACTIONS.has((request as { action?: string } | null)?.action ?? "");
const CONNECTOR_ACTIONS = new Set<string>(
  ConnectorEventRequestSchema.options.map((option) => option.shape.action.value),
);
const isConnectorEventRequest = (
  request: BotKnowledgeAnyRequest,
): request is import("@getpaseo/protocol/bot-knowledge").ConnectorEventRequest =>
  CONNECTOR_ACTIONS.has((request as { action?: string } | null)?.action ?? "");

/**
 * COMPAT(botHostBrowser, botPetLibrary, botHandoffNote): older clients cannot parse a host-browser
 * computer source, a bot `mascot` or a bot `handoffNote`; all are projected away for them.
 */
/**
 * Which store answers a Bots request. The look (COMPAT(botLook)), the run schedules
 * (COMPAT(botChatCreation)) and the defaults (COMPAT(botCapabilityDefaults)) ride the same request
 * pair in their own stores. A host without one
 * refuses its actions; the client asks only after the matching feature flag.
 */
function botsRequestOwner(
  action: string,
):
  | "bots"
  | "botLook"
  | "botRunSchedules"
  | "botHandoffRules"
  | "botCapabilityDefaults"
  | "botExtras" {
  if (action === "extras" || action === "save_extras") return "botExtras";
  if (action === "handoff_rule" || action === "set_handoff_rule") return "botHandoffRules";
  if (action === "look" || action === "set_look") return "botLook";
  if (action === "run_schedule" || action === "set_run_schedule") return "botRunSchedules";
  if (action === "capability_defaults" || action === "set_capability_defaults")
    return "botCapabilityDefaults";
  return "bots";
}

function projectBotsResult<T extends { type: string } | null>(
  result: T,
  support: { hostBrowser: boolean; petLibrary: boolean; handoffNote: boolean; callRules: boolean },
): T {
  if (!result || (result.type !== "document" && result.type !== "reset")) return result;
  let document = (result as unknown as { document: never }).document;
  if (!support.hostBrowser) document = downgradeHostBrowserSources(document);
  if (!support.petLibrary) document = downgradeMascots(document);
  if (!support.handoffNote) document = downgradeHandoffNotes(document);
  if (!support.callRules) document = downgradeCallRules(document);
  return { ...result, document };
}

/** Authentication/lifecycle stay in Session; this module owns the narrow service dispatch. */
export function createBotsSessionHandler(ports: {
  services: BotsSessionServices | undefined;
  ownerAllowed(): boolean;
  supports?(
    feature:
      | "botResponsibilities"
      | "botConnectionsV2"
      | "botApprovalAnswers"
      | "botSourceRules"
      | "botHostBrowser"
      | "botPetLibrary"
      | "botHandoffNote"
      | "botCallRules"
      | "botPetsChanged"
      | "botLiveBrowserGeneration"
      | "botRemoteTakeover"
      | "botTeachRecorder"
      | "botTeachDrafts"
      | "botSpaceGrantHold",
  ): boolean;
  specialistAccess?(): BotsSpecialistsAccess | null;
  callerId(): string;
  /** True when this connection comes from another device, not from this computer. */
  remoteDevice?(): boolean;
  manageBotTakeoverAccess?(): boolean;
  authorizeAgent(agentId: string): Promise<boolean>;
  signal(): AbortSignal;
  emit(message: SessionOutboundMessage): void;
}) {
  const allows = (feature: BotsSessionFeature) =>
    !!ports.services?.[feature] &&
    (feature === "specialists"
      ? ports.specialistAccess?.()?.current() === true
      : ports.ownerAllowed() &&
        (feature !== "accountSpecialists" ||
          ports.services.accountSpecialists!.available(ports.callerId())));
  const access = (): BotsOwnerAccess => ({
    ownerId: "owner",
    actor: "owner",
    callerId: ports.callerId(),
    sourceRulesSupported: ports.supports?.("botSourceRules") === true,
    current: () => !ports.signal().aborted && ports.ownerAllowed(),
    authorize: async () => !ports.signal().aborted && ports.ownerAllowed(),
    authorizeAgent: async (id) =>
      !ports.signal().aborted && ports.ownerAllowed() && ports.authorizeAgent(id),
  });
  // COMPAT(botPetsChanged, ADR-0189): tell an Owner session that understands it to re-read the pet
  // library whenever the host's copy changes. The message carries nothing to leak.
  const stopPetsChanged = ports.services?.pets?.onChange(() => {
    if (ports.signal().aborted || !allows("pets") || ports.supports?.("botPetsChanged") !== true)
      return;
    ports.emit({ type: "bot.pets.changed", payload: {} });
  });
  const liveBrowserSession = randomUUID();
  let liveBrowserWatching = false;
  const failure = (error: unknown, prefix: string) =>
    error instanceof Error && new RegExp(`^${prefix}_[A-Z_]+$`).test(error.message)
      ? error.message
      : `${prefix}_UNAVAILABLE`;
  function dispatchLiveBrowser(
    message: Extract<SessionInboundMessage, { type: "bot.live-browser.request" }>,
  ) {
    // One id per connection: its streams end when the connection's signal aborts.
    if (!liveBrowserWatching) {
      liveBrowserWatching = true;
      ports
        .signal()
        .addEventListener(
          "abort",
          () => void ports.services?.liveBrowser?.closeSession(liveBrowserSession),
          { once: true },
        );
    }
    return guarded(
      "liveBrowser",
      "BOT_LIVE",
      () =>
        ports.services!.liveBrowser!.request(
          {
            principalId: ports.callerId(),
            ownerAllowed: () => access().current(),
            supportsGeneration: () => ports.supports?.("botLiveBrowserGeneration") === true,
            supportsRecorder: () => ports.supports?.("botTeachRecorder") === true,
            supportsDrafts: () => ports.supports?.("botTeachDrafts") === true,
            fromOtherDevice: () => ports.remoteDevice?.() === true,
            supportsTakeoverSwitch: () => ports.supports?.("botRemoteTakeover") === true,
            manageTakeoverAccess: () => ports.manageBotTakeoverAccess?.() === true,
          },
          message.request,
          liveBrowserSession,
        ),
      (result, error) =>
        ports.emit({
          type: "bot.live-browser.response",
          payload: { requestId: message.requestId, result, error },
        }),
    );
  }
  function guarded<Result>(
    feature: BotsSessionFeature,
    prefix: string,
    run: () => Promise<Result>,
    reply: (result: Result | null, error: string | null) => void,
    beforeReply?: (result: Result) => void,
  ) {
    if (!allows(feature)) return Promise.reject(new Error(`${prefix}_DENIED`));
    const signal = ports.signal();
    return run().then(
      (result) => {
        if (signal.aborted || !allows(feature)) return undefined;
        try {
          beforeReply?.(result);
        } catch (error) {
          if (!signal.aborted && allows(feature)) reply(null, failure(error, prefix));
          return undefined;
        }
        if (!signal.aborted && allows(feature)) reply(result, null);
        return undefined;
      },
      (error) => {
        if (!signal.aborted && allows(feature)) reply(null, failure(error, prefix));
        return undefined;
      },
    );
  }
  function dispatchConnections(
    message: Extract<SessionInboundMessage, { type: "bot.connections.request" }>,
    signal: AbortSignal,
  ) {
    if (!allows("connections")) return Promise.reject(new Error("BOT_CONNECTIONS_DENIED"));
    const request = message.request;
    // COMPAT(botAccess, ADR-0360): computer-wide Bot settings, answered by the same owner.
    if (isBotAccessRequest(request)) return dispatchBotAccess(message.requestId, request, signal);
    if (
      (["capture_monitor_source", "set_resource", "prepare_resource"].includes(request.action) ||
        (request.action === "prepare_action" && request.effectSequence !== undefined)) &&
      !ports.supports?.("botConnectionsV2")
    )
      return Promise.reject(new Error("BOT_CONNECTIONS_UNSUPPORTED"));
    // COMPAT(botApprovalAnswers): an answer, or turning a standing answer off, is only taken from a
    // client that advertised it.
    if (
      ((request.action === "decide_action" && request.answer !== undefined) ||
        request.action === "revoke_standing") &&
      !ports.supports?.("botApprovalAnswers")
    )
      return Promise.reject(new Error("BOT_CONNECTIONS_UNSUPPORTED"));
    const service = ports.services!.connections!;
    return service
      .execute(access(), request, signal)
      .then(async (result) => {
        const assertCurrent = await service.assertDelivery(access(), request, result, signal);
        if (!signal.aborted && allows("connections")) {
          if (assertCurrent) assertCurrent();
          ports.emit({
            type: "bot.connections.response",
            payload: {
              requestId: message.requestId,
              result: legacyBotsConnectionsResult(result, {
                v2: ports.supports?.("botConnectionsV2") === true,
                approvalAnswers: ports.supports?.("botApprovalAnswers") === true,
              }),
              error: null,
            },
          });
        }
        return undefined;
      })
      .catch((error) => {
        if (!signal.aborted && allows("connections"))
          ports.emit({
            type: "bot.connections.response",
            payload: {
              requestId: message.requestId,
              result: null,
              error: failure(error, "BOT_CONNECTIONS"),
            },
          });
        return undefined;
      });
  }
  function dispatchBotAccess(requestId: string, request: BotAccessRequest, signal: AbortSignal) {
    return guarded(
      "connections",
      "BOT_CONNECTIONS",
      () => ports.services!.connections!.botAccess(access(), request, signal),
      (result, error) =>
        ports.emit({
          type: "bot.connections.response",
          payload: { requestId, result, error },
        }),
    );
  }
  function projectResponsibilityResult(ready: { result: BotResponsibilitiesResult } | null) {
    if (!ready) return null;
    if (ports.supports?.("botSourceRules")) return ready.result;
    return legacyBotsResponsibilityResult(ready.result);
  }
  /** COMPAT(agUiProviders, ADR-0183): the Owner's AG-UI endpoints; a Viewer never reaches the service. */
  function dispatchAgUi(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "agui.providers.manage.request") return undefined;
    return guarded(
      "agUi",
      "AGUI",
      () => ports.services!.agUi!.execute("owner", message.request),
      (result, error) =>
        ports.emit({
          type: "agui.providers.manage.response",
          payload: { requestId: message.requestId, result, error },
        }),
    );
  }
  /** COMPAT(botRoomTranscript, ADR-0186): the Owner's room transcript; a Viewer never reaches the service. */
  function dispatchRoomTranscript(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "bot.room-transcript.request") return undefined;
    return guarded(
      "roomTranscript",
      "BOT_ROOM_TRANSCRIPT",
      () =>
        ports.services!.roomTranscript!.read(
          { ownerAllowed: () => access().current() },
          message.request,
        ),
      (result, error) =>
        ports.emit({
          type: "bot.room-transcript.response",
          payload: { requestId: message.requestId, result, error },
        }),
    );
  }
  /** COMPAT(botRoom): the Owner's shared Project room; a Viewer never reaches the service. */
  function dispatchRoom(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "bot.room.request") return undefined;
    return guarded(
      "room",
      "BOT_ROOM",
      () =>
        ports.services!.room!.execute({ ownerAllowed: () => access().current() }, message.request),
      (result, error) =>
        ports.emit({
          type: "bot.room.response",
          payload: { requestId: message.requestId, result, error },
        }),
    );
  }
  /** COMPAT(botHandoffRecovery): the Owner's handoff recovery; a Viewer never reaches the service. */
  function dispatchHandoffRecovery(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "bot.handoff-recovery.request") return undefined;
    return guarded(
      "handoffRecovery",
      "BOT_HANDOFF_RECOVERY",
      () =>
        ports.services!.handoffRecovery!.execute(
          { ownerAllowed: () => access().current() },
          message.request,
        ),
      (result, error) =>
        ports.emit({
          type: "bot.handoff-recovery.response",
          payload: { requestId: message.requestId, result, error },
        }),
    );
  }
  /** COMPAT(eventTriggers, ADR-0184): the Owner's event triggers; a Viewer never reaches the service. */
  function dispatchEventTriggers(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "event.triggers.manage.request") return undefined;
    return guarded(
      "eventTriggers",
      "EVENT_TRIGGER",
      () => ports.services!.eventTriggers!.execute("owner", message.request),
      (result, error) =>
        ports.emit({
          type: "event.triggers.manage.response",
          payload: { requestId: message.requestId, result, error },
        }),
    );
  }
  const botHandler = {
    allows,
    access,
    dispatch(message: SessionInboundMessage): Promise<void> | undefined {
      const signal = ports.signal();
      if (message.type === "bot.bots.request") {
        const owner = botsRequestOwner(message.request.action);
        if (owner !== "bots" && ports.services && !ports.services[owner])
          return Promise.reject(new Error("BOTS_UNAVAILABLE"));
        return guarded(
          "bots",
          "BOTS",
          () =>
            ports.services![owner]!.execute(
              owner === "bots"
                ? { ...access(), holdsSpaceGrants: ports.supports?.("botSpaceGrantHold") === true }
                : access(),
              message.request,
              signal,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.bots.response",
              payload: {
                requestId: message.requestId,
                result: projectBotsResult(result, {
                  hostBrowser: ports.supports?.("botHostBrowser") === true,
                  petLibrary: ports.supports?.("botPetLibrary") === true,
                  handoffNote: ports.supports?.("botHandoffNote") === true,
                  callRules: ports.supports?.("botCallRules") === true,
                }),
                error: error as
                  | "BOTS_DENIED"
                  | "BOTS_INVALID"
                  | "BOTS_LIMIT"
                  | "BOTS_UNAVAILABLE"
                  | null,
              },
            }),
        );
      }
      if (message.type === "bot.pets.request")
        return guarded(
          "pets",
          "BOT_PETS",
          () => ports.services!.pets!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.pets.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "BOT_PETS_DENIED"
                  | "BOT_PETS_INVALID"
                  | "BOT_PETS_LIMIT"
                  | "BOT_PETS_NOT_FOUND"
                  | "BOT_PETS_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "bot.tracking.request")
        return guarded(
          "tracking",
          "BOT_TRACKING",
          () =>
            ports.services!.tracking!.execute(
              { actor: "owner", current: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.tracking.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "BOT_TRACKING_DENIED"
                  | "BOT_TRACKING_INVALID"
                  | "BOT_TRACKING_LIMIT"
                  | "BOT_TRACKING_NOT_FOUND"
                  | "BOT_TRACKING_BUSY"
                  | "BOT_TRACKING_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "bot.owner-approvals.request")
        return guarded(
          "ownerApprovals",
          "BOT_OWNER_APPROVAL",
          () =>
            ports.services!.ownerApprovals!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
              // COMPAT(botApprovalAnswers, ADR-0160): new row fields and `answer` only for a client
              // that advertised the capability; an older client keeps the Approve/Decline card.
              {
                approvalAnswers: ports.supports?.("botApprovalAnswers") === true,
                spaceGrants: ports.supports?.("botSpaceGrantHold") === true,
              },
            ),
          (result, error) =>
            ports.emit({
              type: "bot.owner-approvals.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      // COMPAT(botChordsMemory): owner review of Chords bot Memory proposals.
      if (message.type === "bot.chords-memory.request")
        return guarded(
          "chordsMemory",
          "BOT_CHORDS_MEMORY",
          () =>
            ports.services!.chordsMemory!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.chords-memory.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.run-reflection.request")
        return guarded(
          "runReflection",
          "BOT_RUN_REFLECTION",
          () =>
            ports.services!.runReflection!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.run-reflection.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.corrections.request")
        return guarded(
          "botCorrections",
          "BOT_CORRECTIONS",
          () =>
            ports.services!.botCorrections!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.corrections.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.skill-compare.request")
        return guarded(
          "skillCompare",
          "BOT_SKILL_COMPARE",
          () =>
            ports.services!.skillCompare!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.skill-compare.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.proactivity.request")
        return guarded(
          "proactivity",
          "BOT_PROACTIVITY",
          () =>
            ports.services!.proactivity!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.proactivity.response",
              payload:
                result && "type" in result
                  ? { requestId: message.requestId, result: null, looks: result, error }
                  : { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.bot-checkpoints.request")
        return guarded(
          "botCheckpoints",
          "BOT_CHECKPOINTS",
          () =>
            ports.services!.botCheckpoints!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.bot-checkpoints.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsError
                  | null,
              },
            }),
        );
      if (message.type === "bot.bot-memory-source.request")
        return guarded(
          "memorySource",
          "BOT_MEMORY_SOURCE",
          () =>
            ports.services!.memorySource!.execute(
              { authorize: access().authorize },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.bot-memory-source.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | import("@getpaseo/protocol/bot-memory-source").BotMemorySourceError
                  | null,
              },
            }),
        );
      if (message.type === "bot.bot-curator.request")
        return guarded(
          "botCurator",
          "BOT_CURATOR",
          () =>
            ports.services!.botCurator!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.bot-curator.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "BOT_CURATOR_DENIED"
                  | "BOT_CURATOR_INVALID"
                  | "BOT_CURATOR_UNAVAILABLE"
                  | "BOT_CURATOR_NOT_FOUND"
                  | null,
              },
            }),
        );
      if (message.type === "bot.bot-import.request")
        return guarded(
          "botImport",
          "BOT_IMPORT",
          () =>
            ports.services!.botImport!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.bot-import.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "BOT_IMPORT_DENIED"
                  | "BOT_IMPORT_INVALID"
                  | "BOT_IMPORT_LIMIT"
                  | "BOT_IMPORT_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "bot.cost-history.request")
        return guarded(
          "costHistory",
          "BOT_COST_HISTORY",
          () =>
            ports.services!.costHistory!.read(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.cost-history.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | import("@getpaseo/protocol/bot-cost-history").BotCostHistoryError
                  | null,
              },
            }),
        );
      if (message.type === "bot.run-audit.request")
        return guarded(
          "runAudit",
          "BOT_RUN_AUDIT",
          () =>
            ports.services!.runAudit!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.run-audit.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "BOT_RUN_AUDIT_DENIED"
                  | "BOT_RUN_AUDIT_INVALID"
                  | "BOT_RUN_AUDIT_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "bot.account-specialists.request") {
        return guarded(
          "accountSpecialists",
          "BOT_SPECIALISTS",
          () =>
            ports.services!.accountSpecialists!.execute(access(), message.userId, message.request),
          (result, error) =>
            ports.emit({
              type: "bot.account-specialists.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error ? BotSpecialistsErrorSchema.parse(error) : null,
              },
            }),
        );
      }
      if (message.type === "bot.specialists.request") {
        const caller = ports.specialistAccess?.();
        if (!caller?.current() || !ports.services?.specialists)
          return Promise.reject(new Error("BOT_SPECIALISTS_DENIED"));
        return ports.services.specialists.execute(caller, message.request).then(
          (result) => {
            if (!signal.aborted && caller.current())
              ports.emit({
                type: "bot.specialists.response",
                payload: { requestId: message.requestId, result, error: null },
              });
            return undefined;
          },
          (error: unknown) => {
            const code = BotSpecialistsErrorSchema.safeParse(
              error instanceof Error ? error.message : null,
            );
            if (!signal.aborted && caller.current())
              ports.emit({
                type: "bot.specialists.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: code.success ? code.data : "BOT_SPECIALISTS_UNAVAILABLE",
                },
              });
            return undefined;
          },
        );
      }
      if (message.type === "bot.responsibilities.request") {
        if (!ports.supports?.("botResponsibilities"))
          return Promise.reject(new Error("BOT_RESPONSIBILITY_UNSUPPORTED"));
        if (
          (message.request.action === "create" || message.request.action === "edit") &&
          message.request.sourceRule &&
          !ports.supports?.("botSourceRules")
        )
          return Promise.reject(new Error("BOT_RESPONSIBILITY_UNSUPPORTED"));
        return guarded(
          "responsibilities",
          "BOT_RESPONSIBILITY",
          async () => {
            const service = ports.services!.responsibilities!;
            const result = await service.execute(access(), message.request, signal);
            const assertCurrent = await service.assertDelivery(
              access(),
              message.request,
              result,
              signal,
            );
            return { result, assertCurrent };
          },
          (ready, error) =>
            ports.emit({
              type: "bot.responsibilities.response",
              payload: {
                requestId: message.requestId,
                result: projectResponsibilityResult(ready),
                error,
              },
            }),
          (ready) => ready.assertCurrent(),
        );
      }
      if (message.type === "bot.slack-tools.request")
        return guarded(
          "slackTools",
          "BOT_SLACK_TOOLS",
          () => ports.services!.slackTools!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.slack-tools.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.research.request")
        return guarded(
          "research",
          "BOT_RESEARCH",
          () => ports.services!.research!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.research.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.runtime.request")
        return guarded(
          "runtime",
          "BOT_RUNTIME",
          (): Promise<BotRuntimeResult | BotPauses | BotNotifyLevels> => {
            const runtime = ports.services!.runtime!;
            if (isBotPauseRequest(message.request))
              return runtime.executePause(access(), message.request, signal);
            if (isBotNotifyRequest(message.request))
              return runtime.executeNotify(access(), message.request, signal);
            return runtime.execute(access(), message.request, signal);
          },
          (result, error) =>
            ports.emit({
              type: "bot.runtime.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.learning.request")
        return guarded(
          "learning",
          "BOT_LEARNING",
          () => ports.services!.learning!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.learning.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.computer.request" && isBotComputerPolicyRequest(message.request)) {
        const request = message.request;
        return guarded(
          "computerPolicy",
          "BOT_COMPUTER",
          () => ports.services!.computerPolicy!.execute(access(), request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (
        message.type === "bot.computer.request" &&
        isBotComputerAutoReviewRequest(message.request)
      ) {
        const request = message.request;
        return guarded(
          "autoReview",
          "BOT_COMPUTER",
          () => ports.services!.autoReview!.execute(access(), request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (message.type === "bot.computer.request" && isBotComputerEraseRequest(message.request)) {
        const request = message.request;
        return guarded(
          "computerErase",
          "BOT_COMPUTER",
          () => ports.services!.computerErase!.execute(access(), request),
          (result, error) =>
            ports.emit({
              type: "bot.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (
        message.type === "bot.computer.request" &&
        isBotComputerBrowserLogRequest(message.request)
      ) {
        const request = message.request;
        return guarded(
          "computer",
          "BOT_COMPUTER",
          () => ports.services!.computer!.browserLog(access(), request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (message.type === "bot.computer.request" && isBotComputerSignInsRequest(message.request)) {
        const request = message.request;
        return guarded(
          "computer",
          "BOT_COMPUTER",
          () => ports.services!.computer!.signIns(access(), request, signal),
          (result, error) =>
            ports.emit({
              type: "bot.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (message.type === "bot.computer.request")
        return guarded(
          "computer",
          "BOT_COMPUTER",
          () =>
            ports.services!.computer!.request(
              access(),
              message.request as Parameters<BotsComputerService["request"]>[1],
              signal,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.live-browser.request") return dispatchLiveBrowser(message);
      if (message.type === "bot.bot-desktop.request")
        return guarded(
          "botDesktop",
          "BOT_DESKTOP",
          () =>
            ports.services!.botDesktop!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "bot.bot-desktop.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "bot.knowledge.request" && isStandingIntentRequest(message.request)) {
        // Owner session only (Viewers fail `allows`); never reachable from an agent.
        const request = message.request;
        if (!allows("standingIntents")) return Promise.reject(new Error("BOT_KNOWLEDGE_DENIED"));
        return ports.services!.standingIntents!.execute(access(), request).then(
          (result) => {
            if (!signal.aborted && allows("standingIntents"))
              ports.emit({
                type: "bot.knowledge.response",
                payload: { requestId: message.requestId, result, error: null },
              });
            return undefined;
          },
          (error: unknown) => {
            if (!signal.aborted)
              ports.emit({
                type: "bot.knowledge.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: failure(error, "BOT_KNOWLEDGE"),
                },
              });
            return undefined;
          },
        );
      }
      if (message.type === "bot.knowledge.request" && isReportRequest(message.request)) {
        // Owner session only; agents file and read reports through the bot_feeds tool.
        const request = message.request;
        if (!allows("reports")) return Promise.reject(new Error("BOT_REPORTS_DENIED"));
        return ports.services!.reports!.execute(request).then(
          (result) => {
            if (!signal.aborted && allows("reports"))
              ports.emit({
                type: "bot.knowledge.response",
                payload: { requestId: message.requestId, result, error: null },
              });
            return undefined;
          },
          (error: unknown) => {
            if (!signal.aborted)
              ports.emit({
                type: "bot.knowledge.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: failure(error, "BOT_REPORTS"),
                },
              });
            return undefined;
          },
        );
      }
      if (message.type === "bot.knowledge.request" && isConnectorEventRequest(message.request)) {
        // Owner session only; agents manage rules through the connector_event_rules tool.
        const request = message.request;
        if (!allows("connectorEvents"))
          return Promise.reject(new Error("BOT_CONNECTOR_EVENTS_DENIED"));
        return ports.services!.connectorEvents!.execute(request).then(
          (result) => {
            if (!signal.aborted && allows("connectorEvents"))
              ports.emit({
                type: "bot.knowledge.response",
                payload: { requestId: message.requestId, result, error: null },
              });
            return undefined;
          },
          (error: unknown) => {
            if (!signal.aborted)
              ports.emit({
                type: "bot.knowledge.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: failure(error, "BOT_CONNECTOR_EVENTS"),
                },
              });
            return undefined;
          },
        );
      }
      if (message.type === "bot.knowledge.request" && isPersonMemoryRequest(message.request)) {
        // Owner session only (Viewers fail `allows`); never reachable from an agent.
        const request = message.request;
        const deny = (error: unknown) => {
          if (!signal.aborted)
            ports.emit({
              type: "bot.knowledge.response",
              payload: {
                requestId: message.requestId,
                result: null,
                error: failure(error, "BOT_KNOWLEDGE"),
              },
            });
          return undefined;
        };
        if (!allows("personMemory")) return Promise.reject(new Error("BOT_KNOWLEDGE_DENIED"));
        return ports.services!.personMemory!.execute(access(), request).then((result) => {
          if (!signal.aborted && allows("personMemory"))
            ports.emit({
              type: "bot.knowledge.response",
              payload: { requestId: message.requestId, result, error: null },
            });
          return undefined;
        }, deny);
      }
      if (message.type === "bot.knowledge.request") {
        if (!allows("knowledge")) return Promise.reject(new Error("BOT_KNOWLEDGE_DENIED"));
        const knowledgeRequest = message.request as BotKnowledgeRequest;
        return ports.services!.knowledge!.execute(access(), knowledgeRequest, signal).then(
          (result) => {
            if (!signal.aborted && allows("knowledge"))
              ports.emit({
                type: "bot.knowledge.response",
                payload: { requestId: message.requestId, result, error: null },
              });
            return undefined;
          },
          (error) => {
            if (!signal.aborted && allows("knowledge"))
              ports.emit({
                type: "bot.knowledge.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: failure(error, "BOT_KNOWLEDGE"),
                },
              });
            return undefined;
          },
        );
      }
      if (message.type === "bot.connections.request") return dispatchConnections(message, signal);
      if (message.type === "bot.workflows.request") {
        if (!allows("workflows")) return Promise.reject(new Error("BOT_WORKFLOW_DENIED"));
        return ports.services!.workflows!.execute(access(), message.request).then((result) => {
          if (!signal.aborted && allows("workflows"))
            ports.emit({
              type: "bot.workflows.response",
              payload: { requestId: message.requestId, result },
            });
          return undefined;
        });
      }
      return undefined;
    },
  };
  return {
    ...botHandler,
    /** Stops forwarding host events when the session ends. */
    dispose: () => stopPetsChanged?.(),
    dispatch: (message: SessionInboundMessage) =>
      dispatchAgUi(message) ??
      dispatchRoomTranscript(message) ??
      dispatchRoom(message) ??
      dispatchHandoffRecovery(message) ??
      dispatchEventTriggers(message) ??
      botHandler.dispatch(message),
  };
}
