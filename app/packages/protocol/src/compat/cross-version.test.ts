import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  WSInboundMessageSchema,
  WSOutboundMessageSchema,
} from "../messages.js";
import { compareMessageUnions } from "./schema-compat.js";

/**
 * Cross-version replay against the previous Amble release, the last one that shipped on the
 * earlier foundation.
 *
 * - pre-paseo-samples.json.gz: wire messages generated from that release's own schemas, each
 *   validated against them first. Replaying them proves a current peer still parses what the
 *   previous release sends (previous client -> current host, previous host -> current client).
 * - pre-paseo-schemas.json.gz: that release's session message schemas as JSON Schema. The
 *   structural comparison proves the other direction: what a current peer sends is accepted by
 *   the previous release's validators, or the difference is listed below with the gate that
 *   keeps it off the wire.
 *
 * Regenerate with `COMPAT_OLD_SRC=<extracted old protocol/src parent> vitest run
 * src/compat/snapshot.generate.test.ts`.
 */
const fixtureDir = new URL("../../tests/fixtures/compat/", import.meta.url);
function load<T>(name: string): T {
  return JSON.parse(gunzipSync(readFileSync(new URL(name, fixtureDir))).toString("utf8")) as T;
}

const samples = load<Record<string, unknown[]>>("pre-paseo-samples.json.gz");
const schemas = load<{ inbound: Record<string, unknown>; outbound: Record<string, unknown> }>(
  "pre-paseo-schemas.json.gz",
);

// Messages the previous release had and this port deliberately does not: the dormant Dokploy
// runtime panel (owner decision; AGENT-BRIEF "no Dokploy"). A previous client that sends one
// receives the host's `unknown_schema` rpc_error, and no current client or host emits them.
const REMOVED_BY_DESIGN = [
  "dokploy.runtime.inspect",
  "dokploy.runtime.start",
  "dokploy.runtime.preflight",
  "dokploy.runtime.install",
  "dokploy.runtime.install.cancel",
  // The Linear/Jira Tasks panel was dropped (owner decision, 2026-11-21). A previous client that
  // sends one receives the host's `unknown_schema` rpc_error; no current peer emits them.
  "task_tracker_request",
  "task_tracker_response",
];
const isRemoved = (type: string | undefined): boolean =>
  type !== undefined &&
  REMOVED_BY_DESIGN.some((name) => type === name || type.startsWith(`${name}.`));
