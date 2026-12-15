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

describe("previous release -> current", () => {
  const unions = {
    SessionInboundMessageSchema,
    SessionOutboundMessageSchema,
    WSInboundMessageSchema,
    WSOutboundMessageSchema,
  } as const;

  for (const [name, schema] of Object.entries(unions)) {
    test(`${name}: every message the previous release sends still parses`, () => {
      const recorded = (samples[name] ?? []).map((value) => botsWireToCurrent(value));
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
      expect(result.missingInReader).toEqual([]);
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
    // COMPAT(agentDesktopControl): the switch is shown, and control actions are sent, only for a
    // host that advertises features.agentDesktopControl.
    set_daemon_config_request:
      "COMPAT(agentDesktopControl): app agent-remote-desktop/control-setting.tsx requires the feature",
    "stream.desktop.agent.request":
      "COMPAT(agentDesktopControl): client agentDesktopAgentCall and app host.tsx require the feature",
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
    // COMPAT(botSuggestions): `revise_proposal` rides the Bot knowledge request, and
    // `list_suggestions` / `revise` ride the skill proposal request. The app sends each only to a
    // host that advertises features.botSuggestions (bots/suggestions), so a 0.2.3 host never
    // receives them; every older operation is unchanged (see the replay test below).
    "agent.skills.proposals.request":
      "COMPAT(botSuggestions): the app sends list_suggestions and revise only when features.botSuggestions is advertised",
    "bot.knowledge.request":
      "COMPAT(botSkillGrants), COMPAT(botSuggestions): the app sends list_skill_grants and revise_proposal only to hosts that support them; a refused action reads as unavailable. Earlier: bots/seams/api/bot-grants.ts treats a refused list_skill_grants as no switched-on skills",
    "bot.live-browser.request":
      "COMPAT(botLiveBrowserHelpCancel): bots/timeline/row.tsx helpCancelSupported requires the feature",
    // COMPAT(botHandoffNote): the app sends a bot's hand-off note only to a host that advertises
    // features.botHandoffNote (client rpc-settings-bot-tools.ts downgrades the document otherwise).
    "bot.bots.request":
      "COMPAT(botHandoffNote): client rpc-settings-bot-tools.ts downgradeHandoffNotes unless features.botHandoffNote",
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
  };
  const GATED_OUTBOUND = {
    // COMPAT(artifactPageData): the data result kinds answer only the data.* ops, which a 0.2.3
    // client never sends.
    "artifacts.response":
      "COMPAT(artifactPageData): data results answer only data.* ops, which 0.2.3 clients never send",
    // COMPAT(botHandoffNote): the host projects a bot's hand-off note away for a client that does
    // not advertise the capability (server bots/session/index.ts projectBotsResult).
    "bot.bots.response":
      "COMPAT(botHandoffNote): server bots/session/index.ts projectBotsResult without the capability",
    // COMPAT(agentDesktopControl): the server omits the setting unless the client asks for it.
    get_daemon_config_response:
      "COMPAT(agentDesktopControl): server host-wake/config-compatibility.ts omits it by default",
    set_daemon_config_response:
      "COMPAT(agentDesktopControl): server host-wake/config-compatibility.ts omits it by default",
    // COMPAT(botSuggestions): the `suggestions` and `revised` results answer only the two new
    // operations, which a 0.2.3 client never sends. The `list` result is unchanged.
    "agent.skills.proposals.response":
      "COMPAT(botSuggestions): suggestions and revised answer only list_suggestions and revise, which 0.2.3 clients never send",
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
  };
  // Types 0.2.3 does not know. Requests are sent only by current clients (an unknown request is
  // answered with `unknown_schema`); pushes are withheld from clients that lack the capability.
  const NEW_INBOUND = [
    // COMPAT(archiveHeads, workspaceArchiveList): the Archived tab asks only hosts that advertise
    // them (app archived-agents and archived-workspaces).
    "agent.archive.sync.request",
    "workspace.archive.list.request",
    "workspace.archive.sync.request",
    // COMPAT(agentSetupImport): the client refuses to send it without the feature.
    "agent.setup.scan.request",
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
    // COMPAT(computerDesktopPreview): sent only to a host that advertises
    // features.computerDesktopPreview (app agent-desktop-preview).
    "computer.control.preview.request",
    // COMPAT(agentDesktopControl): the engine answers or reports only after a host that
    // has agent control opens a screen.
    "stream.engine.agent-input.held",
    "stream.engine.agent-input.response",
    "daemon.clients.list.request",
    "plugin.trust.request",
    // Sent only when the host advertises features.screenAsk.
    "screen_ask.ask.request",
    "screen_ask.targets.list.request",
    "workspace.script.tunnel.close.request",
    "workspace.script.tunnel.open.request",
  ];
  // Replies and pushes follow a request 0.2.3 cannot send, or a queue/tunnel event only a current
  // client subscribes to. agent.queue.update and agent.timeline.rewind answer a queue request or
  // a rewind the previous client never asks for.
  const NEW_OUTBOUND = [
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
    "agent.provider.switch.response",
    "agent.queue.image.response",
    "agent.queue.move.response",
    "agent.queue.promote.response",
    "agent.queue.sync.response",
    "agent.queue.update",
    "agent.queue.withdraw.response",
    "api_keys.manage.response",
    "agent.timeline.rewind",
    "computer.control.preview.response",
    "daemon.clients.changed",
    "daemon.clients.list.response",
    "plugin.trust.response",
    "screen_ask.ask.response",
    "screen_ask.targets.list.response",
    // COMPAT(agentDesktopControl): sent only to an engine that advertised nativeAgentInput.
    "stream.engine.agent-input.request",
    "workspace.script.tunnel.close.response",
    "workspace.script.tunnel.open.response",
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
                !["emulate_device", "probe_press"].includes(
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

  test("the skill proposal operations and results a 0.2.3 peer uses are unchanged by botSuggestions", () => {
    const digest = "a".repeat(64);
    for (const operation of [
      { action: "list", status: "pending" },
      { action: "review", proposalId: "p" },
      { action: "approve", proposalId: "p", reviewedDigest: digest, acknowledgeScan: true },
      { action: "reject", proposalId: "p" },
    ])
      expect(
        SessionInboundMessageSchema.safeParse({
          type: "agent.skills.proposals.request",
          requestId: "r",
          operation,
        }).success,
      ).toBe(true);
    // The old list row has no proposedBy and must still be the only shape `list` accepts.
    const row = {
      proposalId: "p",
      action: "create",
      skillName: "s",
      scope: "user",
      projectId: "x",
      status: "pending",
      origin: "agent",
      rationale: "r",
      createdAt: 1,
      scanStatus: "scanned",
      scanSeverity: "none",
    };
    const response = (proposals: unknown[]) => ({
      type: "agent.skills.proposals.response",
      payload: { requestId: "r", result: { action: "list", proposals } },
    });
    expect(SessionOutboundMessageSchema.safeParse(response([row])).success).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse(
        response([{ ...row, proposedBy: { agentId: "a", projectId: "x" } }]),
      ).success,
    ).toBe(false);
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
        expect(reason).toMatch(
          /config\.features\.(dictation|voiceMode|remoteAccess\.agentDesktopControl)/,
        );
      }
    }
  });
});
