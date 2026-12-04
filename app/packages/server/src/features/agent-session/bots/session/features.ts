import type { BotsSessionFeature } from "./index.js";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";

/** Preserve explicit false values for absent services and sessions without owner authority. */
export function botsSessionFeatureFlags(session: {
  allowsSongPages(): boolean;
  allowsSongCapability(feature: BotsSessionFeature): boolean;
  supports?(capability: ClientCapability): boolean;
}) {
  return {
    songPages: session.allowsSongPages(),
    songBotSync: session.allowsSongCapability("bots"),
    // COMPAT(songBotLook): the host stores the global Bot look in the Bots feature directory.
    // Viewer and agent sessions never see it; absent hosts keep the device cache.
    songBotLook: session.allowsSongCapability("bots"),
    // COMPAT(songPetLibrary): the host stores imported Bot sprite sheets and syncs the Bot icon.
    songPetLibrary: session.allowsSongCapability("pets"),
    // COMPAT(songTracking, ADR-0179): the host keeps the Owner's page Trackings.
    songTracking: session.allowsSongCapability("tracking"),
    // COMPAT(agUiProviders, ADR-0183): the host manages the Owner's AG-UI agent endpoints.
    agUiProviders: session.allowsSongCapability("agUi"),
    // COMPAT(songRoomTranscript, ADR-0186): the host reads one attributed transcript for a Project room.
    songRoomTranscript: session.allowsSongCapability("roomTranscript"),
    // COMPAT(eventTriggers, ADR-0184): the host manages the Owner's event triggers.
    eventTriggers: session.allowsSongCapability("eventTriggers"),
    songSpecialists: session.allowsSongCapability("specialists"),
    songAccountSpecialists: session.allowsSongCapability("accountSpecialists"),
    songKnowledge: session.allowsSongCapability("knowledge"),
    songRuntime: session.allowsSongCapability("runtime"),
    songLearning: session.allowsSongCapability("learning"),
    songComputerActions: session.allowsSongCapability("computer"),
    // COMPAT(songLiveBrowser): true only when the host built a live view service (a real channel).
    songLiveBrowser: session.allowsSongCapability("liveBrowserChannel"),
    // COMPAT(songLiveBrowserHelpCancel): the host can end a waiting help request without take-over.
    songLiveBrowserHelpCancel: session.allowsSongCapability("liveBrowserChannel"),
    // COMPAT(agentBrowserPreview): owner sessions only. Stated whether or not a desktop browser is
    // connected yet; without one the preview is simply empty (ADR-0362).
    agentBrowserPreview: session.allowsSongCapability("liveBrowser"),
    // COMPAT(botLiveBrowserGeneration): host built the live view and this client understands the generation.
    botLiveBrowserGeneration:
      session.allowsSongCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.botLiveBrowserGeneration) === true,
    // COMPAT(songTeachRecorder, ADR-0182): the host built the live view and this client understands the recording result.
    songTeachRecorder:
      session.allowsSongCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.songTeachRecorder) === true,
    // COMPAT(songTeachDrafts, ADR-0162): the host keeps Owner-only recorded lessons and this client
    // understands the draft list/get/delete results.
    songTeachDrafts:
      session.allowsSongCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.songTeachDrafts) === true,
    // COMPAT(songOwnerApprovals): true only when the host built the approval service (ADR-0108).
    songOwnerApprovals: session.allowsSongCapability("ownerApprovals"),
    // COMPAT(songChordsMemory): Chords bot Memory proposals/snapshots are mounted on this host.
    songChordsMemory: session.allowsSongCapability("chordsMemory"),
    // COMPAT(songHostBrowser): the host can open a daemon-owned headless browser for a bot.
    // Capability only; the launch probe (host_browser_status) decides whether it works now.
    songHostBrowser:
      session.allowsSongCapability("computer") && session.allowsSongCapability("hostBrowser"),
    songResearch: session.allowsSongCapability("research"),
    songSlackTools: session.allowsSongCapability("slackTools"),
    songWorkflows: session.allowsSongCapability("workflows"),
    songConnections: session.allowsSongCapability("connections"),
    songConnectionsV2:
      session.allowsSongCapability("connections") &&
      session.supports?.(CLIENT_CAPS.songConnectionsV2) === true,
    // COMPAT(songBotAccess, ADR-0360): computer-wide Bot connection settings on the same request.
    songBotAccess: session.allowsSongCapability("connections"),
    songResponsibilities:
      session.allowsSongCapability("responsibilities") &&
      session.supports?.(CLIENT_CAPS.songResponsibilities) === true,
    songSourceRules:
      session.allowsSongCapability("responsibilities") &&
      session.allowsSongCapability("connections") &&
      session.supports?.(CLIENT_CAPS.songResponsibilities) === true &&
      session.supports?.(CLIENT_CAPS.songConnectionsV2) === true &&
      session.supports?.(CLIENT_CAPS.songSourceRules) === true,
    scheduleAt: session.supports?.(CLIENT_CAPS.scheduleAt) === true,
    // COMPAT(botRunTarget): a scheduled Bot run may name this computer or Amble Cloud. A host
    // with no waker and no Cloud identity never offers the choice, so no run can be skipped by it.
    botRunTarget:
      session.allowsSongCapability("botCloudRun") &&
      session.allowsSongCapability("runtime") &&
      session.supports?.(CLIENT_CAPS.botRunTarget) === true,
    songCreation: session.allowsSongCapability("creation"),
    // COMPAT(songChatCreation, ADR-0360): this host connects a new Bot chat before its first prompt
    // and creates its chosen run schedule. The same condition the creation step requires.
    songChatCreation: createsBotChats(session),
    // COMPAT(songBotIsolation): the host honors the chordsBotsOnOwnComputer placement setting.
    // Describes this host build, not the caller, so restricted sessions are not told to update.
    songBotIsolation: true,
    // COMPAT(botCloudDesktop): true only while a configured desktop runtime is mounted.
    botCloudDesktop: session.allowsSongCapability("botDesktop"),
    // COMPAT(songRunAudit): this host keeps the Chords run audit and serves the Owner read RPC.
    songRunAudit: true,
    // COMPAT(botRunAuditAsk, ADR-0348): the host turns an Owner's question into log filters.
    botRunAuditAsk: true,
    // COMPAT(songRunRecall): this host registers search_bot_history for Chords bots.
    songRunRecall: true,
    // COMPAT(songRunReflection): true only while the reflection service is mounted on this host.
    songRunReflection: session.allowsSongCapability("runReflection"),
    // COMPAT(botCheckpoints, ADR-0319): the host mounts Bot checkpoints; the setting starts off.
    songBotCheckpoints: session.allowsSongCapability("botCheckpoints"),
    botDailyCopies: session.allowsSongCapability("botCheckpoints"),
    // COMPAT(botMemorySource, ADR-0349): the host keeps one app source per Bot, off until chosen.
    botMemorySource: session.allowsSongCapability("memorySource"),
    // COMPAT(chatBotTarget, ADR-0350): chat connections may name an existing Bot conversation.
    chatBotTarget: session.allowsSongCapability("bots"),
    // COMPAT(botCurator, ADR-0319): the host mounts the deterministic curator; the setting starts off.
    songBotCurator: session.allowsSongCapability("botCurator"),
    // COMPAT(songBotImport, ADR-0319): the host previews Bot packages without creating anything.
    songBotImport: session.allowsSongCapability("botImport"),
  };
}

function createsBotChats(session: Parameters<typeof botsSessionFeatureFlags>[0]): boolean {
  return session.allowsSongCapability("creation") && session.allowsSongPages();
}