// The same decision removed the workspace board's linked-task actions (`taskLinks`, `syncTask`)
// and their `task_synced` result. Every other board action and result still has to parse.
const REMOVED_BOARD_OPS = ["taskLinks", "syncTask"];
const REMOVED_BOARD_RESULTS = ["task_synced", "task_links"];
const isRemovedBoardMessage = (value: unknown): boolean => {
  const message = value as {
    type?: string;
    action?: { op?: string };
    payload?: { result?: { kind?: string } };
  } | null;
  if (typeof message !== "object" || message === null) return false;
  if (message.type === "session")
    return isRemovedBoardMessage((message as { message?: unknown }).message);
  if (message.type === "workspace_board_request")
    return REMOVED_BOARD_OPS.includes(message.action?.op ?? "");
  if (message.type === "workspace_board_response")
    return REMOVED_BOARD_RESULTS.includes(message.payload?.result?.kind ?? "");
  return false;
};
const isRemovedBoardReason = (reason: string): boolean =>
  /^workspace_board_request\.[^|]*\|#(9|10)\./.test(reason) ||
  (reason.startsWith("workspace_board_response.") &&
    /taskSyncAvailable|WORKSPACE_BOARD_TASK_SYNC_FAILED|\|#[234]\./.test(reason)) ||
  REMOVED_BOARD_OPS.concat(REMOVED_BOARD_RESULTS).some((name) => reason.includes(`"${name}"`));
// The recorded schemas were written by zod 4.4, which leaves a `z.preprocess` property out of
// `required` when it emits JSON Schema; zod 4.6 lists it. protocol/src/sidebar-sync.ts is
// byte-identical to the previous release (f47b099caf), whose client always sends `changes`
// (client/src/daemon-client.ts:6760) and whose host always sends `entries`
// (server/src/features/sidebar-sync/session.ts:22); both zod versions reject either message
// without them at runtime. Only these exact reasons are emitter artifacts; any other difference
// still fails.
const RECORDED_PREPROCESS_REQUIRED = new Set([
  "sidebar.sync.exchange.request.changes: reader requires it, writer may omit it",
  "sidebar.sync.exchange.response.payload.entries: reader requires it, writer may omit it",
]);
const isRecordedPreprocessReason = (reason: string): boolean =>
  RECORDED_PREPROCESS_REQUIRED.has(reason);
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
      const recorded = samples[name] ?? [];
      expect(recorded.length).toBeGreaterThan(name.startsWith("WS") ? 3 : 400);
      const failures = recorded
        .filter((value) => !isRemoved(typeOf(value)) && !isRemovedBoardMessage(value))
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
        .filter((message) => !isRemoved(typeOf(message)) && !isRemovedBoardMessage(message))
        .filter((message) => !ws.safeParse({ type: "session", message }).success)
        .map(typeOf);
      expect({ envelope, failures }).toEqual({ envelope, failures: [] });
    }
  });

  test("structural: no request or response became narrower or gained a required field", () => {
    for (const [writer, reader] of [
      [schemas.inbound, SessionInboundMessageSchema],
      [schemas.outbound, SessionOutboundMessageSchema],
    ] as const) {
      const result = compareMessageUnions(writer, reader);
      expect(result.compared).toBeGreaterThan(450);
      const incompatible = result.incompatible
        .map((entry) => ({
          ...entry,
          reasons: entry.reasons.filter(
            (reason) => !isRemovedBoardReason(reason) && !isRecordedPreprocessReason(reason),
          ),
        }))
        .filter((entry) => entry.reasons.length > 0);
      expect(incompatible).toEqual([]);
      expect(result.missingInReader.every((type) => isRemoved(type))).toBe(true);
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
  // Differences that exist in the schema but are kept off the wire for a previous peer.
  // Every entry names its gate; adding one without a gate is a compatibility defect.
  const GATED_INBOUND = {
    // COMPAT(agentBackgroundWork): client subscribes only when features.agentBackgroundWork.
    "session.events.set_subscription.request":
      "COMPAT(agentBackgroundWork): background-work/host.ts:73 filters agent.background_work.update",
    // COMPAT(terminalCollection): client sends cwd only when features.terminalCollection.
    subscribe_terminals_request:
      "COMPAT(terminalCollection): client/daemon-client.ts:7791 requires the feature",
    unsubscribe_terminals_request:
      "COMPAT(terminalCollection): client/daemon-client.ts:7791 requires the feature",
    // COMPAT(speechSettingsConfig): the speech screen writes dictation/voiceMode through
    // speech.settings.* RPCs the previous host does not have (unknown_schema).
    set_daemon_config_request:
      "COMPAT(speechSettingsConfig): screens/settings/voice/voice-page.tsx:104 requires the feature",
    // COMPAT(agentActiveTurnBehaviors): the sender rewrites queue/steer for a host that does not
    // advertise the feature, so the new enum value never reaches a previous host.
    send_agent_message_request:
      "COMPAT(agentActiveTurnBehaviors): client/daemon-client.ts activeTurnBehaviorForHost, session.ts:13861",
    // COMPAT(songKnowledge): requestBotsKnowledge requires features.songKnowledge.
    "song.knowledge.request":
      "COMPAT(songKnowledge): features/agent-session/bots/host-capabilities/index.ts supportsBotsKnowledge",
    // COMPAT(songConnections): requestBotsConnections requires features.songConnections.
    "song.connections.request":
      "COMPAT(songConnections): features/agent-session/bots/host-capabilities/index.ts supportsBotsConnections",
    // COMPAT(songBotSync): the host-sync runner requires features.songBotSync.
    "song.bots.request":
      "COMPAT(songBotSync): features/agent-session/bots/host-sync/runner.tsx:90 requires the feature",
    // COMPAT(songLiveBrowser): requestBotsLiveBrowser requires features.songLiveBrowser.
    "song.live-browser.request":
      "COMPAT(songLiveBrowser): features/agent-session/bots/host-capabilities/index.ts supportsBotsLiveBrowser",
    // COMPAT(songComputerActions): requestBotsComputer requires features.songComputerActions.
    "song.computer.request":
      "COMPAT(songComputerActions): features/agent-session/bots/host-capabilities/index.ts supportsBotsComputer",
    // COMPAT(channelAgentWebhookChannels): the chat setup screen is gated on features.channelAgents
    // (client/.../rpc-streams-git-publish.ts assertChannelAgentSupported). Platforms added after an
    // older host was built are refused by that host with its named host-update error and the setup
    // screen shows it (app/features/chat-agents/channel-agent/setup-model.ts ADR_0196_PLATFORMS), so no silent
    // write reaches an older peer.
    "channel.agent.connections.configure.request":
      "COMPAT(channelAgentWebhookChannels): setup-model.ts ADR_0196_PLATFORMS + assertChannelAgentSupported",
    // COMPAT(pairedDeviceManagement): only the owner device page asks when the feature is present.
    "paired.devices.request":
      "COMPAT(pairedDeviceManagement): rpc-streams-git-publish.ts managePairedDevices requires the feature",
    // COMPAT(storePublishWebExtraProviders): the publish UI offers only the providers the host's
    // inspect response listed, and an older host lists them only for a request with
    // `providerCatalog` 2 (store-submission.ts WebProviderSchema). An older client never sends a
    // provider id it did not receive, so the three new values stay off its wire.
    "publish.web.install.request":
      "COMPAT(storePublishWebExtraProviders): web-connection-model.ts applyProviders uses the host's inspect list",
    "publish.web.run.request":
      "COMPAT(storePublishWebExtraProviders): web-connection-model.ts applyProviders uses the host's inspect list",
    "publish.web.setup.request":
      "COMPAT(storePublishWebExtraProviders): web-connection-model.ts applyProviders uses the host's inspect list",
    "publish.web.token.request":
      "COMPAT(storePublishWebExtraProviders): web-connection-model.ts applyProviders uses the host's inspect list",
    // COMPAT(setupImport): the import screen and both RPCs require features.setupImport.
    "agent.skills.import.apply.request":
      "COMPAT(setupImport): rpc-settings-song-tools.ts assertSetupImport requires features.setupImport",
    // COMPAT(songOwnerApprovals): the approvals UI and RPC require features.songOwnerApprovals.
    "song.owner-approvals.request":
      "COMPAT(songOwnerApprovals): rpc-settings-song-tools.ts:1434 requires the feature",
    // COMPAT(songResponsibilities): the responsibility UI and RPC require features.songResponsibilities.
    "song.responsibilities.request":
      "COMPAT(songResponsibilities): rpc-settings-song-tools.ts:1244 requires the feature",
    // COMPAT(workspaceBoard): the board panel requires features.workspaceBoard.
    workspace_board_request:
      "COMPAT(workspaceBoard): features/work-tracking/workspace-board/host-panel.tsx:66 requires the feature",
    // COMPAT(songChatCreation, ADR-0360): `song.runSchedule` rides on the Song creation intent,
    // which the chat composer loads and sends only when the host advertises songChatCreation
    // (bots/draft-policy/chat-creation.tsx `available`, draft-policy/review.tsx).
    "agent.create.request":
      "COMPAT(songChatCreation, ADR-0360): draft-policy/chat-creation.tsx sends runSchedule only when the host advertises it",
    "agent.orchestrate.request":
      "COMPAT(songChatCreation, ADR-0360): draft-policy/chat-creation.tsx sends runSchedule only when the host advertises it",
    create_agent_request:
      "COMPAT(songChatCreation, ADR-0360): draft-policy/chat-creation.tsx sends runSchedule only when the host advertises it",
    "workspace.create.request":
      "COMPAT(songChatCreation, ADR-0360): draft-policy/chat-creation.tsx sends runSchedule only when the host advertises it",
    // COMPAT(botRunAuditAsk, ADR-0348): the Ask actions (`ask_models`, `ask`) are offered only when
    // the host advertises botRunAuditAsk.
    "song.run-audit.request":
      "COMPAT(botRunAuditAsk, ADR-0348): bots/run-audit/section.tsx canAsk requires the feature",
    // COMPAT(terminalPaletteOwnership): the `palette` input is sent only to a host advertising
    // terminal-palette-ownership.
    terminal_input:
      "COMPAT(terminalPaletteOwnership): components/terminal-pane-focus-claim.ts resolveTerminalPaletteSync requires the feature",
    // COMPAT(managerPeer): the client requires features.managerPeer.version 1.
    "manager.peer.request":
      "COMPAT(managerPeer): client/daemon-client.ts:2785 requires managerPeer.version 1",
    // No current client sends these. Their accept-side schema also parses the amble-* spelling,
    // while the emitters keep the previous lyre-* spelling (ADR-0145), so the superset never ships.
    "workspace.project_review.request":
      "no current sender; accepts amble-review-presets while REVIEW_PRESETS_OWNER_EMIT stays lyre-*",
    "omniroute.manage.request":
      "no current sender; removed 2026-11-25, the loose COMPAT(omniroute) schema only parses",
    "omniroute.runtime.install.request":
      "no current sender; removed 2026-11-25, the loose COMPAT(omniroute) schema only parses",
    "omniroute.runtime.update.request":
      "no current sender; removed 2026-11-25, the loose COMPAT(omniroute) schema only parses",
    image_review_prepare_request:
      "no current sender; host-side image review removed 2026-11-17 (image-consent.ts)",
    "managed.ai.screening.consent.request":
      "no current sender; screening retired, both policy spellings parse (lyre-wire-names.ts)",
  };
  const GATED_OUTBOUND = {
    // COMPAT(omniroute): no current host answers these; the loose schema only parses.
    "omniroute.runtime.install.response": "no current sender; removed 2026-11-25",
    "omniroute.runtime.update.response": "no current sender; removed 2026-11-25",
    // COMPAT(speechSettingsConfig): Session.messageForClient removes the keys the recipient did
    // not advertise (session.ts publicSpeechConfig).
    get_daemon_config_response:
      "COMPAT(speechSettingsConfig): session.ts:14322 publicSpeechConfig projection",
    set_daemon_config_response:
      "COMPAT(speechSettingsConfig): session.ts:14322 publicSpeechConfig projection",
    // COMPAT(terminalCollection): only answers a cwd-less subscription.
    terminals_changed:
      "COMPAT(terminalCollection): client/daemon-client.ts:7791 requires the feature",
    // COMPAT(connectedCliAgents): host answers only clients that advertise the feature.
    "cli-agents.attach-terminal.response":
      "COMPAT(connectedCliAgents): features/providers/connected-cli-agents/section.tsx:133",
    "cli-agents.connect.response":
      "COMPAT(connectedCliAgents): features/providers/connected-cli-agents/section.tsx:133",
    "cli-agents.disconnect.response":
      "COMPAT(connectedCliAgents): features/providers/connected-cli-agents/section.tsx:133",
    "cli-agents.list.response":
      "COMPAT(connectedCliAgents): features/providers/connected-cli-agents/section.tsx:133",
    "cli-agents.start.response":
      "COMPAT(connectedCliAgents): features/providers/connected-cli-agents/section.tsx:133",
    // COMPAT(harnessExperiments): harnessExperimentSession.allowed() drops the replies.
    harness_experiment_get_response:
      "COMPAT(harnessExperiments): session.ts:14350 harnessExperimentSession.allowed()",
    harness_experiment_set_response:
      "COMPAT(harnessExperiments): session.ts:14350 harnessExperimentSession.allowed()",
    // COMPAT(pairedDeviceManagement): only the host admin UI asks when the feature is present.
    "paired.devices.response":
      "COMPAT(pairedDeviceManagement): features/pairing/pair-device/page.tsx:55 requires the feature",
    // COMPAT(previewAccessManagement): the share-app UI requires the feature.
    "preview.access.approve.response":
      "COMPAT(previewAccessManagement): features/pairing/pair-device/share-app.tsx:234 requires the feature",
    // COMPAT(songPetLibrary): hosts project mascot away for clients without the capability.
    "song.bots.response":
      "COMPAT(songPetLibrary): features/agent-session/bots/session/features.ts:14 songPetLibrary projection",
    // COMPAT(songKnowledge): the reply follows requestBotsKnowledge's feature gate.
    "song.knowledge.response":
      "COMPAT(songKnowledge): features/agent-session/bots/host-capabilities/index.ts supportsBotsKnowledge",
    // COMPAT(songComputerActions): the reply follows requestBotsComputer's feature gate.
    "song.computer.response":
      "COMPAT(songComputerActions): features/agent-session/bots/host-capabilities/index.ts supportsBotsComputer",
    // COMPAT(botLiveBrowserGeneration): generation ships only to advertising clients (ADR-0167).
    "song.live-browser.response":
      "COMPAT(botLiveBrowserGeneration): features/agent-session/bots/live-browser/host.ts:78",
    // COMPAT(songApprovalAnswers): standing/answer fields are projected away for older clients.
    "song.connections.response":
      "COMPAT(songApprovalAnswers): features/agent-session/bots/session/connections-compat.ts",
    // COMPAT(workspaceBoard): the board panel requires features.workspaceBoard.
    workspace_board_response:
      "COMPAT(workspaceBoard): features/work-tracking/workspace-board/host-panel.tsx:66 requires the feature",
    // COMPAT(toolConnectionDiagnostics): the probe UI requires the feature.
    "tool.diagnostics.probe.response":
      "COMPAT(toolConnectionDiagnostics): features/mcp/conversation-mcp-apps/view.tsx:72",
    // COMPAT(setupImport): the preview/apply replies answer a request gated on features.setupImport.
    "agent.skills.import.preview.response":
      "COMPAT(setupImport): rpc-settings-song-tools.ts assertSetupImport requires features.setupImport",
    // COMPAT(channelAgentWebhookChannels): replies answer a request gated on features.channelAgents;
    // a platform an older host does not know was never accepted or stored there.
    "channel.agent.connections.configure.response":
      "COMPAT(channelAgentWebhookChannels): rpc-streams-git-publish.ts assertChannelAgentSupported",
    "channel.agent.connections.list.response":
      "COMPAT(channelAgentWebhookChannels): rpc-streams-git-publish.ts assertChannelAgentSupported",
    // COMPAT(nativeWatchPreview): the watch-only code answers a launch request that only a client
    // using the host's nativeWatchPreview opt-in sends (native-preview-control.ts:224).
    "native.preview.control.response":
      "COMPAT(nativeWatchPreview): only a nativeWatchPreview client requests a watch launch",
    // COMPAT(storePublishWebExtraProviders): replies echo the provider of a request gated on the
    // host's providerCatalog list; inspect omits the three new providers unless the request carries
    // `providerCatalog` 2 (store-submission.ts WebProviderSchema).
    "publish.web.inspect.response":
      "COMPAT(storePublishWebExtraProviders): store-submission.ts WebProviderSchema providerCatalog 2",
    "publish.web.install.response":
      "COMPAT(storePublishWebExtraProviders): echoes a request gated by the host's provider list",
    "publish.web.run.response":
      "COMPAT(storePublishWebExtraProviders): echoes a request gated by the host's provider list",
    "publish.web.setup.response":
      "COMPAT(storePublishWebExtraProviders): echoes a request gated by the host's provider list",
    "publish.web.token.response":
      "COMPAT(storePublishWebExtraProviders): echoes a request gated by the host's provider list",
    // COMPAT(songOwnerApprovals): the reply follows the feature-gated request.
    "song.owner-approvals.response":
      "COMPAT(songOwnerApprovals): rpc-settings-song-tools.ts:1434 requires the feature",
    // COMPAT(songResponsibilities): the reply follows the feature-gated request.
    "song.responsibilities.response":
      "COMPAT(songResponsibilities): rpc-settings-song-tools.ts:1244 requires the feature",
    // COMPAT(botRunAuditAsk, ADR-0348): the `models` and `answer` results answer only the Ask
    // actions, which are gated on the host's botRunAuditAsk flag.
    "song.run-audit.response":
      "COMPAT(botRunAuditAsk, ADR-0348): answers only the gated ask_models/ask requests",
    // COMPAT(workspaceCleanup): the scan reply follows a request gated on features.workspaceCleanup.
    "workspace.cleanup.scan.response":
      "COMPAT(workspaceCleanup): rpc-settings-song-tools.ts:1700 requires the feature",
    // No current host sends these; see the matching inbound no-sender entries.
    image_review_prepare_response:
      "no current sender; host-side image review removed 2026-11-17 (image-consent.ts)",
    "managed.ai.screening.consent.response":
      "no current sender; screening retired, both policy spellings parse (lyre-wire-names.ts)",
    "workspace.project_review.response":
      "no current sender; accepts amble-review-presets while REVIEW_PRESETS_OWNER_EMIT stays lyre-*",
  };
  // Types the previous release does not know. Requests are sent only by current clients
  // (an unknown request is answered with `unknown_schema`); pushes are withheld from clients
  // that lack the capability (agent.background_work.update: legacyWantsEvent returns false).
  const NEW_INBOUND = [
    "a2a.configure.request",
    "a2a.peers.create.request",
    "a2a.peers.list.request",
    "a2a.peers.remove.request",
    "a2a.status.request",
    "agent.background_work.list.request",
    "agent.background_work.stop.request",
    "agent.metadata.update.request",
    "agent.skills.proposals.request",
    "agui.providers.manage.request",
    "artifacts.request",
    "channel.agent.pairing.approve.request",
    "channel.agent.pairing.clear.request",
    "channel.agent.pairing.list.request",
    "channel.agent.topics.ensure.request",
    "channel.agent.topics.list.request",
    "channel.agent.topics.rename.request",
    "checkout.worktrees.list.request",
    "connectors.account.request",
    "connectors.catalog.request",
    "connectors.composio.request",
    "dangerous.commands.get_policy.request",
    "dangerous.commands.set_policy.request",
    "diff.subscribe.request",
    "diff.unsubscribe.request",
    "event.triggers.manage.request",
    "hosts.link.ack.request",
    "mcp.oauth.manage.request",
    "password_managers.manage.request",
    "plugin.registry.get.request",
    "plugin.registry.list.request",
    "provider.controls.list.request",
    "provider.installation.check_updates.request",
    "provider.installation.inspect.request",
    "provider.installation.update.request",
    "provider.installation.update.subscribe.request",
    "provider.pool.request",
    "publish.script.delete.request",
    "publish.script.save.request",
    "publish.script.version_step.request",
    "publish.store.project_code.consent.request",
    "slack.agent.prompt-app.set.request",
    "slack.agent.prompt-app.status.request",
    "song.bot-checkpoints.request",
    "song.bot-curator.request",
    "song.bot-desktop.request",
    "song.bot-import.request",
    "song.pets.request",
    "song.room-transcript.request",
    "song.tracking.request",
    "speech.synthesize.request",
    "stream.desktop.agent.request",
    "stream.engine.snapshot.response",
    "workspace.archive.undo.request",
    "workspace.base_branch.set.request",
    "workspace.metadata.update.request",
    "worktree_relationships_request",
    // Added since the last review (2026-11-26), mostly with the 2026-11-29 Amble intake. A previous
    // host answers each with `unknown_schema`; the features that send them require their flag.
    "agent.reactions.get.request",
    "agent.reactions.set.request",
    "computer.control.get.request",
    "computer.control.stop.request",
    "connectors.agent_apps.list.request",
    "connectors.tools.list.request",
    "daemon.tailscale.set.request",
    "network.tunnel.create_ticket.request",
    "song.bot-memory-source.request",
    "speech.watch_runtime.install.request",
    "speech.watch_runtime.remove.request",
    "speech.watch_runtime.status.request",
    "tunnel.exposure.close.request",
    "tunnel.exposure.open.request",
    "tunnel.exposures.list.request",
    "tunnel.providers.list.request",
    "workspace.share.create.request",
    "workspace.share.inspect.request",
    "workspace.share.list_shares.request",
    "workspace.share.renew.request",
    "workspace.share.revoke.request",
  ];
  // Types the previous release does not know. Replies follow a request the same release could not
  // send; pushes are withheld from clients that lack their capability (agent.background_work.update:
  // legacyWantsEvent returns false; song.pets.changed: CLIENT_CAPS.songPetsChanged). The list is
  // generated by `compareMessageUnions`, which now labels operation-discriminated groups by their
  // shared `type` instead of lumping them under "?".
  const NEW_OUTBOUND = [
    "a2a.configure.response",
    "a2a.peers.create.response",
    "a2a.peers.list.response",
    "a2a.peers.remove.response",
    "a2a.status.response",
    "agent.background_work.list.response",
    "agent.background_work.stop.response",
    "agent.background_work.update",
    "agent.metadata.update.response",
    "agent.skills.proposals.response",
    "agui.providers.manage.response",
    "artifacts.response",
    "channel.agent.pairing.approve.response",
    "channel.agent.pairing.clear.response",
    "channel.agent.pairing.list.response",
    "channel.agent.topics.ensure.response",
    "channel.agent.topics.list.response",
    "channel.agent.topics.rename.response",
    "checkout.worktrees.list.response",
    "connectors.account.response",
    "connectors.catalog.response",
    "connectors.composio.response",
    "dangerous.commands.get_policy.response",
    "dangerous.commands.set_policy.response",
    "diff.subscribe.response",
    "event.triggers.manage.response",
    "mcp.oauth.manage.response",
    "password_managers.manage.response",
    "plugin.registry.get.response",
    "plugin.registry.list.response",
    "provider.controls.list.response",
    "provider.installation.check_updates.response",
    "provider.installation.inspect.response",
    "provider.installation.update.cleared",
    "provider.installation.update.progress",
    "provider.installation.update.response",
    "provider.installation.update.subscribe.response",
    "provider.pool.response",
    "publish.script.delete.response",
    "publish.script.save.response",
    "publish.script.version_step.response",
    "publish.store.project_code.consent.response",
    "slack.agent.prompt-app.set.response",
    "slack.agent.prompt-app.status.response",
    "song.bot-checkpoints.response",
    "song.bot-curator.response",
    "song.bot-desktop.response",
    "song.bot-import.response",
    "song.pets.changed",
    "song.pets.response",
    "song.room-transcript.response",
    "song.tracking.response",
    "speech.synthesize.response",
    "stream.desktop.agent.response",
    "stream.engine.snapshot.request",
    "workspace.archive.undo.response",
    "workspace.base_branch.set.response",
    "workspace.metadata.update.response",
    "worktree_relationships_response",
    // Added since the last review (2026-11-26). Replies answer the new requests above, which a
    // previous client cannot send.
    "agent.reactions.get.response",
    "agent.reactions.set.response",
    "computer.control.get.response",
    "computer.control.stop.response",
    "connectors.agent_apps.list.response",
    "connectors.tools.list.response",
    "daemon.tailscale.set.response",
    "network.tunnel.create_ticket.response",
    "song.bot-memory-source.response",
    "speech.watch_runtime.install.response",
    "speech.watch_runtime.remove.response",
    "speech.watch_runtime.status.response",
    "tunnel.exposure.close.response",
    "tunnel.exposure.open.response",
    "tunnel.exposures.list.response",
    "tunnel.providers.list.response",
    "workspace.share.create.response",
    "workspace.share.inspect.response",
    "workspace.share.list_shares.response",
    "workspace.share.renew.response",
    "workspace.share.revoke.response",
    // Pushes, each withheld from a previous client:
    // agent.reactions.changed goes only to a source that followed the agent through
    // agent.reactions.get/set (message-reactions/session.ts follow).
    "agent.reactions.changed",
    // plugin.notification: legacyWantsEvent returns false, and a modern source receives it only
    // after subscribing to the new "plugin.notification" event (server/session.ts).
    "plugin.notification",
    // stream.engine.input.lease goes to the host's stream engine, only for a session opened with
    // direct input, which needs the engine's capabilities.directInput (remote-engine.ts).
    "stream.engine.input.lease",
    // tunnel.exposure.changed goes only to an observing tunnel.exposures.list.request
    // (server/tunnels/session.ts listExposures).
    "tunnel.exposure.changed",
  ];

  test("requests the current client sends are accepted by the previous host's validators", () => {
    const result = compareMessageUnions(SessionInboundMessageSchema, schemas.inbound);
    expect(result.incompatible.map((entry) => entry.type).sort()).toEqual(
      Object.keys(GATED_INBOUND).sort(),
    );
    expect(result.missingInReader.sort()).toEqual([...NEW_INBOUND].sort());
  });

  test("messages the current host sends are accepted by the previous client's validators", () => {
    const result = compareMessageUnions(SessionOutboundMessageSchema, schemas.outbound);
    expect(result.incompatible.map((entry) => entry.type).sort()).toEqual(
      Object.keys(GATED_OUTBOUND).sort(),
    );
    expect(result.missingInReader.sort()).toEqual([...NEW_OUTBOUND].sort());
  });

  test("the only gated config difference is the speech/remote-access feature keys", () => {
    const result = compareMessageUnions(SessionOutboundMessageSchema, schemas.outbound);
    for (const entry of result.incompatible.filter((item) =>
      item.type.endsWith("daemon_config_response"),
    )) {
      for (const reason of entry.reasons) {
        expect(reason).toMatch(/config\.features\.(dictation|voiceMode)/);
      }
    }
  });
});
