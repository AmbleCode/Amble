// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export { OwnedSubscriptions, type OwnedSubscription, type SubscriptionObserver } from "./owned.js";
import {
  OwnedSubscriptions,
  type OwnedSubscription,
  type OwnedSubscriptionsHost,
  type SubscriptionObserver,
  type SubscriptionSnapshot,
} from "./owned.js";
import { LegacySubscriptions, type ObservationRequest } from "./legacy.js";
import {
  type SessionInboundMessage,
  type SessionOutboundMessage,
  type ServerInfoStatusPayload,
} from "@getpaseo/protocol/messages";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";
import type { DaemonProtocolCodec } from "../daemon-protocol-codec.js";

export class ConnectionSubscriptions extends OwnedSubscriptions {
  private legacy: LegacySubscriptions | null = null;

  constructor(
    private readonly connection: OwnedSubscriptionsHost & {
      send(message: ObservationRequest): Promise<void>;
      codec: Pick<
        DaemonProtocolCodec,
        "parseInbound" | "parseAgentSnapshot" | "matchesBrowserRegistration"
      >;
    },
  ) {
    super({
      ...connection,
      release: async (id) => {
        if (!this.legacy) return connection.release(id);
        const message = this.legacy.release(id);
        if (message) await connection.send(message);
      },
    });
  }

  override restore(
    info?: ServerInfoStatusPayload,
    capabilities?: Partial<Record<ClientCapability, unknown>>,
  ): void {
    if (info) {
      const clientCapabilities = capabilities ?? DEFAULT_CLIENT_CAPABILITIES;
      const owned =
        info.features?.ownedSubscriptions === true &&
        clientCapabilities[CLIENT_CAPS.ownedSubscriptions] === true;
      this.legacy = null;
      if (!owned) {
        this.legacy = new LegacySubscriptions(
          info,
          this.connection.send,
          capabilities?.[CLIENT_CAPS.browserHost],
          this.connection.codec,
        );
      }
    }
    super.restore();
  }

  override disconnected(): void {
    super.disconnected();
    this.legacy = null;
  }

  observeRequest<T>(
    query: ObservationRequest,
    request: (query: ObservationRequest, accept: (snapshot: T) => void) => Promise<T>,
    signal?: AbortSignal,
    failed?: () => void,
    initialObserver?: SubscriptionObserver<SubscriptionSnapshot<T>>,
    admit?: () => void,
  ): OwnedSubscription<T> {
    return super.observe(
      async (accept) => {
        admit?.();
        const legacy = this.legacy;
        if (!legacy) return request(query, accept);
        const interest = legacy.start(query);
        const snapshot = (payload: T): T & { subscriptionId: string } => ({
          ...payload,
          subscriptionId: interest.id,
        });
        try {
          const message = legacy.request(interest);
          if (!message) {
            // Broadcast-era hosts have no acknowledgement. Readiness means the
            // local listener is attached; no server membership is being claimed.
            const value = snapshot({
              requestId: interest.id,
              ...(query.type === "agent.timeline.set_subscription.request"
                ? { agentIds: query.agentIds }
                : {}),
            } as T);
            accept(value);
            return value;
          }
          return snapshot(await request(message, (payload) => accept(snapshot(payload))));
        } catch (error) {
          const release = legacy.release(interest.id);
          if (release && this.legacy === legacy)
            await this.connection.send(release).catch(this.connection.failed);
          throw error;
        }
      },
      signal,
      failed,
      initialObserver,
    );
  }

  override owns(message: SessionOutboundMessage): boolean {
    return this.legacy ? this.legacy.owns(message) : super.owns(message);
  }

  override receive(message: SessionOutboundMessage): void {
    if (this.legacy) this.legacy.receive(message, (update) => super.receive(update));
    else super.receive(message);
  }

  normalize(message: SessionOutboundMessage): SessionOutboundMessage {
    return this.legacy?.normalize(message) ?? message;
  }

  prepareRequest(message: SessionInboundMessage) {
    return (
      this.legacy?.prepareRequest(message) ?? {
        message,
        receive: (value: SessionOutboundMessage) => value,
        finish: async () => {},
      }
    );
  }
}

