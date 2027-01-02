import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  WSInboundMessageSchema,
  WSOutboundMessageSchema,
} from "../messages.js";
import { botsWireNamesDeep, botsWireToCurrent } from "../bots-compat-aliases.js";
import { toInputJsonSchema } from "./sample-generator.js";
import { compareMessageUnions } from "./schema-compat.js";

/**
 * Cross-version replay against the previous Amble release (0.2.3).
 *
 * - previous-release-samples.json.gz: wire messages generated from that release's own schemas, each
 *   validated against them first. Replaying them proves a current peer still parses what the
 *   previous release sends (previous client -> current host, previous host -> current client).
 * - previous-release-schemas.json.gz: that release's session message schemas as JSON Schema. The
 *   structural comparison proves the other direction: what a current peer sends is accepted by
 *   the previous release's validators, or the difference is listed below with the gate that
 *   keeps it off the wire.
 *
 * Regenerate with `COMPAT_OLD_SRC=<extracted 0.2.3 protocol/src parent> vitest run
 * src/compat/snapshot.generate.test.ts`.
 */
const fixtureDir = new URL("../../tests/fixtures/compat/", import.meta.url);
function load<T>(name: string): T {
  return JSON.parse(gunzipSync(readFileSync(new URL(name, fixtureDir))).toString("utf8")) as T;
}

const samples = load<Record<string, unknown[]>>("previous-release-samples.json.gz");
const schemas = load<{ inbound: Record<string, unknown>; outbound: Record<string, unknown> }>(
  "previous-release-schemas.json.gz",
);

// A 0.2.3 peer spells Bots wire names the old way. Every receiving path rewrites them to the current
// names before validation (botsWireToCurrent), so recorded samples and schemas are replayed through
// that same rewrite, and the current schemas are compared in the spelling a 0.2.3 peer sees.
const legacyToCurrent = <T>(value: T): T => botsWireNamesDeep(value, "current");
const currentToLegacy = <T>(value: T): T => botsWireNamesDeep(value, "legacy");

const typeOf = (value: unknown): string | undefined =>
  typeof value === "object" && value !== null && "type" in value
    ? String((value as { type: unknown }).type)
    : undefined;

// Removed with their feature. Every released client sends the request only to a host that
// advertises the capability (client getDependencyAlerts), which no current host does, so neither
// message crosses the wire. A request that arrives anyway is answered with `unknown_schema`
// (server daemon-e2e/retired-requests.e2e.test.ts).
const RETIRED = new Set([
  // Dependency alerts, removed in 0.2.9 (features.dependencyAlerts).
  "workspace.dependency_alerts.request",
  "workspace.dependency_alerts.response",
]);
const isLive = (value: unknown): boolean => !RETIRED.has(typeOf(value) ?? "");

describe("previous release -> current", () => {
  const unions = {
    SessionInboundMessageSchema,
    SessionOutboundMessageSchema,
    WSInboundMessageSchema,
    WSOutboundMessageSchema,
  } as const;

  for (const [name, schema] of Object.entries(unions)) {
    test(`${name}: every message the previous release sends still parses`, () => {
      const recorded = (samples[name] ?? [])
        .filter(isLive)
        .map((value) => botsWireToCurrent(value));
      expect(recorded.length).toBeGreaterThan(name.startsWith("WS") ? 3 : 400);
      const failures = recorded
        .filter((value) => !schema.safeParse(value).success)
        .map((value) => typeOf(value));
      expect(failures).toEqual([]);
    });
  }

  test("the socket envelope still carries every previous session message", () => {
    for (const [session, ws, envelope] of [
      ["SessionInboundMessageSchema", WSInboundMessageSchema, "WSInbound"],
      ["SessionOutboundMessageSchema", WSOutboundMessageSchema, "WSOutbound"],
    ] as const) {
      const failures = (samples[session] ?? [])
        .filter(isLive)
        .filter((message) => !ws.safeParse(botsWireToCurrent({ type: "session", message })).success)
        .map(typeOf);
      expect({ envelope, failures }).toEqual({ envelope, failures: [] });
    }
  });

  test("structural: no request or response became narrower or gained a required field", () => {
    for (const [writer, reader] of [
      [schemas.inbound, SessionInboundMessageSchema],
      [schemas.outbound, SessionOutboundMessageSchema],
    ] as const) {
      const result = compareMessageUnions(legacyToCurrent(writer), reader);
      expect(result.compared).toBeGreaterThan(450);
      expect(result.incompatible).toEqual([]);
      expect(result.missingInReader.filter((type) => !RETIRED.has(type))).toEqual([]);
    }
  });

  test("a previous host's strict config features parse (peer coordination, no speech)", () => {
    const parsed = SessionOutboundMessageSchema.safeParse({
      type: "get_daemon_config_response",
      payload: {
        requestId: "r",
        config: { mcp: { injectIntoAgents: false }, features: { peerCoordination: true } },
      },
    });
    expect(parsed.success).toBe(true);
  });
});

