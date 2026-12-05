import type {
  BotsSpecialistsService,
  BotsSpecialistsAccess,
  BotsAccountSpecialistsService,
} from "../specialists/index.js";
import { SongSpecialistsErrorSchema } from "@getpaseo/protocol/song-specialists";
import { downgradeHostBrowserSources, downgradeMascots } from "@getpaseo/protocol/song-bots";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import {
  isSongBotAccessRequest,
  type SongBotAccessRequest,
  type SongConnectionTarget,
} from "@getpaseo/protocol/song-connections";
import type {
  SongResponsibilitiesRequest,
  SongResponsibilitiesResult,
} from "@getpaseo/protocol/song-responsibilities";
import type { BotsPagesAccess } from "../pages/index.js";
import type { BotsKnowledgeService } from "../knowledge/index.js";
import type { PersonMemory } from "../person-memory/index.js";
import type {
  SongKnowledgeAnyRequest,
  SongKnowledgeRequest,
  SongPersonMemoryRequest,
} from "@getpaseo/protocol/song-knowledge";
import type { BotsWorkflowsService } from "../workflows/index.js";
import type { BotsRuntimeService } from "../runtime/index.js";
import type { BotsLearningService } from "../learning/index.js";
import type { BotsComputerService } from "../computer-actions/index.js";
import type { BotsComputerPolicyRpc } from "../computer-policy/index.js";
import {
  isSongComputerAutoReviewRequest,
  isSongComputerPolicyRequest,
} from "@getpaseo/protocol/song-computer";
import type { BotsAutoReviewRpc } from "../auto-review/rpc.js";
import type { BotsLiveBrowserHost } from "../live-browser/index.js";
import { randomUUID } from "node:crypto";
import type { SongResearchRequest, SongResearchResult } from "@getpaseo/protocol/song-research";
import type {
  SongSlackToolsRequest,
  SongSlackToolsResult,
} from "@getpaseo/protocol/song-slack-tools";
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
  bots?: import("../bot-sync/index.js").BotsService;
  /** COMPAT(songBotLook): the computer's global Bot look; present only when mounted; drives the flag. */
  botLook?: {
    execute(
      access: { actor: string; current(): boolean },
      input: unknown,
      signal?: AbortSignal,
    ): Promise<import("@getpaseo/protocol/song-bots").SongBotsResult>;
  };
  /** COMPAT(songChatCreation): each Bot's run schedule on this computer. */
  botRunSchedules?: {
    execute(
      access: { actor: string; current(): boolean },
      input: unknown,
      signal?: AbortSignal,
    ): Promise<import("@getpaseo/protocol/song-bots").SongBotsResult>;
  };
  /** COMPAT(songPetLibrary): the owner's library of imported Bot sprite sheets. */
  pets?: import("../pet-library/index.js").BotsPetsService;
  /** COMPAT(songTracking, ADR-0179): the Owner's page Trackings; present only when mounted; drives the flag. */
  tracking?: {
    execute(
      access: { actor: "owner" | "agent"; current(): boolean },
      request: import("@getpaseo/protocol/song-tracking").SongTrackingRequest,
    ): Promise<import("@getpaseo/protocol/song-tracking").SongTrackingResult>;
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
   * COMPAT(songRoomTranscript, ADR-0186): the Owner's attributed Project room transcript; present
   * only when mounted; drives the flag. Owner-only: the session refuses anyone else first.
   */
  roomTranscript?: {
    read(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-room-transcript").SongRoomTranscriptRequest,
    ): Promise<import("@getpaseo/protocol/song-room-transcript").SongRoomTranscriptResult>;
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
      request: import("@getpaseo/protocol/song-run-audit").SongRunAuditRequest,
    ): Promise<import("@getpaseo/protocol/song-run-audit").SongRunAuditResult>;
  };
  /** COMPAT(botCheckpoints, ADR-0319): owner-only Bot working-file checkpoints. */
  botCheckpoints?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-bot-checkpoints").BotCheckpointsRequest,
    ): Promise<import("@getpaseo/protocol/song-bot-checkpoints").BotCheckpointsResult>;
  };
  /** COMPAT(botMemorySource, ADR-0349): owner-only memory from one connected app per Bot. */
  memorySource?: {
    execute(
      session: { authorize(): Promise<boolean> },
      request: import("@getpaseo/protocol/song-bot-memory-source").SongBotMemorySourceRequest,
    ): Promise<import("@getpaseo/protocol/song-bot-memory-source").SongBotMemorySourceResult>;
  };
  /** COMPAT(botCurator, ADR-0319): owner-only deterministic skill curator. */
  botCurator?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-bot-curator").BotCuratorRequest,
    ): Promise<import("@getpaseo/protocol/song-bot-curator").BotCuratorResult>;
  };
  /** COMPAT(songBotImport, ADR-0319): owner-only Bot package preview. */
  botImport?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-bot-import").BotImportRequest,
    ): Promise<import("@getpaseo/protocol/song-bot-import").BotImportResult>;
  };
  /** ADR-0108: owner-session approval of agent-prepared Chords changes. */
  ownerApprovals?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-owner-approvals").SongOwnerApprovalsRequest,
      options?: { approvalAnswers?: boolean },
    ): Promise<import("@getpaseo/protocol/song-owner-approvals").SongOwnerApprovalsResult>;
  };
  /**
   * COMPAT(songChordsMemory): present only when the Chords Memory mount is built with a working
   * project binding; drives the flag. `execute` is the owner review (list/decide) of bot proposals.
   */
  chordsMemory?: {
    readonly kind: "bot-memory";
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-chords-memory").SongChordsMemoryRequest,
    ): Promise<import("@getpaseo/protocol/song-chords-memory").SongChordsMemoryResult>;
  };
  /** COMPAT(songRunReflection): present only when the reflection service is mounted; drives the flag. */
  runReflection?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-run-reflection").SongRunReflectionRequest,
    ): Promise<import("@getpaseo/protocol/song-run-reflection").SongRunReflectionResult>;
  };
  specialists?: BotsSpecialistsService;
  responsibilities?: {
    execute(
      access: BotsOwnerAccess,
      request: SongResponsibilitiesRequest,
      signal?: AbortSignal,
    ): Promise<SongResponsibilitiesResult>;
    assertDelivery(
      access: BotsOwnerAccess,
      request: SongResponsibilitiesRequest,
      result: SongResponsibilitiesResult,
      signal?: AbortSignal,
    ): Promise<() => void>;
  };
  accountSpecialists?: BotsAccountSpecialistsService;
  knowledge?: BotsKnowledgeService;
  /** Owner-only shared person-level facts; rides `song.knowledge.request` person_* actions. */
  personMemory?: PersonMemory;
  workflows?: BotsWorkflowsService;
  connections?: BotsConnectionsService;
  runtime?: BotsRuntimeService;
  /** COMPAT(botRunTarget): present only when a Cloud wake path or Cloud host can run one. */
  botCloudRun?: { readonly available: true };
  learning?: BotsLearningService;
  computer?: BotsComputerService;
  /** ADR-0173: the Owner's computer rules, carried by `song.computer.request` (`policy_*` actions). */
  computerPolicy?: BotsComputerPolicyRpc;
  autoReview?: BotsAutoReviewRpc;
  /** COMPAT(songHostBrowser): present only when this host runs a daemon-owned headless browser. */
  hostBrowser?: { readonly kind: "headless-chromium" };
  liveBrowser?: BotsLiveBrowserHost;
  /**
   * COMPAT(botCloudDesktop): present only when a real desktop runtime is configured on this host;
   * drives the advertised flag. Gating (entitlement, Web Access, capacity, revocation) is inside it.
   */
  botDesktop?: {
    execute(
      access: { ownerAllowed(): boolean },
      request: import("@getpaseo/protocol/song-bot-desktop").SongBotDesktopRequest,
    ): Promise<import("@getpaseo/protocol/song-bot-desktop").SongBotDesktopResult>;
  };
  /** Same host, present only while an owner-device channel exists; drives the advertised flag. */
  liveBrowserChannel?: BotsLiveBrowserHost;
  slackTools?: {
    execute(
      access: BotsOwnerAccess,
      request: SongSlackToolsRequest,
      signal?: AbortSignal,
    ): Promise<SongSlackToolsResult>;
  };
  research?: {
    execute(
      access: BotsOwnerAccess,
      request: SongResearchRequest,
      signal?: AbortSignal,
    ): Promise<SongResearchResult>;
  };
  creation?: {
    reserve(access: BotsConnectionsReservationAccess, target: SongConnectionTarget): Promise<void>;
    admit(
      access: BotsOwnerAccess,
      target: SongConnectionTarget,
      intent: SongCreationIntent,
      signal?: AbortSignal,
    ): Promise<void>;
  };
}
export type BotsSessionFeature = keyof BotsSessionServices;

