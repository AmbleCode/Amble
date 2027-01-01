// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const CLIENT_CAPS = {
  // Source-rule policy is optional and projected away until a peer opts in.
  botSourceRules: "bot_source_rules_v1",
  // COMPAT(botResponsibilities): omit new source/result/cadence variants for older clients.
  // Retain through 2027-04-20 and the supported previous-peer floor.
  botResponsibilities: "bot_responsibilities_v1",
  botConnectionsV2: "bot_connections_v2",
  botApprovalAnswers: "bot_approval_answers_v1",
  // COMPAT(botSpaceGrantHold): added in 0.2.5. A Bots save never adds a Space to a Bot; the client
  // understands the answer without it and `spaceGrant` on approval rows. Other clients are
  // answered with the document they sent. Remove once the supported client floor is >= 0.2.5.
  botSpaceGrantHold: "bot_space_grant_hold_v1",
  // COMPAT(botHostBrowser): older clients reject a bot document containing a host-browser
  // computer source, so hosts project it to no source for them. Retain while older peers are supported.
  botHostBrowser: "bot_host_browser_v1",
  // COMPAT(botPetLibrary): older clients reject a bot carrying `mascot`; hosts project it away.
  botPetLibrary: "bot_pet_library_v1",
  // COMPAT(botHandoffNote): older clients reject a bot carrying `handoffNote`; hosts project it
  // away. The note then stays on the device that wrote it. Retain while older peers are supported.
  botHandoffNote: "bot_handoff_note_v1",
  // COMPAT(botCallRules): older clients reject a bot carrying `callRules`; hosts project it away.
  botCallRules: "bot_call_rules_v1",
  // COMPAT(botReset): older clients strict-parse `features`, so the flag is sent only to a client
  // that can reset a Bot.
  botReset: "bot_reset_v1",
  // COMPAT(botExtrasSync): older clients strict-parse `features`, so the flag is sent only to a
  // client that keeps playbooks and the other Bot extras on the computer. Added in 0.2.10.
  botExtrasSync: "bot_extras_sync_v1",
  // COMPAT(permissionsManage): hosts leave `permissions.manage` out of permission lists for
  // clients that do not advertise this. Added in v0.2.7; retain while older peers are supported.
  permissionsManage: "permissions_manage_v1",
  // COMPAT(desktopControl): hosts leave `desktop.control` out of permission lists for clients
  // that do not advertise this. Added in v0.2.8; retain while older peers are supported.
  desktopControl: "desktop_control_v1",
  // COMPAT(botPetsChanged, ADR-0189): the host sends `bot.pets.changed` only to clients that
  // understand it. Retain while older peers are supported.
  botPetsChanged: "bot_pets_changed_v1",
  // COMPAT(agentReplyAlwaysSteer): older clients reject the "always-steer" value of
  // `agentReplyDelivery`, so hosts report "steer" to them. Added in v0.2.9; retain while older
  // peers are supported.
  agentReplyAlwaysSteer: "agent_reply_always_steer_v1",
  // COMPAT(botLiveBrowserGeneration): older clients reject `generation` on live-browser state, so hosts
  // project it away for them (ADR-0167). Retain while older peers are supported.
  botLiveBrowserGeneration: "bot_live_browser_generation_v1",
  // COMPAT(botRemoteTakeover): older clients reject the take-over switch keys on live-browser state.
  botRemoteTakeover: "bot_remote_takeover_v1",
  // COMPAT(botTeachRecorder, ADR-0182): older clients reject `recording`/`recorded` on live-browser results,
  // so hosts omit them. Retain while older peers are supported.
  botTeachRecorder: "bot_teach_recorder_v1",
  // COMPAT(botTeachDrafts, ADR-0162): older clients reject draft list/get/delete results, so hosts omit
  // them and the app never sends those actions to a host without the flag. Retain while older peers are supported.
  botTeachDrafts: "bot_teach_drafts_v1",
  scheduleAt: "schedule_at_v1",
  // COMPAT(scheduleAtReset): added 2026-12-05. Older peers reject an `atReset` cadence, so the
  // host omits those schedules from their list and refuses to create one for them. Retain while
  // older peers are supported (remove after 2027-12-05).
  scheduleAtReset: "schedule_at_reset_v1",
  // COMPAT(botRunTarget): added 2026-11-25. Older peers receive schedules without
  // `runOn` because they cannot show or preserve it. Remove after 2027-11-25 and
  // once the supported client floor advertises it.
  botRunTarget: "bot_run_target_v1",
  terminalChunkedReplay: "terminal_chunked_replay",
  binaryChunkingV1: "binary_chunking_v1",
  // COMPAT(frameCodecs): added in v0.20.0, keep negotiation for codec evolvability; remove
  // uncompressed-only peer assumptions only after client/daemon floor >= v0.20.0 (2027-06-05).
  frameCodecs: "frame_codecs",
  helloRejection: "hello_rejection",
  // COMPAT(evolvableHelloRejection): added in v0.20.0, remove after 2027-06-03 once client floor >= v0.20.0.
  // Clients advertising this accept open hello.rejected reason/accepts/message payloads; older
  // hello_rejection-only clients require legacy reasons, accepts restricted to ["password"] | [], and no message.
  evolvableHelloRejection: "evolvable_hello_rejection",
  // COMPAT(ownedSubscriptions): added in v0.8.0, remove legacy ownership after 2027-03-09.
  ownedSubscriptions: "owned_subscriptions",
  // Clients outside the Amble app version series can explicitly accept provider IDs.
  // COMPAT(explicitEventSubscriptions): added in v0.8.0, remove legacy broadcasts after 2027-03-08.
  explicitEventSubscriptions: "explicit_event_subscriptions",
  allProviders: "all_providers",
  // COMPAT(nativeAccountProviders): additive beta.72; retain downgrade until 2027-04-01.
  nativeAccountProviders: "native_account_providers",
  // COMPAT(hostWakePolicy): per-recipient config push projection. Retain the
  // older strict-schema projection until at least 2027-04-04 and while supported.
  hostWakePolicy: "host_wake_policy",
  // COMPAT(appActionPolicy): old clients reject the new remoteAccess keys.
  // Keep response/push projection through 2027-04-12 and the supported peer floor.
  appActionPolicy: "app_action_policy",
  // COMPAT(desktopControlPolicy): retain config projection through 2027-04-13
  // and until the supported peer floor accepts the independent control key.
  desktopControlPolicy: "desktop_control_policy",
  // COMPAT(fileTransfer): old clients strictly parse remoteAccess; only
  // advertise the new files policy to clients that understand it. Retain
  // through at least 2027-04-27 and while older peers remain supported.
  fileTransfer: "file_transfer_v1",
  // COMPAT(geminiNativeAccounts): added in beta.76; retain downgrade until 2027-04-01.
  geminiNativeAccounts: "gemini_native_accounts",
  // COMPAT(selectiveAgentTimeline): added in v0.1.106. Capable clients receive
  // agent streams only for their explicit viewed set. Remove after 2027-01-12
  // once the supported client floor is >= v0.1.106.
  selectiveAgentTimeline: "selective_agent_timeline",
  reasoningMergeEnum: "reasoning_merge_enum",
  // COMPAT(customModeIcons): added in v0.1.84. Old clients pin AgentModeIcon to
  // a closed enum and crash rendering unknown values; daemon downgrades icons
  // outside the legacy set to "ShieldCheck" when this cap is absent. Drop the
  // gate when floor >= v0.1.84.
  customModeIcons: "custom_mode_icons",
  // COMPAT(terminalReflowableSnapshot): added in v0.1.88. The daemon attaches
  // per-row soft-wrap flags (gridWrapped/scrollbackWrapped) to terminal snapshots
  // only when the client advertises this, so restored content can reflow on resize.
  // Old clients use a strict TerminalState schema and would reject the extra fields.
  // Drop the gate (always send the flags) when floor >= v0.1.88.
  terminalReflowableSnapshot: "terminal_reflowable_snapshot",
  // COMPAT(providerSubagents): added in v0.1.107. The daemon emits provider-owned
  // child descriptors and timelines only to clients that understand the new messages.
  providerSubagents: "provider_subagents",
  // COMPAT(providerSubagentArchive): added in v0.23.0, remove after 2027-06-16 once client floor >= v0.23.0.
  // Capable clients accept archivedAt on upserts; legacy clients receive remove when a provider child is archived.
  providerSubagentArchive: "provider_subagent_archive",
  // COMPAT(projectedSubagentTimeline): added after v0.8.0, remove gates after 2027-03-14; retain wire capability.
  projectedSubagentTimeline: "projected_subagent_timeline",
  // COMPAT(projectUpdates): added in v0.1.109, remove gate after 2027-01-15.
  projectUpdates: "project_updates",
  // COMPAT(compactProviderSnapshots): added in v0.2.X. Capable clients receive
  // provider catalogs with shared thinking sets and may revalidate by content hash.
  // Remove the legacy snapshot encoding after 2027-02-04.
  compactProviderSnapshots: "compact_provider_snapshots",
  providerSnapshotReferences: "provider_snapshot_references",
  // COMPAT(timelineReplacementInvalidation): added in v0.5.0, remove legacy
  // reconstructed timeline replay after 2027-02-21 once the client floor supports invalidation.
  timelineReplacementInvalidation: "timeline_replacement_invalidation",
  // COMPAT(timelineRewindOperations): added in v0.18.0, remove after 2027-05-25 once the client
  // floor applies rewinds. Clients without it see a rewound history under a derived epoch.
  timelineRewindOperations: "timeline_rewind_operations",
  // COMPAT(timelineNotifications): added in v0.7.2. The daemon omits notification
  // timeline items for older clients whose strict timeline union rejects them.
  // Remove after 2027-03-03 once the supported client floor is >= v0.7.2.
  timelineNotifications: "timeline_notifications",
  // COMPAT(pluginTimelineItems): added in v0.8.0, remove after 2027-03-07 once client floor >= v0.8.0.
  pluginTimelineItems: "plugin_timeline_items",
  // COMPAT(pluginRequirementCapabilities): beta.100; same-version older clients
  // must not receive extensions requiring newly added SDK/storage contracts.
  // Retain until at least 2027-04-05 and while those older peers are supported.
  pluginRequirementCapabilities: "plugin_requirement_capabilities",
  // COMPAT(teamsPeople): beta.105; supplied only by clients implementing the
  // credential-free People SDK. Generic beta.100 Teams support is insufficient.
  // Retain until at least 2027-04-05 and while older clients are supported.
  teamsPeople: "teams_people_v1",
  // COMPAT(pluginDictationAudio): beta.151; older clients must not load microphone-hook plugins.
  pluginDictationAudio: "plugin_dictation_audio_v1",
  // COMPAT(pluginTerminalAppearance): beta.158; same-product-version older
  // clients must not receive plugins requiring the device-local appearance bridge.
  // Retain until at least 2027-04-18 and while those peers remain supported.
  pluginTerminalAppearance: "plugin_terminal_appearance_v1",
  // Explicit bridge opt-in; same-version clients without it receive no Chords plugins.
  pluginChords: "plugin_chords_v1",
  // COMPAT(pluginHostSidebar): added in 0.2.10; older clients must not receive plugins that
  // expect their settings screen in the computer's sidebar. Retain until the client floor is >= 0.2.10.
  pluginHostSidebar: "plugin_host_sidebar_v1",
  // COMPAT(timelineProviderSwitches): added in v0.18.0, remove after 2027-05-25 once client floor >= v0.18.0.
  // The daemon omits provider_switch timeline items for older clients whose strict union rejects them.
  timelineProviderSwitches: "timeline_provider_switches",
  workspaceSetupObservation: "workspace_setup_observation",
  // COMPAT(artifactDashboards): added in 0.2.8. The client reads dashboard artifacts; the host
  // leaves them out for any other client. Remove once the supported client floor is >= 0.2.8.
  artifactDashboards: "artifact_dashboards_v1",
  // COMPAT(usageNotFetched): added in 0.2.4. A usage list response reports a manual source nobody has
  // refreshed as `not_fetched`; 0.2.3 clients validate the status strictly and reject the value, so
  // the host sends them `unavailable` instead. Remove once the supported client floor is >= 0.2.4.
  usageNotFetched: "usage_not_fetched_v1",
  // COMPAT(botsWireNames): added in 0.2.4. Bots messages, error codes, capability ids and feature keys
  // carry their Bots names for a peer that advertises this; any other peer is sent the 0.2.3 names.
  // See bots-compat-aliases.ts. Remove once the supported peer floor is >= 0.2.4.
  botsWireNames: "bots_wire_names_v1",
  // COMPAT(workspaceCleanupOriginReasons): added 2026-11-26, remove after 2027-05-26
  // once the supported client floor accepts `bot-run` and `automation-run` reasons.
  // Older clients validate cleanup reasons strictly and reject the new values.
  workspaceCleanupOriginReasons: "workspace_cleanup_origin_reasons_v1",
  // COMPAT(pluginBinaryPayloads): added in v0.15.0, remove after 2027-05-02 once client floor >= v0.15.0.
  // The daemon sends plugin RPC outputs as binary opcode 0x21 only to clients that decode it.
  pluginBinaryPayloads: "plugin_binary_payloads",
  // COMPAT(workspaceSetupBlocked): added in v0.8.0, remove after 2027-03-07 once client floor >= v0.8.0.
  workspaceSetupBlocked: "workspace_setup_blocked",
  // COMPAT(backgroundAgents): added in v0.15.0, remove after 2027-05-03 once client floor >= v0.15.0.
  // Sources without it never receive agent-level background agents in inclusive lists or
  // update subscriptions, because older apps auto-open a tab for every replicated root agent.
  backgroundAgents: "background_agents",
  browserHost: "browser_host",
  // COMPAT(remoteModelLimitReached): older clients understand only DENIED. Remove the
  // server downgrade after 2027-03-28 when the supported client floor has this code.
  remoteModelLimitReached: "remote_model_limit_reached",
  // COMPAT(botRuntimeCallEnded): send exact call retirement only to opted-in
  // clients. Retain until at least 2027-04-19 and while older peers are supported.
  botRuntimeCallEnded: "bot_runtime_call_ended_v1",
  // COMPAT(speechSettingsConfig): the previous release parses `features` in the host config
  // strictly (peerCoordination, remoteAccess only). Hosts project dictation/voiceMode away for
  // clients without this. Retain while that release is supported (until at least 2027-06-01).
  speechSettingsConfig: "speech_settings_config_v1",
  // COMPAT(lyreWireNames): v0.1.11 peers know provider ids only as `lyre-ai` / `lyre-routing`.
  // Hosts send the `amble-*` ids only to clients that advertise this; everyone else (including
  // peers that cannot be identified) gets the v0.1.11 spelling. Remove after 2027-05-16.
  ambleProviderIds: "amble_provider_ids_v1",
  // COMPAT(ambleWireNames): added in 0.2.10. The client reads Amble message types. A later host
  // refuses clients without it, which released apps show as "Update Amble to connect".
  ambleWireNames: "amble_wire_names_v1",
  // COMPAT(agentActiveTurnBehaviors): added in v0.17.2, remove after 2027-05-22 once client floor >= v0.17.2.
  // An agent sender's steer means wait-for-turn-end from clients without it, because older
  // CLIs and connected hosts send an explicit steer for every default agent send.
  agentActiveTurnBehaviors: "agent_active_turn_behaviors",
  // COMPAT(channelAgentWebhookChannels): ADR-0196 added Nextcloud Talk and Synology Chat. Older
  // clients strict-parse the platform enum, so the host omits these connections unless the client
  // advertises this. Retain through 2027-11-25 and while older peers are supported.
  channelAgentWebhookChannels: "channel_agent_webhook_channels_v1",
  // COMPAT(channelAgentImessage): added in 0.2.10. Older clients strict-parse the platform enum, so
  // the host omits iMessage connections unless the client advertises this. Retain through 2027-12-30.
  channelAgentImessage: "channel_agent_imessage_v1",
  // COMPAT(chatBotTarget, ADR-0350): older clients strict-parse chat connections, so the host
  // leaves a connection that names a Bot out of their list. Retain through 2027-11-28.
  chatBotTarget: "chat_bot_target_v1",
  // COMPAT(workspaceWaitingStatus): added in v0.21.0, remove after 2027-06-06 once client floor >= v0.21.0.
  // Older clients validate workspace `status` against a closed enum and drop a workspace carrying
  // "waiting"; the daemon sends them "running", which is what they showed for this state before.
  workspaceWaitingStatus: "workspace_waiting_status",
  // COMPAT(projectlessWorkspaces): added in v0.22.0, remove after 2027-06-10 once client floor >= v0.22.0.
  // Older clients require non-null project fields on workspace/archive/agent-directory payloads;
  // the daemon omits projectless workspaces (and their agents) unless the client advertises this.
  projectlessWorkspaces: "projectless_workspaces",
  // COMPAT(workspaceArchiveWarnings): added in v0.22.0, remove after 2027-06-15 once client floor >= v0.22.0.
  // Clients advertising this handle a blocked archive (archivedAt null plus warnings) and re-send with force.
  // Clients without it keep the previous behavior: built-in checks are skipped and non-forced disposal refuses
  // to destroy dirty state (reporting directoryLeftBehind).
  workspaceArchiveWarnings: "workspace_archive_warnings",
  // COMPAT(providerCopyRemoval): added in 0.2.10. A client advertising this tells the person that
  // removing a provider copy deletes its folder, conversations included. Without it the host keeps
  // the folder. Retain through 2027-12-31.
  providerCopyRemoval: "provider_copy_removal_v1",
} as const;

export type ClientCapability = (typeof CLIENT_CAPS)[keyof typeof CLIENT_CAPS];
