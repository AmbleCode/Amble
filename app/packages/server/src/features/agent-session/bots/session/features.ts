import type { BotsSessionFeature } from "./index.js";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";

/** Preserve explicit false values for absent services and sessions without owner authority. */
export function botsSessionFeatureFlags(session: {
  allowsBotPages(): boolean;
  allowsBotCapability(feature: BotsSessionFeature): boolean;
  supports?(capability: ClientCapability): boolean;
}) {
  return {
    botPages: session.allowsBotPages(),
    botSync: session.allowsBotCapability("bots"),
    // COMPAT(botLook): the host stores the global Bot look in the Bots feature directory.
    // Viewer and agent sessions never see it; absent hosts keep the device cache.
    botLook: session.allowsBotCapability("bots"),
    // COMPAT(botCapabilityDefaults): the host applies a Bot's switches to its existing chats.
    botCapabilityDefaults: session.allowsBotCapability("botCapabilityDefaults"),
    // COMPAT(botPetLibrary): the host stores imported Bot sprite sheets and syncs the Bot icon.
    botPetLibrary: session.allowsBotCapability("pets"),
    // COMPAT(botHandoffNote): the host stores the Bot's one-line hand-off note with its document.
    // Older clients strict-parse `features`, so the flag is advertised only to a client that
    // understands the note; everyone else gets a document without it.
    botHandoffNote:
      session.allowsBotCapability("bots") &&
      session.supports?.(CLIENT_CAPS.botHandoffNote) === true,
    // COMPAT(botExtrasSync): the host keeps playbooks and the other Bot extras for the Owner.
    ...(session.supports?.(CLIENT_CAPS.botExtrasSync) === true
      ? { botExtrasSync: session.allowsBotCapability("botExtras") }
      : {}),
    // COMPAT(botReset): added in 0.2.10; Owner only, like the document it changes.
    ...(session.supports?.(CLIENT_CAPS.botReset) === true
      ? { botReset: session.allowsBotCapability("bots") }
      : {}),
    // COMPAT(botCallRules): the host stores "call me when" rules and reminds the Bot of them.
    botCallRules:
      session.allowsBotCapability("bots") && session.supports?.(CLIENT_CAPS.botCallRules) === true,
    // COMPAT(botTracking, ADR-0179): the host keeps the Owner's page Trackings.
    botTracking: session.allowsBotCapability("tracking"),
    // COMPAT(botMorningBrief): the host adds what is waiting across Bots to a morning brief.
    botMorningBrief: session.allowsBotCapability("bots"),
    // COMPAT(botChiefOfStaff): the host limits a morning brief to the Bots it covers.
    botChiefOfStaff: session.allowsBotCapability("bots"),
    // COMPAT(botChiefOfStaffLooks): the host gives a Chief of Staff look what is waiting too.
    botChiefOfStaffLooks: session.allowsBotCapability("bots"),
    // COMPAT(agUiProviders, ADR-0183): the host manages the Owner's AG-UI agent endpoints.
    agUiProviders: session.allowsBotCapability("agUi"),
    // COMPAT(botRoomTranscript, ADR-0186): the host reads one attributed transcript for a Project room.
    botRoomTranscript: session.allowsBotCapability("roomTranscript"),
    // COMPAT(botRoom): the host runs the shared Project room with per-Bot delivery and status.
    botRoom: session.allowsBotCapability("room"),
    // COMPAT(botHandoffRecovery): the host keeps the handoff ledger and Owner recovery actions.
    botHandoffRecovery: session.allowsBotCapability("handoffRecovery"),
    // COMPAT(eventTriggers, ADR-0184): the host manages the Owner's event triggers.
    eventTriggers: session.allowsBotCapability("eventTriggers"),
    // COMPAT(eventTriggerSenders): added in 0.2.6. The same service holds and enforces the list.
    eventTriggerSenders: session.allowsBotCapability("eventTriggers"),
    botSpecialists: session.allowsBotCapability("specialists"),
    botAccountSpecialists: session.allowsBotCapability("accountSpecialists"),
    botKnowledge: session.allowsBotCapability("knowledge"),
    // COMPAT(botEventConditions): added in 0.2.8; "Only if" and Test on connector event rules.
    botEventConditions: session.allowsBotCapability("knowledge"),
    // COMPAT(botReportDelete): the Reports inbox can remove one report.
    botReportDelete: session.allowsBotCapability("reports"),
    // COMPAT(botMemoryCuration): the host keeps which memories are pinned and archived.
    botMemoryCuration: session.allowsBotCapability("knowledge"),
    botRuntime: session.allowsBotCapability("runtime"),
    // COMPAT(botPause): added in 0.2.10.
    botPause: session.allowsBotCapability("runtime"),
    // COMPAT(botNotifications): added in 0.2.10.
    botNotifications: session.allowsBotCapability("runtime"),
    botLearning: session.allowsBotCapability("learning"),
    botComputerActions: session.allowsBotCapability("computer"),
    // COMPAT(botComputerErase): added in 0.2.9.
    botComputerErase: session.allowsBotCapability("computerErase"),
    // COMPAT(botComputerBrowserLog): added in 0.2.10.
    botComputerBrowserLog: session.allowsBotCapability("computer"),
    // COMPAT(botComputerSignIns): added in 0.2.10.
    botComputerSignIns: session.allowsBotCapability("computer"),
    // COMPAT(botLiveBrowser): true only when the host built a live view service (a real channel).
    botLiveBrowser: session.allowsBotCapability("liveBrowserChannel"),
    // COMPAT(botLiveBrowserHelpCancel): the host can end a waiting help request without take-over.
    botLiveBrowserHelpCancel: session.allowsBotCapability("liveBrowserChannel"),
    // COMPAT(agentBrowserPreview): owner sessions only. Stated whether or not a desktop browser is
    // connected yet; without one the preview is simply empty (ADR-0362).
    agentBrowserPreview: session.allowsBotCapability("liveBrowser"),
    // COMPAT(botLiveBrowserGeneration): host built the live view and this client understands the generation.
    botLiveBrowserGeneration:
      session.allowsBotCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.botLiveBrowserGeneration) === true,
    // COMPAT(botRemoteTakeover): the computer's switch for take-over from other devices.
    ...(session.supports?.(CLIENT_CAPS.botRemoteTakeover) === true
      ? { botRemoteTakeover: session.allowsBotCapability("liveBrowser") }
      : {}),
    // COMPAT(botTeachRecorder, ADR-0182): the host built the live view and this client understands the recording result.
    botTeachRecorder:
      session.allowsBotCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.botTeachRecorder) === true,
    // COMPAT(botTeachDrafts, ADR-0162): the host keeps Owner-only recorded lessons and this client
    // understands the draft list/get/delete results.
    botTeachDrafts:
      session.allowsBotCapability("liveBrowserChannel") &&
      session.supports?.(CLIENT_CAPS.botTeachDrafts) === true,
    // COMPAT(botOwnerApprovals): true only when the host built the approval service (ADR-0108).
    botOwnerApprovals: session.allowsBotCapability("ownerApprovals"),
    // COMPAT(botChordsMemory): Chords bot Memory proposals/snapshots are mounted on this host.
    botChordsMemory: session.allowsBotCapability("chordsMemory"),
    // COMPAT(botHostBrowser): the host can open a daemon-owned headless browser for a bot.
    // Capability only; the launch probe (host_browser_status) decides whether it works now.
    botHostBrowser:
      session.allowsBotCapability("computer") && session.allowsBotCapability("hostBrowser"),
    botResearch: session.allowsBotCapability("research"),
    botSlackTools: session.allowsBotCapability("slackTools"),
    botWorkflows: session.allowsBotCapability("workflows"),
    botConnections: session.allowsBotCapability("connections"),
    botConnectionsV2:
      session.allowsBotCapability("connections") &&
      session.supports?.(CLIENT_CAPS.botConnectionsV2) === true,
    // COMPAT(botAccess, ADR-0360): computer-wide Bot connection settings on the same request.
    botAccess: session.allowsBotCapability("connections"),
    // COMPAT(botApprovalDefaults, ADR-0444): per-kind "ask every time" on the same request.
    botApprovalDefaults: session.allowsBotCapability("connections"),
    botResponsibilities:
      session.allowsBotCapability("responsibilities") &&
      session.supports?.(CLIENT_CAPS.botResponsibilities) === true,
    botSourceRules:
      session.allowsBotCapability("responsibilities") &&
      session.allowsBotCapability("connections") &&
      session.supports?.(CLIENT_CAPS.botResponsibilities) === true &&
      session.supports?.(CLIENT_CAPS.botConnectionsV2) === true &&
      session.supports?.(CLIENT_CAPS.botSourceRules) === true,
    // COMPAT(botsWireNames): this host understands the Bots wire names; see bots-compat-aliases.ts.
    botsWireNames: true,
    scheduleAt: session.supports?.(CLIENT_CAPS.scheduleAt) === true,
    scheduleAtReset:
      session.supports?.(CLIENT_CAPS.scheduleAt) === true &&
      session.supports?.(CLIENT_CAPS.scheduleAtReset) === true,
    // COMPAT(botRunTarget): a scheduled Bot run may name this computer or Amble Cloud. A host
    // with no waker and no Cloud identity never offers the choice, so no run can be skipped by it.
    botRunTarget:
      session.allowsBotCapability("botCloudRun") &&
      session.allowsBotCapability("runtime") &&
      session.supports?.(CLIENT_CAPS.botRunTarget) === true,
    botCreation: session.allowsBotCapability("creation"),
    // COMPAT(botChatCreation, ADR-0360): this host connects a new Bot chat before its first prompt
    // and creates its chosen run schedule. The same condition the creation step requires.
    botChatCreation: createsBotChats(session),
    // COMPAT(botHandoffRules): the host keeps and enforces who each Bot may hand work to.
    botHandoffRules: session.allowsBotCapability("botHandoffRules"),
    // COMPAT(botIsolation): the host honors the chordsBotsOnOwnComputer placement setting.
    // Describes this host build, not the caller, so restricted sessions are not told to update.
    botIsolation: true,
    // COMPAT(botCloudDesktop): true only while a configured desktop runtime is mounted.
    botCloudDesktop: session.allowsBotCapability("botDesktop"),
    // COMPAT(botRunAudit): this host keeps the Chords run audit and serves the Owner read RPC.
    botRunAudit: true,
    // COMPAT(botRunAuditAsk, ADR-0348): the host turns an Owner's question into log filters.
    botRunAuditAsk: true,
    // COMPAT(botRunRecall): this host registers search_bot_history for Chords bots.
    botRunRecall: true,
    // COMPAT(botRunReflection): true only while the reflection service is mounted on this host.
    botRunReflection: session.allowsBotCapability("runReflection"),
    botProactivity: session.allowsBotCapability("proactivity"),
    // COMPAT(botRecentLooks): added in 0.2.10.
    botRecentLooks: session.allowsBotCapability("proactivity"),
    // COMPAT(botCorrections): this host can suggest rules from the owner's corrections.
    botCorrections: session.allowsBotCapability("botCorrections"),
    // COMPAT(botSkillCompare): this host can try a skill change before it is approved.
    botSkillCompare: session.allowsBotCapability("skillCompare"),
    // COMPAT(botCheckpoints, ADR-0319): the host mounts Bot checkpoints; the setting starts off.
    botCheckpoints: session.allowsBotCapability("botCheckpoints"),
    botDailyCopies: session.allowsBotCapability("botCheckpoints"),
    // COMPAT(botMemorySource, ADR-0349): the host keeps one app source per Bot, off until chosen.
    botMemorySource: session.allowsBotCapability("memorySource"),
    // COMPAT(chatBotTarget, ADR-0350): chat connections may name an existing Bot conversation.
    chatBotTarget: session.allowsBotCapability("bots"),
    // COMPAT(botCurator, ADR-0319): the host mounts the deterministic curator; the setting starts off.
    botCurator: session.allowsBotCapability("botCurator"),
    // COMPAT(botImport, ADR-0319): the host previews Bot packages without creating anything.
    botImport: session.allowsBotCapability("botImport"),
    // COMPAT(botCostHistory): optional owner-only per-Bot daily cost totals.
    botCostHistory: session.allowsBotCapability("costHistory"),
  };
}

function createsBotChats(session: Parameters<typeof botsSessionFeatureFlags>[0]): boolean {
  return session.allowsBotCapability("creation") && session.allowsBotPages();
}