/**
 * Adds services without evaluating the base's getters. Object spread would read a live getter such
 * as `liveBrowserChannel` once at startup (before any desktop browser registers) and freeze it,
 * leaving `songLiveBrowser` false and every Bot Computer tab uncontrollable.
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

const PERSON_ACTIONS = new Set(["person_list", "person_save", "person_delete"]);
const isPersonMemoryRequest = (
  request: SongKnowledgeAnyRequest,
): request is SongPersonMemoryRequest =>
  PERSON_ACTIONS.has((request as { action?: string } | null)?.action ?? "");

/**
 * COMPAT(songHostBrowser, songPetLibrary): older clients cannot parse a host-browser computer
 * source or a bot `mascot`; both are projected away for them.
 */
/**
 * Which store answers a Bots request. The look (COMPAT(songBotLook)) and the run schedules
 * (COMPAT(songChatCreation)) ride the same request pair in their own stores. A host without one
 * refuses its actions; the client asks only after the matching feature flag.
 */
function botsRequestOwner(action: string): "bots" | "botLook" | "botRunSchedules" {
  if (action === "look" || action === "set_look") return "botLook";
  if (action === "run_schedule" || action === "set_run_schedule") return "botRunSchedules";
  return "bots";
}

function projectBotsResult<T extends { type: string } | null>(
  result: T,
  support: { hostBrowser: boolean; petLibrary: boolean },
): T {
  if (!result || result.type !== "document") return result;
  let document = (result as unknown as { document: never }).document;
  if (!support.hostBrowser) document = downgradeHostBrowserSources(document);
  if (!support.petLibrary) document = downgradeMascots(document);
  return { ...result, document };
}