describe("current -> previous release", () => {
  // Differences from 0.2.3 that exist in the schema but are kept off the wire for that peer.
  // Every entry names its gate; adding one without a gate is a compatibility defect.
  const GATED_INBOUND = {
    "bot.runtime.request":
      "COMPAT(botPause): client rpc-settings-bot-tools.ts botPauses checks features.botPause",
    // COMPAT(botComputerErase): the erase action is sent only to a host advertising it.
    "bot.computer.request":
      "COMPAT(botComputerErase): client rpc-settings-bot-tools.ts botComputerErase checks features.botComputerErase",
    // COMPAT(permissionsManage): the client leaves `permissions.manage` out of requests to a host
    // that does not advertise features.permissionsManage.
    "daemon.get_pairing_offer.request":
      "COMPAT(permissionsManage): client daemon-client-core.ts sendSessionPayload",
    "hub.management.daemon.connect.request":
      "COMPAT(permissionsManage): client daemon-client-core.ts sendSessionPayload",
    "hub.management.daemon.permissions.update.request":
      "COMPAT(permissionsManage): client daemon-client-core.ts sendSessionPayload",
    // COMPAT(agentRemoteControl): `agent-input` is sent only by a control tool to a named computer;
    // an older one refuses it and the tool returns that refusal.
    "stream.desktop.agent.request":
      "COMPAT(agentRemoteControl): server agent-remote-desktop/tools.ts control tools",
    // COMPAT(botDesktopAct): no app sends the `act` action. The host forwards a Bot's desktop
    // input to the Amble Cloud desktop broker with it.
    "bot.bot-desktop.request":
      "COMPAT(botDesktopAct): server bot-isolation/desktop-broker-client.ts is the only sender",
    // COMPAT(providerAuthHealth): the app subscribes to `provider.auth.changed` only when the host
    // advertises features.credentialPool (session-context.tsx useProviderAuthHealthToasts).
    "session.events.set_subscription.request":
      "COMPAT(providerAuthHealth): app session-context.tsx subscribes only when the host advertises credentialPool",
    // COMPAT(scheduleAtReset): the "atReset" cadence is new. The client refuses to send it to a
    // host that does not advertise the feature.
    "schedule/create":
      "COMPAT(scheduleAtReset): client/daemon-client-core.ts assertCadenceSupported",
    "schedule/update":
      "COMPAT(scheduleAtReset): client/daemon-client-core.ts assertCadenceSupported",
    // COMPAT(botLiveBrowserHelpCancel): the help row offers Cancel only when the host advertises
    // features.botLiveBrowserHelpCancel (bots/timeline/row.tsx:174), so a 0.2.3 host never
    // receives the newer `cancel` action; the rest of this request is already older syntax.
    // COMPAT(botSkillGrants): `list_skill_grants` and `set_skill_grant` ride the existing Bot
    // knowledge request. A host that predates them refuses the action; the app reads that as
    // "cannot say" and lists no switched-on skills (bots/seams/api/bot-grants.ts).
    "bot.knowledge.request":
      "COMPAT(botSkillGrants): bots/seams/api/bot-grants.ts treats a refused list_skill_grants as no switched-on skills",
    "bot.live-browser.request":
      "COMPAT(botLiveBrowserHelpCancel): bots/timeline/row.tsx helpCancelSupported requires the feature",
    // COMPAT(botHandoffNote): the app sends a bot's hand-off note only to a host that advertises
    // features.botHandoffNote (client rpc-settings-bot-tools.ts downgrades the document otherwise).
    "bot.bots.request":
      "COMPAT(botHandoffNote): client rpc-settings-bot-tools.ts downgradeHandoffNotes unless features.botHandoffNote",
    // COMPAT(botApprovalDefaults): the per-kind actions are sent only to a host that advertises
    // features.botApprovalDefaults.
    "bot.connections.request":
      "COMPAT(botApprovalDefaults): client rpc-settings-bot-tools.ts botAskKinds requires the feature",
    // COMPAT(browserDeviceEmulation): the app registers `emulate_device` only on a host that
    // advertises features.browserDeviceEmulation, and answers it only when that host asks.
    "browser.host.register.request":
      "COMPAT(browserDeviceEmulation): app desktop/browser/automation/handler.ts requires the feature",
    "browser.automation.execute.response":
      "COMPAT(browserDeviceEmulation): the emulate_device result only answers an emulate_device request",
    // COMPAT(eventTriggerSenders): the client refuses to send a sender limit to a host that does
    // not advertise features.eventTriggerSenders.
    "event.triggers.manage.request":
      "COMPAT(eventTriggerSenders): client/features/amble-client/rpc-settings-bot-tools.ts refuses senders without the feature",
    // COMPAT(archivedAgentsFilter): the app sorts by `archived_at` only on a host that advertises
    // features.archivedAgentsFilter.
    fetch_agents_request:
      "COMPAT(archivedAgentsFilter): app archived-agents/internal/source.ts canList requires the feature",
    fetch_agent_history_request:
      "COMPAT(archivedAgentsFilter): app archived-agents/internal/source.ts canList requires the feature",
    // COMPAT(artifactPageData): the data.* ops are sent only to a host that advertises
    // features.artifactPageData.
    "artifacts.request":
      "COMPAT(artifactPageData): app features/agent-session/artifacts/ports.ts pageData requires the feature",
    // COMPAT(nativePreviewHostDevices): the devices action is sent only to a host that advertises
    // features.nativePreviewHostDevices; older native preview tabs keep inspect/start as before.
    "native.preview.control.request":
      "COMPAT(nativePreviewHostDevices): app native-host-targets.ts gates devices on features.nativePreviewHostDevices",
    // COMPAT(nativeClipboardSync): PNG writes and the `sync`/`images`/`auto` fields are sent only
    // when the session negotiated nativeClipboardSync (app whole-desktop/viewer.web.tsx); the host
    // refuses them otherwise (server whole-desktop/service.ts nativeClipboard). The engine reply
    // carries image/concealed/empty only for those sync reads.
    "stream.desktop.clipboard.write.request":
      "COMPAT(nativeClipboardSync): viewer.web.tsx needs session.nativeClipboardSync; service.ts nativeClipboard refuses extras without it",
    "stream.engine.clipboard.response":
      "COMPAT(nativeClipboardSync): image, concealed and empty results answer only sync reads, which need the capability",
    // COMPAT(pointerModes): relative-mouse, pen and touch input events are sent only to a host whose
    // capabilities list that mode in pointerModes (viewer host-pointer-modes.ts, engine sendInput).
    "stream.desktop.native-input.request":
      "COMPAT(pointerModes): app host-pointer-modes.ts sends the modes only to a host that advertises them",
    "stream.session.input.request":
      "COMPAT(pointerModes): app host-pointer-modes.ts sends the modes only to a host that advertises them",
    // COMPAT(toolPolicyEvaluation): `toolPolicy.preapproved` entries of kind "tool" (and `unmatched`
    // / `denyMessage`) are new. The client refuses to send them to a host that does not advertise
    // features.toolPolicyEvaluation, on every create, orchestrate, resume and workspace-create path.
    "agent.create.request":
      "COMPAT(toolPolicyEvaluation): client daemon-client-core.ts requireToolPolicyEvaluation refuses a tool-name policy unless features.toolPolicyEvaluation",
    "agent.orchestrate.request":
      "COMPAT(toolPolicyEvaluation): client daemon-client-core.ts requireToolPolicyEvaluation refuses a tool-name policy unless features.toolPolicyEvaluation",
    create_agent_request:
      "COMPAT(toolPolicyEvaluation): client daemon-client-core.ts requireToolPolicyEvaluation refuses a tool-name policy unless features.toolPolicyEvaluation",
    resume_agent_request:
      "COMPAT(toolPolicyEvaluation): client daemon-client-core.ts requireToolPolicyEvaluation refuses a tool-name policy unless features.toolPolicyEvaluation",
    // COMPAT(projectlessWorkspaces): the `managed_directory` workspace source is refused by the
    // client unless features.projectlessWorkspaces (assertWorkspaceCreateSupported); the policy
    // entries above are gated as for agent creation.
    "workspace.create.request":
      "COMPAT(projectlessWorkspaces, toolPolicyEvaluation): client daemon-client-core.ts assertWorkspaceCreateSupported and requireToolPolicyEvaluation",
    // COMPAT(toolPolicyEvaluation): no Amble client sends this request; it comes from a Hub, and the
    // host answers `toolPolicyApplied: true` only when it enforced the policy
    // (server hub/execution-controller.ts), so a caller can tell an older host ignored it.
    "hub.execution.agent.create.request":
      "COMPAT(toolPolicyEvaluation): no Amble client sends it; server hub/execution-controller.ts reports toolPolicyApplied",
    // COMPAT(channelAgentImessage): also covers the WeCom and QQ platforms.
    "channel.agent.connections.configure.request":
      "COMPAT(channelAgentImessage): app channel-agent/settings-section.tsx offers the 0.2.10 platforms only to a host with features.channelAgentImessage",
    // COMPAT(providerAccountReplace): the new "replace" operation.
    "provider.pool.request":
      "COMPAT(providerAccountReplace): app direct-provider-connections/copy-sign-in.ts sends replace only after the host's pool reply says it replaces accounts",
    // COMPAT(providerSignInCode): the new sign-in actions.
    provider_setup_request:
      "COMPAT(providerSignInCode): app provider-setup/content.tsx sends them only when the host reports canLoginWithCode",
  };
  const GATED_OUTBOUND = {
    // COMPAT(botComputerErase): the erase result answers only the erase action.
    "bot.computer.response":
      "COMPAT(botComputerErase): the bot_computer_erased result answers only the erase action, which 0.2.8 clients never send",
    // COMPAT(permissionsManage): permission lists an older client reads as a closed set.
    "paired.devices.response":
      "COMPAT(permissionsManage): server session.ts emit drops the name for clients without the capability",
    "hub.management.daemon.connect.response":
      "COMPAT(permissionsManage): server session.ts emit drops the name for clients without the capability",
    "hub.management.daemon.disconnect.response":
      "COMPAT(permissionsManage): server session.ts emit drops the name for clients without the capability",
    "hub.management.daemon.get_status.response":
      "COMPAT(permissionsManage): server session.ts emit drops the name for clients without the capability",
    "hub.management.daemon.permissions.update.response":
      "COMPAT(permissionsManage): server session.ts emit drops the name for clients without the capability",
    // COMPAT(botDesktopAct): the `act` result answers only the `act` action, which no app sends.
    "bot.runtime.response":
      "COMPAT(botPause): the bot_pauses result answers only the pause actions, which 0.2.3 clients never send",
    "bot.bot-desktop.response":
      "COMPAT(botDesktopAct): the act result answers only an act request, which 0.2.3 clients never send",
    // COMPAT(botPackageV2): team, memory and tool settings appear in a draft only for an
    // amble.bot-package/2 file, a format that did not exist in 0.2.3.
    "bot.bot-import.response":
      "COMPAT(botPackageV2): the new draft fields appear only when previewing an amble.bot-package/2 file",
    // COMPAT(artifactPageData): the data result kinds answer only the data.* ops, which a 0.2.3
    // client never sends.
    "artifacts.response":
      "COMPAT(artifactPageData): data results answer only data.* ops, which 0.2.3 clients never send",
    // COMPAT(botHandoffNote): the host projects a bot's hand-off note away for a client that does
    // not advertise the capability (server bots/session/index.ts projectBotsResult).
    "bot.bots.response":
      "COMPAT(botHandoffNote): server bots/session/index.ts projectBotsResult without the capability",
    // COMPAT(botRemoteTakeover): the switch for take-over from other devices.
    "bot.live-browser.response":
      "COMPAT(botRemoteTakeover): server live-browser host.ts leaves takeoverOff out without the capability, and takeoverAllowed answers only the switch actions, which 0.2.3 clients never send",
    // COMPAT(botApprovalDefaults): `bot-ask-kinds` answers only the per-kind actions.
    "bot.connections.response":
      "COMPAT(botApprovalDefaults): the bot-ask-kinds result answers only the per-kind actions, which 0.2.3 clients never send",
    // COMPAT(botSkillGrants): the `skill-grants` result answers only the new list action, which a
    // 0.2.3 client never sends.
    "bot.knowledge.response":
      "COMPAT(botSkillGrants): the skill-grants result answers only list_skill_grants, which 0.2.3 clients never send",
    // COMPAT(browserDeviceEmulation): the broker sends a command only to a host that registered it
    // (browser-tools/broker.ts unsupportedCommandFailure); a 0.2.3 app never registers this one.
    "browser.automation.execute.request":
      "COMPAT(browserDeviceEmulation): browser-tools/broker.ts unsupportedCommandFailure",
    // COMPAT(scheduleAtReset): a peer without the capability never receives an "atReset" schedule.
    // schedule-session.ts filters the list, checks inspect, and refuses the others before replying.
    "schedule/create/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    "schedule/inspect/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    "schedule/list/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    "schedule/pause/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    "schedule/resume/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    "schedule/run-once/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    "schedule/update/response":
      "COMPAT(scheduleAtReset): session/schedule/schedule-session.ts supportsCadence",
    // COMPAT(botSpaceGrantHold): `spaceGrant` is added to a row only for a client that advertised
    // the capability.
    "bot.owner-approvals.response":
      "COMPAT(botSpaceGrantHold): owner-approvals/rpc.ts adds spaceGrant only for a capable client",
    // COMPAT(timelineProviderSwitches): session.ts supportsTimelineItem drops provider_switch
    // items for a source without the capability, for both live agent_stream events and
    // fetch_agent_timeline_response pages.
    agent_stream:
      "COMPAT(timelineProviderSwitches): session.ts:3292 and :3340 supportsTimelineItem",
    fetch_agent_timeline_response:
      "COMPAT(timelineProviderSwitches): session.ts:14148 supportsTimelineItem filter",
    // A hub execution stream is delivered as a subscription event, not through forwardAgentStream;
    // hubExecutionEventForSource applies the same capability drop.
    "hub.execution.agent.stream":
      "COMPAT(timelineProviderSwitches): session.ts hubExecutionEventForSource drops provider_switch for a peer without it",
    // COMPAT(projectedSubagentTimeline): the request and response exist in 0.2.3, but timeline
    // updates and projected rows are sent only to a peer that advertises the capability.
    "agent.provider_subagents.update":
      "COMPAT(projectedSubagentTimeline): session.ts:3949 and :3959 require the capability",
    "agent.provider_subagents.timeline.get.response":
      "COMPAT(projectedSubagentTimeline): session.ts:14655 supportsTimelineItem filters the rows",
    // COMPAT(usageReportStreaming): the update answers only a request with `stream: true`, a field
    // 0.2.3 never sends; it always takes the final response array instead.
    "usage.list_reports.update":
      "COMPAT(usageReportStreaming): session/usage/usage-session.ts emits only for msg.stream === true",
    // COMPAT(usageNotFetched): the response schema accepts `not_fetched` for an unrefreshed manual
    // source, but UsageSession.reportForPeer sends it only to a peer that advertises
    // CLIENT_CAPS.usageNotFetched; every other peer gets `unavailable`.
    "usage.list_reports.response":
      "COMPAT(usageNotFetched): session/usage/usage-session.ts reportForPeer downgrades not_fetched without the capability",
    // `MANAGER_REVIEW_UNAVAILABLE` only answers a Manager request. 0.2.3 hosts never advertised the
    // Manager capability, so no 0.2.3 client can make one and none receives the new code.
    "manager.response":
      "COMPAT(managerReviewUnavailable): sent only in answer to a Manager request, which 0.2.3 clients cannot make",
    // COMPAT(nativePreviewHostDevices): the devices result answers only the gated devices action,
    // which a 0.2.3 client cannot send.
    "native.preview.control.response":
      "COMPAT(nativePreviewHostDevices): host answers devices only after a devices request, which a 0.2.3 client cannot make",
    // COMPAT(nativeClipboardSync): the image, concealed and empty results answer only sync reads,
    // which are sent only after the host advertised nativeClipboardSync.
    "stream.desktop.clipboard.read.response":
      "COMPAT(nativeClipboardSync): image/concealed/empty answer only sync reads, which need the capability",
    "stream.desktop.clipboard.write.response":
      "COMPAT(nativeClipboardSync): shares the result schema; the new results answer only sync reads",
    // COMPAT(pointerModes): the engine forwards these events only after the host advertised the mode.
    "stream.engine.input.request":
      "COMPAT(pointerModes): desktop engine.ts sendInput denies modes the host did not advertise",
    // COMPAT(projectlessWorkspaces, workspaceWaitingStatus): workspaces without a project and the
    // "waiting" status are new. session.ts adaptMessageForClient runs every outbound message through
    // workspaceProjectlessForClient and workspaceStatusForClient: projectless entries are dropped
    // (upserts become removes, creations lose their workspace and agent) and "waiting" is sent as
    // "running" to a client that did not advertise the capability. create_paseo_worktree_response
    // always carries a project's workspace with the record's initial status.
    "agent.create.response":
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    "agent.create.update":
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    "workspace.create.response":
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    "workspace.create.update":
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    "creation.subscribe.response":
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    fetch_agents_response:
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    fetch_agent_history_response:
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    fetch_workspaces_response:
      "COMPAT(projectlessWorkspaces, workspaceWaitingStatus): server workspace-projectless-compat.ts and workspace-waiting-status-compat.ts",
    workspace_update:
      "COMPAT(projectlessWorkspaces, workspaceWaitingStatus): server workspace-projectless-compat.ts turns a projectless upsert into a remove; workspace-waiting-status-compat.ts",
    open_project_response:
      "COMPAT(projectlessWorkspaces): server workspace-projectless-compat.ts hides projectless workspaces, agents and creations from clients without the capability",
    create_paseo_worktree_response:
      "COMPAT(projectlessWorkspaces): a worktree always belongs to a project; its workspace carries the record's initial status",
    // COMPAT(pluginNotificationOpenTargets): the schema reads an open target of an unknown type, but
    // plugins/notifications.ts validateOpenTarget sends only agent, workspace and screen targets.
    "plugin.notification":
      "COMPAT(pluginNotificationOpenTargets): server plugins/notifications.ts validateOpenTarget drops unknown target types",
    "channel.agent.connections.list.response":
      "COMPAT(channelAgentImessage): server session/channel-agent leaves 0.2.10 platforms out for a client without the capability",
    "channel.agent.connections.configure.response":
      "COMPAT(channelAgentImessage): answers only a configure request from a client that offers the platform",
  };
  // Types 0.2.3 does not know. Requests are sent only by current clients (an unknown request is
  // answered with `unknown_schema`); pushes are withheld from clients that lack the capability.
  const NEW_INBOUND = [
    // COMPAT(markdownReportExport): the menu shows only for a host with features.markdownReportExport.
    "fs.report.export.request",
    // COMPAT(connectorAgentAvailability): the client throws unless the host advertises
    // features.connectorAgentAvailability.
    "connectors.availability.request",
    // Sent only for a provider the host reports instance settings for, which older hosts never do.
    "provider.instance.secrets.set.request",
    // COMPAT(languageServices): sent only to a host that advertises features.languageServices
    // (app file-panels/source/language/use-language.ts).
    "workspace.language.request",
    // COMPAT(transcriptSearch): sent only to a host that advertises features.transcriptSearch.
    "history.transcripts.search.request",
    // COMPAT(scheduleChatNotice): Resend is offered only for a run with chatNotice "missed",
    // which only a host that answers this request reports.
    "schedule/resend_notice",
    // Sent only by a current client that opens the managed worktree list; an older host answers
    // `unknown_schema`.
    "list_managed_worktrees_request",
    // Sent only by a current Watch companion call-grant client; an older host answers `unknown_schema`.
    "watch.call.request",
    // Sent only when the host advertises features.externalBots.
    "external-bots.request",
    // COMPAT(crossHostComputer): sent only to a host that advertises features.crossHostComputer.
    "cross.host.computer.register.request",
    "cross.host.computer.reply",
    // Sent only when the host advertises features.agentMarkUnread.
    "agent.mark_unread.request",
    // Sent only when the host advertises features.agentFormDrafts.
    "agent.form_draft.get.request",
    "agent.form_draft.set.request",
    // Sent only when the host advertises features.chatShell.
    "agent.shell.run.request",
    // Sent only for a skill library entry, which only a current host lists.
    "agent.skills.catalog.install.request",
    // COMPAT(sidebarStatsAndGitHistory): sent only to a host that advertises the feature.
    "checkout.history.read.request",
    "checkout.history.write.request",
    "daemon.get_computer_stats.request",
    "daemon.get_reply_costs.request",
    // COMPAT(botRoom): sent only to a host that advertises features.botRoom.
    "bot.room.request",
    // COMPAT(usageHistory): sent only when the host advertises features.usageHistory.
    "usage.history.get.request",
    // COMPAT(checkoutVault): sent only to a host that advertises features.checkoutVault.
    "checkout_vault.list.request",
    "checkout_vault.forget.request",
    // COMPAT(archiveHeads, workspaceArchiveList): the Archived tab asks only hosts that advertise
    // them (app archived-agents and archived-workspaces).
    "agent.archive.sync.request",
    "workspace.archive.list.request",
    "workspace.archive.sync.request",
    // COMPAT(agentSetupImport): the client refuses to send it without the feature.
    "agent.setup.scan.request",
    // COMPAT(botHandoffRecovery): sent only to a host that advertises features.botHandoffRecovery
    // (client rpc-settings-bot-tools.ts botHandoffRecovery).
    "bot.handoff-recovery.request",
    // Pre-approved chats: an older host answers unknown_schema, so only a current client sends it.
    "approval.preapproved.request",
    // Approval rules: an older host answers unknown_schema, so only a current client sends it.
    "approval.rules.request",
    // COMPAT(sharedContent): the client sends it only to a host that advertises the feature.
    "preview.access.content.request",
    // Sent only when the host advertises features.teamMemberAccess.
    "team.member_access.request",
    // Sent only when the host advertises features.agentMemory.
    "agent_memory.apply_change.request",
    "agent_memory.get_state.request",
    "agent.artifacts.delete.request",
    "agent.artifacts.list.request",
    // Sent only when the host advertises features.agentProtections.
    "agent.protections.get.request",
    "agent.protections.set.request",
    // COMPAT(promptHistory): sent only when the host advertises features.promptHistory.
    "agent.prompts.history.request",
    "agent.provider.switch.request",
    // Sent only to a host that advertises features.queuedMessageDetails (host-queue/images.tsx).
    "agent.queue.image.request",
    // COMPAT(agentQueueReorder): sent only to a host that advertises features.agentQueueReorder
    // (app composer/queue/track.tsx).
    "agent.queue.move.request",
    "agent.queue.promote.request",
    "agent.queue.sync.request",
    "agent.queue.withdraw.request",
    "api_keys.manage.request",
    // Sent only when the host advertises features.channelRooms.
    "channel.agent.rooms.request",
    // COMPAT(computerDesktopPreview): sent only to a host that advertises
    // features.computerDesktopPreview (app agent-desktop-preview).
    "computer.control.preview.request",
    // COMPAT(agentPreviewActivity): sent only to a host that advertises
    // features.agentPreviewActivity (app agent-app-preview).
    "agent.preview_activity.request",
    // COMPAT(daemonPasswordManagement): sent only to a host that advertises
    // features.daemonPasswordManagement (client/daemon-client-core.ts
    // requireDaemonPasswordManagementSupport).
    "daemon.auth.password.set.request",
    "daemon.clients.list.request",
    "plugin.trust.request",
    // Sent only when the host advertises features.storePublishPhoneApp.
    "publish.web.phone.request",
    // Sent only when the host advertises features.sandboxTools.
    "sandbox.tools.get.request",
    "sandbox.tools.set.request",
    // Sent only when the host advertises features.screenAsk.
    "screen_ask.ask.request",
    "screen_ask.targets.list.request",
    "stream.engine.agent-input.response",
    "workspace.script.tunnel.close.request",
    "workspace.script.tunnel.open.request",
    // COMPAT(botCostHistory): sent only when the host advertises features.botCostHistory.
    "bot.cost-history.request",
    // Sent only when the host advertises features.botProactivity (client botProactivity).
    "bot.proactivity.request",
    // COMPAT(botCorrections): sent only when the host advertises features.botCorrections.
    "bot.corrections.request",
    // COMPAT(botSkillCompare): sent only when the host advertises features.botSkillCompare.
    "bot.skill-compare.request",
    // Sent only by a current client reviewing a plugin install; an older host answers
    // `unknown_schema`.
    "plugin.source.install.preview.request",
    // COMPAT(mcpServer): sent only when the host advertises features.mcpServer (the
    // approval requests also need features.mcpServerOAuth).
    "mcp_server.access.list.request",
    "mcp_server.approval_codes.create.request",
    "mcp_server.approvals.decide.request",
    "mcp_server.configure.request",
    "mcp_server.credentials.revoke.request",
    "mcp_server.get_status.request",
    "mcp_server.tokens.create.request",
    // COMPAT(unarchiveAgent): client unarchiveAgent throws unless features.unarchiveAgent.
    "agent.unarchive.request",
    // COMPAT(providerSubagentArchive): client throws unless features.providerSubagentArchive.
    "agent.provider_subagents.archive.request",
    // COMPAT(discoveryQuery): the only caller (host-operations inspectWorkspace) sends it only when
    // the host advertises features.discoveryQuery; otherwise it pages fetch_workspaces_request.
    "fetch_workspace_request",
    // COMPAT(pluginRequired): client setPluginRequired throws unless features.pluginRequired.
    "plugin.set_required.request",
    // The account switch is offered only for a host that advertises pluginConnectedAccounts.
    "plugin.connected_accounts.set.request",
    // COMPAT(workspaceArchiveWarnings): client inspectWorkspaceArchive throws unless
    // features.workspaceArchiveWarnings.
    "workspace.archive.inspect.request",
    // COMPAT(relayControls): client setRelayConfig throws unless features.relayControls.
    "daemon.relay.set.request",
  ];
  // Replies and pushes follow a request 0.2.3 cannot send, or a queue/tunnel event only a current
  // client subscribes to. agent.queue.update and agent.timeline.rewind answer a queue request or
  // a rewind the previous client never asks for.
  const NEW_OUTBOUND = [
    // Sent to the desktop app acting as stream engine. An older app drops it at its own message
    // check, and holds no lock screen grants.
    "stream.engine.forget_device",
    // COMPAT(markdownReportExport): the menu shows only for a host with features.markdownReportExport.
    "fs.report.export.response",
    // COMPAT(connectorAgentAvailability): answers only the gated availability request.
    "connectors.availability.response",
    // Answers provider.instance.secrets.set.request, which an older client cannot send.
    "provider.instance.secrets.set.response",
    // COMPAT(languageServices): sent only to a host that advertises features.languageServices
    // (app file-panels/source/language/use-language.ts).
    "workspace.language.response",
    // COMPAT(transcriptSearch): sent only to a host that advertises features.transcriptSearch.
    "history.transcripts.search.response",
    // COMPAT(scheduleChatNotice): Resend is offered only for a run with chatNotice "missed",
    // which only a host that answers this request reports.
    "schedule/resend_notice/response",
    // Answers list_managed_worktrees_request, which 0.2.3 cannot send.
    "list_managed_worktrees_response",
    // Answers watch.call.request, which 0.2.3 cannot send.
    "watch.call.response",
    // Pushed only to a session subscribed to provider.auth.changed, which needs credentialPool.
    "provider.auth.changed",
    // Answers external-bots.request, which 0.2.3 cannot send.
    "external-bots.response",
    // COMPAT(crossHostComputer): sent only to a connection that registered to do the work.
    "cross.host.computer.register.response",
    "cross.host.computer.execute",
    "cross.host.computer.cancel",
    // Sent only when the host advertises features.agentMarkUnread.
    "agent.mark_unread.response",
    // Answers to the form draft, chat shell and skill library requests, which 0.2.3 cannot send.
    "agent.form_draft.get.response",
    "agent.form_draft.set.response",
    "agent.shell.run.response",
    "agent.skills.catalog.install.response",
    // COMPAT(botRoom): answers only a current client's bot.room.request.
    "bot.room.response",
    // COMPAT(botHandoffRecovery): answers only a request gated on features.botHandoffRecovery,
    // which an older client never sends.
    "bot.handoff-recovery.response",
    // Answers approval.preapproved.request, which an older client never sends.
    "approval.preapproved.response",
    // Answers approval.rules.request, which an older client never sends.
    "approval.rules.response",
    // COMPAT(sidebarStatsAndGitHistory): answers to requests an older client never sends.
    "checkout.history.read.response",
    "checkout.history.write.response",
    "daemon.get_computer_stats.response",
    "daemon.get_reply_costs.response",
    // COMPAT(usageHistory): answers a request an older client never sends.
    "usage.history.get.response",
    // COMPAT(checkoutVault): answers to requests an older client never sends.
    "checkout_vault.list.response",
    "checkout_vault.forget.response",
    "agent.archive.sync.response",
    "agent.archive.update",
    "agent.setup.scan.response",
    "preview.access.content.response",
    "workspace.archive.list.response",
    "workspace.archive.sync.response",
    "workspace.archive.update",
    "team.member_access.response",
    "agent_memory.apply_change.response",
    "agent_memory.get_state.response",
    "agent.artifacts.delete.response",
    "agent.artifacts.list.response",
    "agent.protections.get.response",
    "agent.protections.set.response",
    "agent.prompts.history.response",
    "agent.provider.switch.response",
    "agent.queue.image.response",
    "agent.queue.move.response",
    "agent.queue.promote.response",
    "agent.queue.sync.response",
    "agent.queue.update",
    "agent.queue.withdraw.response",
    "api_keys.manage.response",
    "channel.agent.rooms.response",
    "agent.timeline.rewind",
    "computer.control.preview.response",
    // COMPAT(agentPreviewActivity): the answer to a request an older client never sends.
    "agent.preview_activity.response",
    "daemon.auth.password.set.response",
    "daemon.clients.changed",
    "daemon.clients.list.response",
    "plugin.trust.response",
    // Answers only the request gated on features.storePublishPhoneApp.
    "publish.web.phone.response",
    "sandbox.tools.get.response",
    "sandbox.tools.set.response",
    "screen_ask.ask.response",
    "screen_ask.targets.list.response",
    "stream.engine.agent-input.request",
    "workspace.script.tunnel.close.response",
    "workspace.script.tunnel.open.response",
    // COMPAT(botCostHistory): answers only the request gated on features.botCostHistory.
    "bot.cost-history.response",
    // Answers only the request gated on features.botProactivity.
    "bot.proactivity.response",
    // COMPAT(botCorrections): answers only the request gated on features.botCorrections.
    "bot.corrections.response",
    // COMPAT(botSkillCompare): answers only the request gated on features.botSkillCompare.
    "bot.skill-compare.response",
    // Answers only the new plugin install review request above.
    "plugin.source.install.preview.response",
    // COMPAT(mcpServer): answer or follow only the requests gated on features.mcpServer.
    "mcp_server.access.changed",
    "mcp_server.access.list.response",
    "mcp_server.approval_codes.create.response",
    "mcp_server.approvals.decide.response",
    "mcp_server.configure.response",
    "mcp_server.credentials.revoke.response",
    "mcp_server.get_status.response",
    "mcp_server.status.changed",
    "mcp_server.tokens.create.response",
    // Answers only the new requests above, which a 0.2.3 client cannot send.
    "agent.unarchive.response",
    "agent.provider_subagents.archive.response",
    "fetch_workspace_response",
    "plugin.set_required.response",
    // The reply to a request only a newer app sends.
    "plugin.connected_accounts.set.response",
    "workspace.archive.inspect.response",
    // COMPAT(relayControls): answers only the request above.
    "daemon.relay.set.response",
  ];

  test("the browser messages differ from the previous release only by device emulation and the press probe", () => {
    // Drop just the new commands: their request and result branches and their names in the
    // registered command list. The app registers each only on a host that advertises its feature
    // (browserDeviceEmulation, browserPressGuard). Listing a message type above must not hide any other difference in it.
    const withoutEmulateDevice = (schema: unknown) =>
      JSON.parse(JSON.stringify(schema), (_key, value) =>
        Array.isArray(value)
          ? value.filter(
              (item) =>
                !["emulate_device", "probe_press", "sign_ins", "sign_out"].includes(
                  item?.properties?.command?.const ?? item,
                ),
            )
          : value,
      );
    const incompatible = [
      compareMessageUnions(
        withoutEmulateDevice(currentToLegacy(toInputJsonSchema(SessionInboundMessageSchema))),
        schemas.inbound,
      ),
      compareMessageUnions(
        withoutEmulateDevice(currentToLegacy(toInputJsonSchema(SessionOutboundMessageSchema))),
        schemas.outbound,
      ),
    ].flatMap((result) => result.incompatible.filter((entry) => entry.type.startsWith("browser.")));
    expect(incompatible).toEqual([]);
  });

  test("a schedule message differs from the previous release only by the usage-reset cadence", () => {
    // Drop just the new cadence branch: every schedule message must then be readable by 0.2.3.
    const withoutAtReset = (schema: unknown) =>
      JSON.parse(JSON.stringify(schema), (_key, value) =>
        Array.isArray(value)
          ? value.filter((item) => item?.properties?.type?.const !== "atReset")
          : value,
      );
    const incompatible = [
      compareMessageUnions(
        withoutAtReset(currentToLegacy(toInputJsonSchema(SessionInboundMessageSchema))),
        schemas.inbound,
      ),
      compareMessageUnions(
        withoutAtReset(currentToLegacy(toInputJsonSchema(SessionOutboundMessageSchema))),
        schemas.outbound,
      ),
    ].flatMap((result) =>
      result.incompatible.filter((entry) => entry.type.startsWith("schedule/")),
    );
    expect(incompatible).toEqual([]);
  });

  test("requests the current client sends are accepted by the previous host's validators", () => {
    const result = compareMessageUnions(
      currentToLegacy(toInputJsonSchema(SessionInboundMessageSchema)),
      schemas.inbound,
    );
    expect(result.incompatible.map((entry) => legacyToCurrent(entry.type)).sort()).toEqual(
      Object.keys(GATED_INBOUND).sort(),
    );
    expect(result.missingInReader.map(legacyToCurrent).sort()).toEqual([...NEW_INBOUND].sort());
  });

  test("messages the current host sends are accepted by the previous client's validators", () => {
    const result = compareMessageUnions(
      currentToLegacy(toInputJsonSchema(SessionOutboundMessageSchema)),
      schemas.outbound,
    );
    expect(result.incompatible.map((entry) => legacyToCurrent(entry.type)).sort()).toEqual(
      Object.keys(GATED_OUTBOUND).sort(),
    );
    expect(result.missingInReader.map(legacyToCurrent).sort()).toEqual([...NEW_OUTBOUND].sort());
  });

  test("the only gated config difference is the speech/remote-access feature keys", () => {
    const result = compareMessageUnions(
      currentToLegacy(toInputJsonSchema(SessionOutboundMessageSchema)),
      schemas.outbound,
    );
    for (const entry of result.incompatible.filter((item) =>
      item.type.endsWith("daemon_config_response"),
    )) {
      for (const reason of entry.reasons) {
        expect(reason).toMatch(/config\.features\.(dictation|voiceMode)/);
      }
    }
  });
});
