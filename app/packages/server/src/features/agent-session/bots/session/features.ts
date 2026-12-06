import type { BotsSessionFeature } from "./index.js";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";

/** Preserve explicit false values for absent services and sessions without owner authority. */
export function botsSessionFeatureFlags(session: {
  allowsBotPages(): boolean;
  allowsBotCapability(feature: BotsSessionFeature): boolean;
  supports?(capability: ClientCapability): boolean;
}) {
  return {
    songPages: session.allowsBotPages(),
    songBotSync: session.allowsBotCapability("bots"),
    // COMPAT(songBotLook): the host stores the global Bot look in the Bots feature directory.
    // Viewer and agent sessions never see it; absent hosts keep the device cache.
    songBotLook: session.allowsBotCapability("bots"),
    // COMPAT(songPetLibrary): the host stores imported Bot sprite sheets and syncs the Bot icon.
    songPetLibrary: session.allowsBotCapability("pets"),
    // COMPAT(songTracking, ADR-0179): the host keeps the Owner's page Trackings.
    songTracking: session.allowsBotCapability("tracking"),
    // COMPAT(agUiProviders, ADR-0183): the host manages the Owner's AG-UI agent endpoints.
    agUiProviders: session.allowsBotCapability("agUi"),
    // COMPAT(songRoomTranscript, ADR-0186): the host reads one attributed transcript for a Project room.
    songRoomTranscript: session.allowsBotCapability("roomTranscript"),
    // COMPAT(eventTriggers, ADR-0184): the host manages the Owner's event triggers.
    eventTriggers: session.allowsBotCapability("eventTriggers"),
    songSpecialists: session.allowsBotCapability("specialists"),
    songAccountSpecialists: session.allowsBotCapability("accountSpecialists"),
    songKnowledge: session.allowsBotCapability("knowledge"),
    songRuntime: session.allowsBotCapability("runtime"),
    songLearning: session.allowsBotCapability("learning"),
    songComputerActions: session.allowsBotCapability("computer"),
    // COMPAT(songLiveBrowser): true only when the host built a live view service (a real channel).
    songLiveBrowser: session.allowsBotCapability("liveBrowserChannel"),
    // COMPAT(songLiveBrowserHelpCancel): the host can end a waiting help request without take-over.
    songLiveBrowserHelpCancel: session.allowsBotCapability("liveBrowserChannel"),
    // COMPAT(agentBrowserPreview): owner sessions only. Stated whether or not a desktop browser is
    // connected yet; without one the preview is simply empty (ADR-0362).
    agentBrowserPreview: session.allowsBotCapability("liveBrowser"),
    // COMPAT(botLiveBrowserGeneration): host built the live view and this client understands the generation.
    botLiveBrowserGeneration:
      session.allowsBotCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.botLiveBrowserGeneration) === true,
    // COMPAT(songTeachRecorder, ADR-0182): the host built the live view and this client understands the recording result.
    songTeachRecorder:
      session.allowsBotCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.songTeachRecorder) === true,
    // COMPAT(songTeachDrafts, ADR-0162): the host keeps Owner-only recorded lessons and this client
    // understands the draft list/get/delete results.
    songTeachDrafts:
      session.allowsBotCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.songTeachDrafts) === true,
    // COMPAT(songOwnerApprovals): true only when the host built the approval service (ADR-0108).
    songOwnerApprovals: session.allowsBotCapability("ownerApprovals"),
    // COMPAT(songChordsMemory): Chords bot Memory proposals/snapshots are mounted on this host.
    songChordsMemory: session.allowsBotCapability("chordsMemory"),
    // COMPAT(songHostBrowser): the host can open a daemon-owned headless browser for a bot.
    // Capability only; the launch probe (host_browser_status) decides whether it works now.
    songHostBrowser:
      session.allowsBotCapability("computer") && session.allowsBotCapability("hostBrowser"),
    songResearch: session.allowsBotCapability("research"),
    songSlackTools: session.allowsBotCapability("slackTools"),
    songWorkflows: session.allowsBotCapability("workflows"),
    songConnections: session.allowsBotCapability("connections"),
    songConnectionsV2:
      session.allowsBotCapability("connections") &&
      session.supports?.(CLIENT_CAPS.songConnectionsV2) === true,
    // COMPAT(songBotAccess, ADR-0360): computer-wide Bot connection settings on the same request.
    songBotAccess: session.allowsBotCapability("connections"),
    songResponsibilities:
      session.allowsBotCapability("responsibilities") &&
      session.supports?.(CLIENT_CAPS.songResponsibilities) === true,
    songSourceRules:
      session.allowsBotCapability("responsibilities") &&
      session.allowsBotCapability("connections") &&
      session.supports?.(CLIENT_CAPS.songResponsibilities) === true &&
      session.supports?.(CLIENT_CAPS.songConnectionsV2) === true &&
      session.supports?.(CLIENT_CAPS.songSourceRules) === true,
    scheduleAt: session.supports?.(CLIENT_CAPS.scheduleAt) === true,
    // COMPAT(botRunTarget): a scheduled Bot run may name this computer or Amble Cloud. A host
    // with no waker and no Cloud identity never offers the choice, so no run can be skipped by it.
    botRunTarget:
      session.allowsBotCapability("botCloudRun") &&
      session.allowsBotCapability("runtime") &&
      session.supports?.(CLIENT_CAPS.botRunTarget) === true,
    songCreation: session.allowsBotCapability("creation"),
    // COMPAT(songChatCreation, ADR-0360): this host connects a new Bot chat before its first prompt
    // and creates its chosen run schedule. The same condition the creation step requires.
    songChatCreation: createsBotChats(session),
    // COMPAT(songBotIsolation): the host honors the chordsBotsOnOwnComputer placement setting.
    // Describes this host build, not the caller, so restricted sessions are not told to update.
    songBotIsolation: true,
    // COMPAT(botCloudDesktop): true only while a configured desktop runtime is mounted.
    botCloudDesktop: session.allowsBotCapability("botDesktop"),
    // COMPAT(songRunAudit): this host keeps the Chords run audit and serves the Owner read RPC.
    songRunAudit: true,
    // COMPAT(botRunAuditAsk, ADR-0348): the host turns an Owner's question into log filters.
    botRunAuditAsk: true,
    // COMPAT(songRunRecall): this host registers search_bot_history for Chords bots.
    songRunRecall: true,
    // COMPAT(songRunReflection): true only while the reflection service is mounted on this host.
    songRunReflection: session.allowsBotCapability("runReflection"),
    // COMPAT(botCheckpoints, ADR-0319): the host mounts Bot checkpoints; the setting starts off.
    songBotCheckpoints: session.allowsBotCapability("botCheckpoints"),
    botDailyCopies: session.allowsBotCapability("botCheckpoints"),
    // COMPAT(botMemorySource, ADR-0349): the host keeps one app source per Bot, off until chosen.
    botMemorySource: session.allowsBotCapability("memorySource"),
    // COMPAT(chatBotTarget, ADR-0350): chat connections may name an existing Bot conversation.
    chatBotTarget: session.allowsBotCapability("bots"),
    // COMPAT(botCurator, ADR-0319): the host mounts the deterministic curator; the setting starts off.
    songBotCurator: session.allowsBotCapability("botCurator"),
    // COMPAT(songBotImport, ADR-0319): the host previews Bot packages without creating anything.
    songBotImport: session.allowsBotCapability("botImport"),
  };
}

function createsBotChats(session: Parameters<typeof botsSessionFeatureFlags>[0]): boolean {
  return session.allowsBotCapability("creation") && session.allowsBotPages();
}