/** Authentication/lifecycle stay in Session; this module owns the narrow service dispatch. */
export function createBotsSessionHandler(ports: {
  services: BotsSessionServices | undefined;
  ownerAllowed(): boolean;
  supports?(
    feature:
      | "songResponsibilities"
      | "songConnectionsV2"
      | "songApprovalAnswers"
      | "songSourceRules"
      | "songHostBrowser"
      | "songPetLibrary"
      | "songPetsChanged"
      | "botLiveBrowserGeneration"
      | "songTeachRecorder"
      | "songTeachDrafts",
  ): boolean;
  specialistAccess?(): BotsSpecialistsAccess | null;
  callerId(): string;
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
    sourceRulesSupported: ports.supports?.("songSourceRules") === true,
    current: () => !ports.signal().aborted && ports.ownerAllowed(),
    authorize: async () => !ports.signal().aborted && ports.ownerAllowed(),
    authorizeAgent: async (id) =>
      !ports.signal().aborted && ports.ownerAllowed() && ports.authorizeAgent(id),
  });
  // COMPAT(songPetsChanged, ADR-0189): tell an Owner session that understands it to re-read the pet
  // library whenever the host's copy changes. The message carries nothing to leak.
  const stopPetsChanged = ports.services?.pets?.onChange(() => {
    if (ports.signal().aborted || !allows("pets") || ports.supports?.("songPetsChanged") !== true)
      return;
    ports.emit({ type: "song.pets.changed", payload: {} });
  });
  const liveBrowserSession = randomUUID();
  let liveBrowserWatching = false;
  const failure = (error: unknown, prefix: string) =>
    error instanceof Error && new RegExp(`^${prefix}_[A-Z_]+$`).test(error.message)
      ? error.message
      : `${prefix}_UNAVAILABLE`;
  function dispatchLiveBrowser(
    message: Extract<SessionInboundMessage, { type: "song.live-browser.request" }>,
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
      "SONG_LIVE",
      () =>
        ports.services!.liveBrowser!.request(
          {
            principalId: ports.callerId(),
            ownerAllowed: () => access().current(),
            supportsGeneration: () => ports.supports?.("botLiveBrowserGeneration") === true,
            supportsRecorder: () => ports.supports?.("songTeachRecorder") === true,
            supportsDrafts: () => ports.supports?.("songTeachDrafts") === true,
          },
          message.request,
          liveBrowserSession,
        ),
      (result, error) =>
        ports.emit({
          type: "song.live-browser.response",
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
      },
    );
  }
  function dispatchConnections(
    message: Extract<SessionInboundMessage, { type: "song.connections.request" }>,
    signal: AbortSignal,
  ) {
    if (!allows("connections")) return Promise.reject(new Error("SONG_CONNECTIONS_DENIED"));
    const request = message.request;
    // COMPAT(songBotAccess, ADR-0360): computer-wide Bot settings, answered by the same owner.
    if (isSongBotAccessRequest(request))
      return dispatchBotAccess(message.requestId, request, signal);
    if (
      (["capture_monitor_source", "set_resource", "prepare_resource"].includes(request.action) ||
        (request.action === "prepare_action" && request.effectSequence !== undefined)) &&
      !ports.supports?.("songConnectionsV2")
    )
      return Promise.reject(new Error("SONG_CONNECTIONS_UNSUPPORTED"));
    // COMPAT(songApprovalAnswers): an answer, or turning a standing answer off, is only taken from a
    // client that advertised it.
    if (
      ((request.action === "decide_action" && request.answer !== undefined) ||
        request.action === "revoke_standing") &&
      !ports.supports?.("songApprovalAnswers")
    )
      return Promise.reject(new Error("SONG_CONNECTIONS_UNSUPPORTED"));
    const service = ports.services!.connections!;
    return service
      .execute(access(), request, signal)
      .then(async (result) => {
        const assertCurrent = await service.assertDelivery(access(), request, result, signal);
        if (!signal.aborted && allows("connections")) {
          if (assertCurrent) assertCurrent();
          ports.emit({
            type: "song.connections.response",
            payload: {
              requestId: message.requestId,
              result: legacyBotsConnectionsResult(result, {
                v2: ports.supports?.("songConnectionsV2") === true,
                approvalAnswers: ports.supports?.("songApprovalAnswers") === true,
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
            type: "song.connections.response",
            payload: {
              requestId: message.requestId,
              result: null,
              error: failure(error, "SONG_CONNECTIONS"),
            },
          });
        return undefined;
      });
  }
  function dispatchBotAccess(
    requestId: string,
    request: SongBotAccessRequest,
    signal: AbortSignal,
  ) {
    return guarded(
      "connections",
      "SONG_CONNECTIONS",
      () => ports.services!.connections!.botAccess(access(), request, signal),
      (result, error) =>
        ports.emit({
          type: "song.connections.response",
          payload: { requestId, result, error },
        }),
    );
  }
  function projectResponsibilityResult(ready: { result: SongResponsibilitiesResult } | null) {
    if (!ready) return null;
    if (ports.supports?.("songSourceRules")) return ready.result;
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
  /** COMPAT(songRoomTranscript, ADR-0186): the Owner's room transcript; a Viewer never reaches the service. */
  function dispatchRoomTranscript(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "song.room-transcript.request") return undefined;
    return guarded(
      "roomTranscript",
      "SONG_ROOM_TRANSCRIPT",
      () =>
        ports.services!.roomTranscript!.read(
          { ownerAllowed: () => access().current() },
          message.request,
        ),
      (result, error) =>
        ports.emit({
          type: "song.room-transcript.response",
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
  const songHandler = {
    allows,
    access,
    dispatch(message: SessionInboundMessage): Promise<void> | undefined {
      const signal = ports.signal();
      if (message.type === "song.bots.request") {
        const owner = botsRequestOwner(message.request.action);
        if (owner !== "bots" && ports.services && !ports.services[owner])
          return Promise.reject(new Error("SONG_BOTS_UNAVAILABLE"));
        return guarded(
          "bots",
          "SONG_BOTS",
          () => ports.services![owner]!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "song.bots.response",
              payload: {
                requestId: message.requestId,
                result: projectBotsResult(result, {
                  hostBrowser: ports.supports?.("songHostBrowser") === true,
                  petLibrary: ports.supports?.("songPetLibrary") === true,
                }),
                error: error as
                  | "SONG_BOTS_DENIED"
                  | "SONG_BOTS_INVALID"
                  | "SONG_BOTS_LIMIT"
                  | "SONG_BOTS_UNAVAILABLE"
                  | null,
              },
            }),
        );
      }
      if (message.type === "song.pets.request")
        return guarded(
          "pets",
          "SONG_PETS",
          () => ports.services!.pets!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "song.pets.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "SONG_PETS_DENIED"
                  | "SONG_PETS_INVALID"
                  | "SONG_PETS_LIMIT"
                  | "SONG_PETS_NOT_FOUND"
                  | "SONG_PETS_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "song.tracking.request")
        return guarded(
          "tracking",
          "SONG_TRACKING",
          () =>
            ports.services!.tracking!.execute(
              { actor: "owner", current: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.tracking.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "SONG_TRACKING_DENIED"
                  | "SONG_TRACKING_INVALID"
                  | "SONG_TRACKING_LIMIT"
                  | "SONG_TRACKING_NOT_FOUND"
                  | "SONG_TRACKING_BUSY"
                  | "SONG_TRACKING_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "song.owner-approvals.request")
        return guarded(
          "ownerApprovals",
          "SONG_OWNER_APPROVAL",
          () =>
            ports.services!.ownerApprovals!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
              // COMPAT(songApprovalAnswers, ADR-0160): new row fields and `answer` only for a client
              // that advertised the capability; an older client keeps the Approve/Decline card.
              { approvalAnswers: ports.supports?.("songApprovalAnswers") === true },
            ),
          (result, error) =>
            ports.emit({
              type: "song.owner-approvals.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      // COMPAT(songChordsMemory): owner review of Chords bot Memory proposals.
      if (message.type === "song.chords-memory.request")
        return guarded(
          "chordsMemory",
          "SONG_CHORDS_MEMORY",
          () =>
            ports.services!.chordsMemory!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.chords-memory.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.run-reflection.request")
        return guarded(
          "runReflection",
          "SONG_RUN_REFLECTION",
          () =>
            ports.services!.runReflection!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.run-reflection.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.bot-checkpoints.request")
        return guarded(
          "botCheckpoints",
          "SONG_BOT_CHECKPOINTS",
          () =>
            ports.services!.botCheckpoints!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.bot-checkpoints.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | import("@getpaseo/protocol/song-bot-checkpoints").BotCheckpointsError
                  | null,
              },
            }),
        );
      if (message.type === "song.bot-memory-source.request")
        return guarded(
          "memorySource",
          "SONG_MEMORY_SOURCE",
          () =>
            ports.services!.memorySource!.execute(
              { authorize: access().authorize },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.bot-memory-source.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | import("@getpaseo/protocol/song-bot-memory-source").SongBotMemorySourceError
                  | null,
              },
            }),
        );
      if (message.type === "song.bot-curator.request")
        return guarded(
          "botCurator",
          "SONG_BOT_CURATOR",
          () =>
            ports.services!.botCurator!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.bot-curator.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "SONG_BOT_CURATOR_DENIED"
                  | "SONG_BOT_CURATOR_INVALID"
                  | "SONG_BOT_CURATOR_UNAVAILABLE"
                  | "SONG_BOT_CURATOR_NOT_FOUND"
                  | null,
              },
            }),
        );
      if (message.type === "song.bot-import.request")
        return guarded(
          "botImport",
          "SONG_BOT_IMPORT",
          () =>
            ports.services!.botImport!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.bot-import.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "SONG_BOT_IMPORT_DENIED"
                  | "SONG_BOT_IMPORT_INVALID"
                  | "SONG_BOT_IMPORT_LIMIT"
                  | "SONG_BOT_IMPORT_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "song.run-audit.request")
        return guarded(
          "runAudit",
          "SONG_RUN_AUDIT",
          () =>
            ports.services!.runAudit!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.run-audit.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error as
                  | "SONG_RUN_AUDIT_DENIED"
                  | "SONG_RUN_AUDIT_INVALID"
                  | "SONG_RUN_AUDIT_UNAVAILABLE"
                  | null,
              },
            }),
        );
      if (message.type === "song.account-specialists.request") {
        return guarded(
          "accountSpecialists",
          "SONG_SPECIALISTS",
          () =>
            ports.services!.accountSpecialists!.execute(access(), message.userId, message.request),
          (result, error) =>
            ports.emit({
              type: "song.account-specialists.response",
              payload: {
                requestId: message.requestId,
                result,
                error: error ? SongSpecialistsErrorSchema.parse(error) : null,
              },
            }),
        );
      }
      if (message.type === "song.specialists.request") {
        const caller = ports.specialistAccess?.();
        if (!caller?.current() || !ports.services?.specialists)
          return Promise.reject(new Error("SONG_SPECIALISTS_DENIED"));
        return ports.services.specialists.execute(caller, message.request).then(
          (result) => {
            if (!signal.aborted && caller.current())
              ports.emit({
                type: "song.specialists.response",
                payload: { requestId: message.requestId, result, error: null },
              });
          },
          (error: unknown) => {
            const code = SongSpecialistsErrorSchema.safeParse(
              error instanceof Error ? error.message : null,
            );
            if (!signal.aborted && caller.current())
              ports.emit({
                type: "song.specialists.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: code.success ? code.data : "SONG_SPECIALISTS_UNAVAILABLE",
                },
              });
          },
        );
      }
      if (message.type === "song.responsibilities.request") {
        if (!ports.supports?.("songResponsibilities"))
          return Promise.reject(new Error("SONG_RESPONSIBILITY_UNSUPPORTED"));
        if (
          (message.request.action === "create" || message.request.action === "edit") &&
          message.request.sourceRule &&
          !ports.supports?.("songSourceRules")
        )
          return Promise.reject(new Error("SONG_RESPONSIBILITY_UNSUPPORTED"));
        return guarded(
          "responsibilities",
          "SONG_RESPONSIBILITY",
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
              type: "song.responsibilities.response",
              payload: {
                requestId: message.requestId,
                result: projectResponsibilityResult(ready),
                error,
              },
            }),
          (ready) => ready.assertCurrent(),
        );
      }
      if (message.type === "song.slack-tools.request")
        return guarded(
          "slackTools",
          "SONG_SLACK_TOOLS",
          () => ports.services!.slackTools!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "song.slack-tools.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.research.request")
        return guarded(
          "research",
          "SONG_RESEARCH",
          () => ports.services!.research!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "song.research.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.runtime.request")
        return guarded(
          "runtime",
          "SONG_RUNTIME",
          () => ports.services!.runtime!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "song.runtime.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.learning.request")
        return guarded(
          "learning",
          "SONG_LEARNING",
          () => ports.services!.learning!.execute(access(), message.request, signal),
          (result, error) =>
            ports.emit({
              type: "song.learning.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (
        message.type === "song.computer.request" &&
        isSongComputerPolicyRequest(message.request)
      ) {
        const request = message.request;
        return guarded(
          "computerPolicy",
          "SONG_COMPUTER",
          () => ports.services!.computerPolicy!.execute(access(), request, signal),
          (result, error) =>
            ports.emit({
              type: "song.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (
        message.type === "song.computer.request" &&
        isSongComputerAutoReviewRequest(message.request)
      ) {
        const request = message.request;
        return guarded(
          "autoReview",
          "SONG_COMPUTER",
          () => ports.services!.autoReview!.execute(access(), request, signal),
          (result, error) =>
            ports.emit({
              type: "song.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      }
      if (message.type === "song.computer.request")
        return guarded(
          "computer",
          "SONG_COMPUTER",
          () =>
            ports.services!.computer!.request(
              access(),
              message.request as Parameters<BotsComputerService["request"]>[1],
              signal,
            ),
          (result, error) =>
            ports.emit({
              type: "song.computer.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.live-browser.request") return dispatchLiveBrowser(message);
      if (message.type === "song.bot-desktop.request")
        return guarded(
          "botDesktop",
          "SONG_BOT_DESKTOP",
          () =>
            ports.services!.botDesktop!.execute(
              { ownerAllowed: () => access().current() },
              message.request,
            ),
          (result, error) =>
            ports.emit({
              type: "song.bot-desktop.response",
              payload: { requestId: message.requestId, result, error },
            }),
        );
      if (message.type === "song.knowledge.request" && isPersonMemoryRequest(message.request)) {
        // Owner session only (Viewers fail `allows`); never reachable from an agent.
        const request = message.request;
        const deny = (error: unknown) => {
          if (!signal.aborted)
            ports.emit({
              type: "song.knowledge.response",
              payload: {
                requestId: message.requestId,
                result: null,
                error: failure(error, "SONG_KNOWLEDGE"),
              },
            });
          return undefined;
        };
        if (!allows("personMemory")) return Promise.reject(new Error("SONG_KNOWLEDGE_DENIED"));
        return ports.services!.personMemory!.execute(access(), request).then((result) => {
          if (!signal.aborted && allows("personMemory"))
            ports.emit({
              type: "song.knowledge.response",
              payload: { requestId: message.requestId, result, error: null },
            });
          return undefined;
        }, deny);
      }
      if (message.type === "song.knowledge.request") {
        if (!allows("knowledge")) return Promise.reject(new Error("SONG_KNOWLEDGE_DENIED"));
        const knowledgeRequest = message.request as SongKnowledgeRequest;
        return ports.services!.knowledge!.execute(access(), knowledgeRequest, signal).then(
          (result) => {
            if (!signal.aborted && allows("knowledge"))
              ports.emit({
                type: "song.knowledge.response",
                payload: { requestId: message.requestId, result, error: null },
              });
            return undefined;
          },
          (error) => {
            if (!signal.aborted && allows("knowledge"))
              ports.emit({
                type: "song.knowledge.response",
                payload: {
                  requestId: message.requestId,
                  result: null,
                  error: failure(error, "SONG_KNOWLEDGE"),
                },
              });
            return undefined;
          },
        );
      }
      if (message.type === "song.connections.request") return dispatchConnections(message, signal);
      if (message.type === "song.workflows.request") {
        if (!allows("workflows")) return Promise.reject(new Error("SONG_WORKFLOW_DENIED"));
        return ports.services!.workflows!.execute(access(), message.request).then((result) => {
          if (!signal.aborted && allows("workflows"))
            ports.emit({
              type: "song.workflows.response",
              payload: { requestId: message.requestId, result },
            });
          return undefined;
        });
      }
      return undefined;
    },
  };
  return {
    ...songHandler,
    /** Stops forwarding host events when the session ends. */
    dispose: () => stopPetsChanged?.(),
    dispatch: (message: SessionInboundMessage) =>
      dispatchAgUi(message) ??
      dispatchRoomTranscript(message) ??
      dispatchEventTriggers(message) ??
      songHandler.dispatch(message),
  };
}