// Protocol support belongs to the installed client. Browser hosting and optional
// UI bridges require resources supplied by the caller. Keep this exhaustive.
export const DEFAULT_CLIENT_CAPABILITIES = {
  [CLIENT_CAPS.botsWireNames]: true,
  [CLIENT_CAPS.botSourceRules]: true,
  [CLIENT_CAPS.botResponsibilities]: true,
  [CLIENT_CAPS.botConnectionsV2]: true,
  [CLIENT_CAPS.botApprovalAnswers]: true,
  [CLIENT_CAPS.botSpaceGrantHold]: true,
  [CLIENT_CAPS.botHostBrowser]: true,
  [CLIENT_CAPS.botPetLibrary]: true,
  [CLIENT_CAPS.botHandoffNote]: true,
  [CLIENT_CAPS.botCallRules]: true,
  [CLIENT_CAPS.botReset]: true,
  [CLIENT_CAPS.botExtrasSync]: true,
  [CLIENT_CAPS.permissionsManage]: true,
  [CLIENT_CAPS.desktopControl]: true,
  [CLIENT_CAPS.agentReplyAlwaysSteer]: true,
  [CLIENT_CAPS.botPetsChanged]: true,
  [CLIENT_CAPS.botLiveBrowserGeneration]: true,
  [CLIENT_CAPS.botRemoteTakeover]: true,
  [CLIENT_CAPS.botTeachRecorder]: true,
  [CLIENT_CAPS.botTeachDrafts]: true,
  [CLIENT_CAPS.scheduleAt]: true,
  [CLIENT_CAPS.scheduleAtReset]: true,
  [CLIENT_CAPS.botRunTarget]: true,
  [CLIENT_CAPS.botRuntimeCallEnded]: true,
  [CLIENT_CAPS.agentActiveTurnBehaviors]: true,
  [CLIENT_CAPS.channelAgentWebhookChannels]: true,
  [CLIENT_CAPS.channelAgentImessage]: true,
  [CLIENT_CAPS.chatBotTarget]: true,
  [CLIENT_CAPS.terminalChunkedReplay]: true,
  [CLIENT_CAPS.binaryChunkingV1]: true,
  [CLIENT_CAPS.helloRejection]: true,
  [CLIENT_CAPS.evolvableHelloRejection]: true,
  [CLIENT_CAPS.ownedSubscriptions]: true,
  [CLIENT_CAPS.allProviders]: true,
  [CLIENT_CAPS.nativeAccountProviders]: true,
  [CLIENT_CAPS.hostWakePolicy]: true,
  [CLIENT_CAPS.appActionPolicy]: true,
  [CLIENT_CAPS.desktopControlPolicy]: true,
  [CLIENT_CAPS.fileTransfer]: true,
  [CLIENT_CAPS.speechSettingsConfig]: true,
  [CLIENT_CAPS.geminiNativeAccounts]: true,
  [CLIENT_CAPS.selectiveAgentTimeline]: true,
  [CLIENT_CAPS.reasoningMergeEnum]: true,
  [CLIENT_CAPS.customModeIcons]: true,
  [CLIENT_CAPS.terminalReflowableSnapshot]: true,
  [CLIENT_CAPS.providerSubagents]: true,
  [CLIENT_CAPS.projectedSubagentTimeline]: true,
  [CLIENT_CAPS.projectUpdates]: true,
  [CLIENT_CAPS.compactProviderSnapshots]: true,
  [CLIENT_CAPS.providerSnapshotReferences]: true,
  [CLIENT_CAPS.timelineReplacementInvalidation]: true,
  [CLIENT_CAPS.timelineRewindOperations]: true,
  [CLIENT_CAPS.timelineNotifications]: true,
  [CLIENT_CAPS.pluginTimelineItems]: true,
  [CLIENT_CAPS.pluginRequirementCapabilities]: true,
  [CLIENT_CAPS.timelineProviderSwitches]: true,
  [CLIENT_CAPS.usageNotFetched]: true,
  [CLIENT_CAPS.workspaceSetupBlocked]: true,
  [CLIENT_CAPS.workspaceSetupObservation]: true,
  [CLIENT_CAPS.workspaceCleanupOriginReasons]: true,
  [CLIENT_CAPS.pluginBinaryPayloads]: true,
  [CLIENT_CAPS.backgroundAgents]: true,
  [CLIENT_CAPS.explicitEventSubscriptions]: true,
  [CLIENT_CAPS.remoteModelLimitReached]: true,
  [CLIENT_CAPS.ambleProviderIds]: true,
  [CLIENT_CAPS.ambleWireNames]: true,
  [CLIENT_CAPS.workspaceWaitingStatus]: true,
  // COMPAT(projectlessWorkspaces): opt-in per consumer, since a workspace may then have no project.
  // The app and CLI opt in; other SDK consumers keep receiving project-owned workspaces only.
  // COMPAT(workspaceArchiveWarnings): opt-in per consumer, since warned archives block with warnings.
  // The app, the CLI and the SDK (`createPaseoClient`, routed hosts, plugins) opt in; a bare
  // DaemonClient keeps legacy non-blocking behavior until it opts in.
  // COMPAT(providerSubagentArchive): opt-in per consumer until packages/app reconciler and
  // selectors filter archivedAt; un-opted clients keep receiving remove broadcasts.
  [CLIENT_CAPS.artifactDashboards]: true,
} satisfies Record<
  Exclude<
    ClientCapability,
    | typeof CLIENT_CAPS.browserHost
    | typeof CLIENT_CAPS.teamsPeople
    | typeof CLIENT_CAPS.pluginDictationAudio
    | typeof CLIENT_CAPS.pluginTerminalAppearance
    | typeof CLIENT_CAPS.pluginChords
    | typeof CLIENT_CAPS.pluginHostSidebar
    | typeof CLIENT_CAPS.frameCodecs
    | typeof CLIENT_CAPS.projectlessWorkspaces
    | typeof CLIENT_CAPS.workspaceArchiveWarnings
    | typeof CLIENT_CAPS.providerSubagentArchive
    | typeof CLIENT_CAPS.providerCopyRemoval
  >,
  true
>;

/** Calling releases demand; ready waits for membership, or local attachment on broadcast hosts. */
export type TimelineSubscription = (() => void) & {
  readonly ready: Promise<void>;
  readonly subscriptionId: string | null;
  release(): Promise<void>;
};
