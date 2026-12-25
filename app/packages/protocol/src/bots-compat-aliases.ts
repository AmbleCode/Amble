/**
 * COMPAT(botsWireNames): the one place that spells the wire names Amble 0.2.3 and earlier used for
 * Bots. Current code speaks the Bots names everywhere else.
 *
 * A 0.2.3 peer keeps working in both directions:
 * - Input from an older peer is rewritten to the current names before schema validation
 *   (`botsWireToCurrent`). Hosts and clients accept both spellings.
 * - Output to a peer that does not advertise `CLIENT_CAPS.botsWireNames` is rewritten to the old
 *   names (`botsWireToLegacy`), so the older peer sees exactly what it understood.
 *
 * Remove this file, and its call sites, once 0.2.3 is out of the supported compatibility window.
 */

/** The agent descriptor label stored on every Bot agent. Existing agents carry this value. */
export const LEGACY_BOT_AGENT_LABEL = "amble.song.agent.v1";

/** COMPAT(botsWireNames): message `type` values (and nested result `type`s) of 0.2.3 and earlier. */
export const LEGACY_TYPE_NAMES: Readonly<Record<string, string>> = {
  "song.account-specialists.request": "bot.account-specialists.request",
  "song.account-specialists.response": "bot.account-specialists.response",
  "song.bot-checkpoints.request": "bot.bot-checkpoints.request",
  "song.bot-checkpoints.response": "bot.bot-checkpoints.response",
  "song.bot-curator.request": "bot.bot-curator.request",
  "song.bot-curator.response": "bot.bot-curator.response",
  "song.bot-desktop.request": "bot.bot-desktop.request",
  "song.bot-desktop.response": "bot.bot-desktop.response",
  "song.bot-import.request": "bot.bot-import.request",
  "song.bot-import.response": "bot.bot-import.response",
  "song.bot-memory-source.request": "bot.bot-memory-source.request",
  "song.bot-memory-source.response": "bot.bot-memory-source.response",
  "song.bots.request": "bot.bots.request",
  "song.bots.response": "bot.bots.response",
  "song.chords-memory.request": "bot.chords-memory.request",
  "song.chords-memory.response": "bot.chords-memory.response",
  "song.computer.request": "bot.computer.request",
  "song.computer.response": "bot.computer.response",
  "song.connections.request": "bot.connections.request",
  "song.connections.response": "bot.connections.response",
  "song.knowledge.request": "bot.knowledge.request",
  "song.knowledge.response": "bot.knowledge.response",
  "song.learning.request": "bot.learning.request",
  "song.learning.response": "bot.learning.response",
  "song.live-browser.request": "bot.live-browser.request",
  "song.live-browser.response": "bot.live-browser.response",
  "song.owner-approvals.request": "bot.owner-approvals.request",
  "song.owner-approvals.response": "bot.owner-approvals.response",
  "song.pages.request": "bot.pages.request",
  "song.pages.response": "bot.pages.response",
  "song.pets.changed": "bot.pets.changed",
  "song.pets.request": "bot.pets.request",
  "song.pets.response": "bot.pets.response",
  "song.research.request": "bot.research.request",
  "song.research.response": "bot.research.response",
  "song.responsibilities.request": "bot.responsibilities.request",
  "song.responsibilities.response": "bot.responsibilities.response",
  "song.room-transcript.request": "bot.room-transcript.request",
  "song.room-transcript.response": "bot.room-transcript.response",
  "song.run-audit.request": "bot.run-audit.request",
  "song.run-audit.response": "bot.run-audit.response",
  "song.run-reflection.request": "bot.run-reflection.request",
  "song.run-reflection.response": "bot.run-reflection.response",
  "song.runtime.call-ended": "bot.runtime.call-ended",
  "song.runtime.request": "bot.runtime.request",
  "song.runtime.response": "bot.runtime.response",
  "song.slack-tools.request": "bot.slack-tools.request",
  "song.slack-tools.response": "bot.slack-tools.response",
  "song.specialists.request": "bot.specialists.request",
  "song.specialists.response": "bot.specialists.response",
  "song.tracking.request": "bot.tracking.request",
  "song.tracking.response": "bot.tracking.response",
  "song.workflows.request": "bot.workflows.request",
  "song.workflows.response": "bot.workflows.response",
  song_approval_answers: "bot_approval_answers",
  song_computer_action: "bot_computer_action",
  song_computer_autoreview: "bot_computer_autoreview",
  song_computer_host_browser: "bot_computer_host_browser",
  song_computer_policy: "bot_computer_policy",
};

/** COMPAT(botsWireNames): error codes of 0.2.3 and earlier. */
export const LEGACY_CODE_NAMES: Readonly<Record<string, string>> = {
  SONG_AGENT_ALWAYS_ON_CAP_REACHED: "BOT_AGENT_ALWAYS_ON_CAP_REACHED",
  SONG_AGENT_ALWAYS_ON_UNAVAILABLE: "BOT_AGENT_ALWAYS_ON_UNAVAILABLE",
  SONG_AGENT_FIRST_TASK_NOT_STARTED: "BOT_AGENT_FIRST_TASK_NOT_STARTED",
  SONG_AGENT_SCHEDULE_INVALID: "BOT_AGENT_SCHEDULE_INVALID",
  SONG_AGENT_SCHEDULE_UNAVAILABLE: "BOT_AGENT_SCHEDULE_UNAVAILABLE",
  SONG_AGENT_SETUP_CANCELLED: "BOT_AGENT_SETUP_CANCELLED",
  SONG_AGENT_SETUP_CONFLICT: "BOT_AGENT_SETUP_CONFLICT",
  SONG_AGENT_SETUP_DENIED: "BOT_AGENT_SETUP_DENIED",
  SONG_AGENT_SETUP_INCOMPLETE: "BOT_AGENT_SETUP_INCOMPLETE",
  SONG_AGENT_SETUP_INVALID: "BOT_AGENT_SETUP_INVALID",
  SONG_AGENT_SETUP_LIMIT: "BOT_AGENT_SETUP_LIMIT",
  SONG_AGENT_SETUP_RESUMED: "BOT_AGENT_SETUP_RESUMED",
  SONG_AGENT_SETUP_UNAVAILABLE: "BOT_AGENT_SETUP_UNAVAILABLE",
  SONG_AGENT_SETUP_UNCERTAIN: "BOT_AGENT_SETUP_UNCERTAIN",
  SONG_BOTS: "BOTS",
  SONG_BOTS_DENIED: "BOTS_DENIED",
  SONG_BOTS_INVALID: "BOTS_INVALID",
  SONG_BOTS_LIMIT: "BOTS_LIMIT",
  SONG_BOTS_NOT_SYNCED: "BOTS_NOT_SYNCED",
  SONG_BOTS_REMOVAL_FAILED: "BOTS_REMOVAL_FAILED",
  SONG_BOTS_UNAVAILABLE: "BOTS_UNAVAILABLE",
  SONG_BOT_CHECKPOINTS: "BOT_CHECKPOINTS",
  SONG_BOT_CHECKPOINTS_DENIED: "BOT_CHECKPOINTS_DENIED",
  SONG_BOT_CHECKPOINTS_INVALID: "BOT_CHECKPOINTS_INVALID",
  SONG_BOT_CHECKPOINTS_LIMIT: "BOT_CHECKPOINTS_LIMIT",
  SONG_BOT_CHECKPOINTS_NOT_FOUND: "BOT_CHECKPOINTS_NOT_FOUND",
  SONG_BOT_CHECKPOINTS_UNAVAILABLE: "BOT_CHECKPOINTS_UNAVAILABLE",
  SONG_BOT_CHECKPOINTS_UNSAFE_ROOT: "BOT_CHECKPOINTS_UNSAFE_ROOT",
  SONG_BOT_CURATOR: "BOT_CURATOR",
  SONG_BOT_CURATOR_DENIED: "BOT_CURATOR_DENIED",
  SONG_BOT_CURATOR_INVALID: "BOT_CURATOR_INVALID",
  SONG_BOT_CURATOR_NOT_FOUND: "BOT_CURATOR_NOT_FOUND",
  SONG_BOT_CURATOR_UNAVAILABLE: "BOT_CURATOR_UNAVAILABLE",
  SONG_BOT_DESKTOP: "BOT_DESKTOP",
  SONG_BOT_DESKTOP_DENIED: "BOT_DESKTOP_DENIED",
  SONG_BOT_DESKTOP_UNAVAILABLE: "BOT_DESKTOP_UNAVAILABLE",
  SONG_BOT_IMPORT: "BOT_IMPORT",
  SONG_BOT_IMPORT_DENIED: "BOT_IMPORT_DENIED",
  SONG_BOT_IMPORT_INVALID: "BOT_IMPORT_INVALID",
  SONG_BOT_IMPORT_LIMIT: "BOT_IMPORT_LIMIT",
  SONG_BOT_IMPORT_UNAVAILABLE: "BOT_IMPORT_UNAVAILABLE",
  SONG_BOT_WORKSPACE_CREATE_FAILED: "BOT_WORKSPACE_CREATE_FAILED",
  SONG_CHECK_IN_DENIED: "BOT_CHECK_IN_DENIED",
  SONG_CHECK_IN_OFFER_INVALID: "BOT_CHECK_IN_OFFER_INVALID",
  SONG_CHORDS_MEMORY: "BOT_CHORDS_MEMORY",
  SONG_COMPUTER: "BOT_COMPUTER",
  SONG_COMPUTER_APPROVAL_REQUIRED: "BOT_COMPUTER_APPROVAL_REQUIRED",
  SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE: "BOT_COMPUTER_AUTOREVIEW_UNAVAILABLE",
  SONG_COMPUTER_BROWSER_DISABLED: "BOT_COMPUTER_BROWSER_DISABLED",
  SONG_COMPUTER_BROWSER_UNAVAILABLE: "BOT_COMPUTER_BROWSER_UNAVAILABLE",
  SONG_COMPUTER_BUSY: "BOT_COMPUTER_BUSY",
  SONG_COMPUTER_CANCELLED: "BOT_COMPUTER_CANCELLED",
  SONG_COMPUTER_CONFLICT: "BOT_COMPUTER_CONFLICT",
  SONG_COMPUTER_DENIED: "BOT_COMPUTER_DENIED",
  SONG_COMPUTER_EGRESS_BLOCKED: "BOT_COMPUTER_EGRESS_BLOCKED",
  SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE: "BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE",
  SONG_COMPUTER_INVALID: "BOT_COMPUTER_INVALID",
  SONG_COMPUTER_JOURNAL_UNAVAILABLE: "BOT_COMPUTER_JOURNAL_UNAVAILABLE",
  SONG_COMPUTER_LIMIT: "BOT_COMPUTER_LIMIT",
  SONG_COMPUTER_NOT_SET_UP: "BOT_COMPUTER_NOT_SET_UP",
  SONG_COMPUTER_PAUSED: "BOT_COMPUTER_PAUSED",
  SONG_COMPUTER_POLICY_CONFLICT: "BOT_COMPUTER_POLICY_CONFLICT",
  SONG_COMPUTER_POLICY_DENIED: "BOT_COMPUTER_POLICY_DENIED",
  SONG_COMPUTER_POLICY_UNAVAILABLE: "BOT_COMPUTER_POLICY_UNAVAILABLE",
  SONG_COMPUTER_SOURCE_UNAVAILABLE: "BOT_COMPUTER_SOURCE_UNAVAILABLE",
  SONG_COMPUTER_STALE_SNAPSHOT: "BOT_COMPUTER_STALE_SNAPSHOT",
  SONG_COMPUTER_UNAVAILABLE: "BOT_COMPUTER_UNAVAILABLE",
  SONG_COMPUTER_UNSUPPORTED: "BOT_COMPUTER_UNSUPPORTED",
  SONG_CONNECTIONS: "BOT_CONNECTIONS",
  SONG_CONNECTIONS_APPROVAL_REQUIRED: "BOT_CONNECTIONS_APPROVAL_REQUIRED",
  SONG_CONNECTIONS_AUTHENTICATION: "BOT_CONNECTIONS_AUTHENTICATION",
  SONG_CONNECTIONS_CHANGED: "BOT_CONNECTIONS_CHANGED",
  SONG_CONNECTIONS_CONFLICT: "BOT_CONNECTIONS_CONFLICT",
  SONG_CONNECTIONS_DELEGATION_UNAVAILABLE: "BOT_CONNECTIONS_DELEGATION_UNAVAILABLE",
  SONG_CONNECTIONS_DENIED: "BOT_CONNECTIONS_DENIED",
  SONG_CONNECTIONS_EXPIRED: "BOT_CONNECTIONS_EXPIRED",
  SONG_CONNECTIONS_GATEWAY_UNAVAILABLE: "BOT_CONNECTIONS_GATEWAY_UNAVAILABLE",
  SONG_CONNECTIONS_INVALID: "BOT_CONNECTIONS_INVALID",
  SONG_CONNECTIONS_LIMIT: "BOT_CONNECTIONS_LIMIT",
  SONG_CONNECTIONS_PROVIDER_UNSUPPORTED: "BOT_CONNECTIONS_PROVIDER_UNSUPPORTED",
  SONG_CONNECTIONS_RETIRED: "BOT_CONNECTIONS_RETIRED",
  SONG_CONNECTIONS_UNAVAILABLE: "BOT_CONNECTIONS_UNAVAILABLE",
  SONG_CONNECTIONS_UNKNOWN: "BOT_CONNECTIONS_UNKNOWN",
  SONG_CONNECTIONS_UNSUPPORTED: "BOT_CONNECTIONS_UNSUPPORTED",
  SONG_CREATION_ARCHIVE_FAILED: "BOT_CREATION_ARCHIVE_FAILED",
  SONG_CREATION_CONFLICT: "BOT_CREATION_CONFLICT",
  SONG_CREATION_DENIED: "BOT_CREATION_DENIED",
  SONG_CREATION_NOT_ENROLLED: "BOT_CREATION_NOT_ENROLLED",
  SONG_CREATION_UNAVAILABLE: "BOT_CREATION_UNAVAILABLE",
  SONG_GENERATIVE_RESULT_INVALID: "BOT_GENERATIVE_RESULT_INVALID",
  SONG_KNOWLEDGE: "BOT_KNOWLEDGE",
  SONG_KNOWLEDGE_CANCELLED: "BOT_KNOWLEDGE_CANCELLED",
  SONG_KNOWLEDGE_CONFLICT: "BOT_KNOWLEDGE_CONFLICT",
  SONG_KNOWLEDGE_DENIED: "BOT_KNOWLEDGE_DENIED",
  SONG_KNOWLEDGE_ENROLLMENT_UNAVAILABLE: "BOT_KNOWLEDGE_ENROLLMENT_UNAVAILABLE",
  SONG_KNOWLEDGE_INVALID: "BOT_KNOWLEDGE_INVALID",
  SONG_KNOWLEDGE_LIMIT: "BOT_KNOWLEDGE_LIMIT",
  SONG_KNOWLEDGE_NOT_ENROLLED: "BOT_KNOWLEDGE_NOT_ENROLLED",
  SONG_KNOWLEDGE_NOT_FOUND: "BOT_KNOWLEDGE_NOT_FOUND",
  SONG_KNOWLEDGE_RETIRED: "BOT_KNOWLEDGE_RETIRED",
  SONG_KNOWLEDGE_REVIEW_CHANGED: "BOT_KNOWLEDGE_REVIEW_CHANGED",
  SONG_KNOWLEDGE_SKILLS_UNAVAILABLE: "BOT_KNOWLEDGE_SKILLS_UNAVAILABLE",
  SONG_KNOWLEDGE_UNAVAILABLE: "BOT_KNOWLEDGE_UNAVAILABLE",
  SONG_LEARNING: "BOT_LEARNING",
  SONG_LEARNING_CANCELLED: "BOT_LEARNING_CANCELLED",
  SONG_LEARNING_CONFLICT: "BOT_LEARNING_CONFLICT",
  SONG_LEARNING_DENIED: "BOT_LEARNING_DENIED",
  SONG_LEARNING_INVALID: "BOT_LEARNING_INVALID",
  SONG_LEARNING_LIMIT: "BOT_LEARNING_LIMIT",
  SONG_LEARNING_NOT_FOUND: "BOT_LEARNING_NOT_FOUND",
  SONG_LEARNING_REVIEW_CHANGED: "BOT_LEARNING_REVIEW_CHANGED",
  SONG_LEARNING_STALE_SNAPSHOT: "BOT_LEARNING_STALE_SNAPSHOT",
  SONG_LEARNING_UNAVAILABLE: "BOT_LEARNING_UNAVAILABLE",
  SONG_LIVE: "BOT_LIVE",
  SONG_LIVE_AUDIT_UNAVAILABLE: "BOT_LIVE_AUDIT_UNAVAILABLE",
  SONG_LIVE_DENIED: "BOT_LIVE_DENIED",
  SONG_LIVE_FRAME_NOT_STORED: "BOT_LIVE_FRAME_NOT_STORED",
  SONG_LIVE_HELD_BY_OTHER: "BOT_LIVE_HELD_BY_OTHER",
  SONG_LIVE_HUMAN_HAS_CONTROL: "BOT_LIVE_HUMAN_HAS_CONTROL",
  SONG_LIVE_INVALID: "BOT_LIVE_INVALID",
  SONG_LIVE_NOT_HOLDER: "BOT_LIVE_NOT_HOLDER",
  SONG_LIVE_OTHER_WORKSPACE: "BOT_LIVE_OTHER_WORKSPACE",
  SONG_LIVE_PAUSED: "BOT_LIVE_PAUSED",
  SONG_LIVE_RECORD_UNAVAILABLE: "BOT_LIVE_RECORD_UNAVAILABLE",
  SONG_LIVE_RECOVERY_REQUIRED: "BOT_LIVE_RECOVERY_REQUIRED",
  SONG_LIVE_REVOKED: "BOT_LIVE_REVOKED",
  SONG_LIVE_SNAPSHOT_REQUIRED: "BOT_LIVE_SNAPSHOT_REQUIRED",
  SONG_LIVE_UNAVAILABLE: "BOT_LIVE_UNAVAILABLE",
  SONG_MEMORY_SOURCE: "BOT_MEMORY_SOURCE",
  SONG_MEMORY_SOURCE_DENIED: "BOT_MEMORY_SOURCE_DENIED",
  SONG_MEMORY_SOURCE_INVALID: "BOT_MEMORY_SOURCE_INVALID",
  SONG_MEMORY_SOURCE_LIMIT: "BOT_MEMORY_SOURCE_LIMIT",
  SONG_MEMORY_SOURCE_NOT_ELIGIBLE: "BOT_MEMORY_SOURCE_NOT_ELIGIBLE",
  SONG_MEMORY_SOURCE_UNAVAILABLE: "BOT_MEMORY_SOURCE_UNAVAILABLE",
  SONG_OWNER_APPROVAL: "BOT_OWNER_APPROVAL",
  SONG_OWNER_APPROVAL_UNAVAILABLE: "BOT_OWNER_APPROVAL_UNAVAILABLE",
  SONG_PAGES_CANCELLED: "BOT_PAGES_CANCELLED",
  SONG_PAGES_CONFLICT: "BOT_PAGES_CONFLICT",
  SONG_PAGES_DENIED: "BOT_PAGES_DENIED",
  SONG_PAGES_EMPTY_HISTORY: "BOT_PAGES_EMPTY_HISTORY",
  SONG_PAGES_FOLLOW_FAILED: "BOT_PAGES_FOLLOW_FAILED",
  SONG_PAGES_INVALID: "BOT_PAGES_INVALID",
  SONG_PAGES_LIMIT: "BOT_PAGES_LIMIT",
  SONG_PAGES_NOT_FOUND: "BOT_PAGES_NOT_FOUND",
  SONG_PAGES_REVIEW_CHANGED: "BOT_PAGES_REVIEW_CHANGED",
  SONG_PAGES_REVIEW_TIMEOUT: "BOT_PAGES_REVIEW_TIMEOUT",
  SONG_PAGES_REVOKE_FAILED: "BOT_PAGES_REVOKE_FAILED",
  SONG_PAGES_SPACE_ELSEWHERE: "BOT_PAGES_SPACE_ELSEWHERE",
  SONG_PAGES_SPACE_NOT_LINKED: "BOT_PAGES_SPACE_NOT_LINKED",
  SONG_PAGES_UNAVAILABLE: "BOT_PAGES_UNAVAILABLE",
  SONG_PETS: "BOT_PETS",
  SONG_PETS_DENIED: "BOT_PETS_DENIED",
  SONG_PETS_INVALID: "BOT_PETS_INVALID",
  SONG_PETS_LIMIT: "BOT_PETS_LIMIT",
  SONG_PETS_NOT_FOUND: "BOT_PETS_NOT_FOUND",
  SONG_PETS_UNAVAILABLE: "BOT_PETS_UNAVAILABLE",
  SONG_PROVIDER_USAGE_HELD: "BOT_PROVIDER_USAGE_HELD",
  SONG_PUBLISHED_BOTS_LIMIT: "BOT_PUBLISHED_BOTS_LIMIT",
  SONG_PUBLISHED_BOTS_UNAVAILABLE: "BOT_PUBLISHED_BOTS_UNAVAILABLE",
  SONG_RESEARCH: "BOT_RESEARCH",
  SONG_RESEARCH_BUSY: "BOT_RESEARCH_BUSY",
  SONG_RESEARCH_CANCELLED: "BOT_RESEARCH_CANCELLED",
  SONG_RESEARCH_CHANGED: "BOT_RESEARCH_CHANGED",
  SONG_RESEARCH_DENIED: "BOT_RESEARCH_DENIED",
  SONG_RESEARCH_EMPTY_SOURCE: "BOT_RESEARCH_EMPTY_SOURCE",
  SONG_RESEARCH_GROUNDING_INVALID: "BOT_RESEARCH_GROUNDING_INVALID",
  SONG_RESEARCH_INVALID: "BOT_RESEARCH_INVALID",
  SONG_RESEARCH_INVALID_URL: "BOT_RESEARCH_INVALID_URL",
  SONG_RESEARCH_LIMIT: "BOT_RESEARCH_LIMIT",
  SONG_RESEARCH_MEMORY_DENIED: "BOT_RESEARCH_MEMORY_DENIED",
  SONG_RESEARCH_MODEL_UNAVAILABLE: "BOT_RESEARCH_MODEL_UNAVAILABLE",
  SONG_RESEARCH_NETWORK_DENIED: "BOT_RESEARCH_NETWORK_DENIED",
  SONG_RESEARCH_NO_SOURCES: "BOT_RESEARCH_NO_SOURCES",
  SONG_RESEARCH_RUN_ALREADY_USED: "BOT_RESEARCH_RUN_ALREADY_USED",
  SONG_RESEARCH_SEARCH_UNAVAILABLE: "BOT_RESEARCH_SEARCH_UNAVAILABLE",
  SONG_RESEARCH_SOURCE_FAILED: "BOT_RESEARCH_SOURCE_FAILED",
  SONG_RESEARCH_UNAVAILABLE: "BOT_RESEARCH_UNAVAILABLE",
  SONG_RESEARCH_UNSUPPORTED_CONTENT: "BOT_RESEARCH_UNSUPPORTED_CONTENT",
  SONG_RESPONSIBILITY: "BOT_RESPONSIBILITY",
  SONG_RESPONSIBILITY_CONFLICT: "BOT_RESPONSIBILITY_CONFLICT",
  SONG_RESPONSIBILITY_DEFERRED: "BOT_RESPONSIBILITY_DEFERRED",
  SONG_RESPONSIBILITY_DENIED: "BOT_RESPONSIBILITY_DENIED",
  SONG_RESPONSIBILITY_INVALID: "BOT_RESPONSIBILITY_INVALID",
  SONG_RESPONSIBILITY_LIMIT: "BOT_RESPONSIBILITY_LIMIT",
  SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE: "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
  SONG_RESPONSIBILITY_RECOVERY_UNAVAILABLE: "BOT_RESPONSIBILITY_RECOVERY_UNAVAILABLE",
  SONG_RESPONSIBILITY_RETIRED: "BOT_RESPONSIBILITY_RETIRED",
  SONG_RESPONSIBILITY_STALE: "BOT_RESPONSIBILITY_STALE",
  SONG_RESPONSIBILITY_UNAVAILABLE: "BOT_RESPONSIBILITY_UNAVAILABLE",
  SONG_RESPONSIBILITY_UNKNOWN: "BOT_RESPONSIBILITY_UNKNOWN",
  SONG_RESPONSIBILITY_UNSUPPORTED: "BOT_RESPONSIBILITY_UNSUPPORTED",
  SONG_ROOM_TRANSCRIPT: "BOT_ROOM_TRANSCRIPT",
  SONG_ROOM_TRANSCRIPT_UNAVAILABLE: "BOT_ROOM_TRANSCRIPT_UNAVAILABLE",
  SONG_RUNTIME: "BOT_RUNTIME",
  SONG_RUNTIME_CANCELLED: "BOT_RUNTIME_CANCELLED",
  SONG_RUNTIME_CONFLICT: "BOT_RUNTIME_CONFLICT",
  SONG_RUNTIME_DENIED: "BOT_RUNTIME_DENIED",
  SONG_RUNTIME_INVALID: "BOT_RUNTIME_INVALID",
  SONG_RUNTIME_LIMIT: "BOT_RUNTIME_LIMIT",
  SONG_RUNTIME_PAUSED: "BOT_RUNTIME_PAUSED",
  SONG_RUNTIME_STOP_FAILED: "BOT_RUNTIME_STOP_FAILED",
  SONG_RUNTIME_UNAVAILABLE: "BOT_RUNTIME_UNAVAILABLE",
  SONG_RUN_AUDIT: "BOT_RUN_AUDIT",
  SONG_RUN_AUDIT_DENIED: "BOT_RUN_AUDIT_DENIED",
  SONG_RUN_AUDIT_INVALID: "BOT_RUN_AUDIT_INVALID",
  SONG_RUN_AUDIT_UNAVAILABLE: "BOT_RUN_AUDIT_UNAVAILABLE",
  SONG_RUN_REFLECTION: "BOT_RUN_REFLECTION",
  SONG_RUN_REFLECTION_DENIED: "BOT_RUN_REFLECTION_DENIED",
  SONG_RUN_REFLECTION_INVALID: "BOT_RUN_REFLECTION_INVALID",
  SONG_RUN_REFLECTION_LEDGER_CORRUPT: "BOT_RUN_REFLECTION_LEDGER_CORRUPT",
  SONG_RUN_REFLECTION_LEDGER_TOO_LARGE: "BOT_RUN_REFLECTION_LEDGER_TOO_LARGE",
  SONG_RUN_REFLECTION_MOUNT_FAULT: "BOT_RUN_REFLECTION_MOUNT_FAULT",
  SONG_RUN_REFLECTION_SKIP_INITIATOR_MEMORY: "BOT_RUN_REFLECTION_SKIP_INITIATOR_MEMORY",
  SONG_RUN_REFLECTION_SKIP_INITIATOR_UNKNOWN: "BOT_RUN_REFLECTION_SKIP_INITIATOR_UNKNOWN",
  SONG_RUN_REFLECTION_TURN_NOT_STARTED: "BOT_RUN_REFLECTION_TURN_NOT_STARTED",
  SONG_RUN_REFLECTION_UNAVAILABLE: "BOT_RUN_REFLECTION_UNAVAILABLE",
  SONG_RUN_SCHEDULE_UNAVAILABLE: "BOT_RUN_SCHEDULE_UNAVAILABLE",
  SONG_SLACK_TOOLS: "BOT_SLACK_TOOLS",
  SONG_SLACK_TOOLS_CANCELLED: "BOT_SLACK_TOOLS_CANCELLED",
  SONG_SLACK_TOOLS_CLEANUP_FAILED: "BOT_SLACK_TOOLS_CLEANUP_FAILED",
  SONG_SLACK_TOOLS_DENIED: "BOT_SLACK_TOOLS_DENIED",
  SONG_SLACK_TOOLS_GATEWAY_UNAVAILABLE: "BOT_SLACK_TOOLS_GATEWAY_UNAVAILABLE",
  SONG_SLACK_TOOLS_INVALID: "BOT_SLACK_TOOLS_INVALID",
  SONG_SLACK_TOOLS_MODEL_UNAVAILABLE: "BOT_SLACK_TOOLS_MODEL_UNAVAILABLE",
  SONG_SLACK_TOOLS_RETIRED: "BOT_SLACK_TOOLS_RETIRED",
  SONG_SLACK_TOOLS_REVOKED: "BOT_SLACK_TOOLS_REVOKED",
  SONG_SLACK_TOOLS_SPACE_DENIED: "BOT_SLACK_TOOLS_SPACE_DENIED",
  SONG_SLACK_TOOLS_STOP_FAILED: "BOT_SLACK_TOOLS_STOP_FAILED",
  SONG_SLACK_TOOLS_UNAVAILABLE: "BOT_SLACK_TOOLS_UNAVAILABLE",
  SONG_SPECIALISTS: "BOT_SPECIALISTS",
  SONG_SPECIALISTS_CONFLICT: "BOT_SPECIALISTS_CONFLICT",
  SONG_SPECIALISTS_DENIED: "BOT_SPECIALISTS_DENIED",
  SONG_SPECIALISTS_INVALID: "BOT_SPECIALISTS_INVALID",
  SONG_SPECIALISTS_LIMIT: "BOT_SPECIALISTS_LIMIT",
  SONG_SPECIALISTS_UNAVAILABLE: "BOT_SPECIALISTS_UNAVAILABLE",
  SONG_TEACH_DELETE_FAILED: "BOT_TEACH_DELETE_FAILED",
  SONG_TEACH_DENIED: "BOT_TEACH_DENIED",
  SONG_TEACH_DRAFT_NOT_FOUND: "BOT_TEACH_DRAFT_NOT_FOUND",
  SONG_TEACH_LIMIT: "BOT_TEACH_LIMIT",
  SONG_TEACH_NOT_HOLDER: "BOT_TEACH_NOT_HOLDER",
  SONG_TEACH_REDACTION_FAILED: "BOT_TEACH_REDACTION_FAILED",
  SONG_TEACH_STORAGE_UNAVAILABLE: "BOT_TEACH_STORAGE_UNAVAILABLE",
  SONG_TEACH_UNSUPPORTED_HOST: "BOT_TEACH_UNSUPPORTED_HOST",
  SONG_TRACKING: "BOT_TRACKING",
  SONG_TRACKING_BUSY: "BOT_TRACKING_BUSY",
  SONG_TRACKING_DENIED: "BOT_TRACKING_DENIED",
  SONG_TRACKING_INVALID: "BOT_TRACKING_INVALID",
  SONG_TRACKING_LIMIT: "BOT_TRACKING_LIMIT",
  SONG_TRACKING_NOT_FOUND: "BOT_TRACKING_NOT_FOUND",
  SONG_TRACKING_UNAVAILABLE: "BOT_TRACKING_UNAVAILABLE",
  SONG_WORKFLOWS_CONFLICT: "BOT_WORKFLOWS_CONFLICT",
  SONG_WORKFLOWS_CREATION_IN_FLIGHT: "BOT_WORKFLOWS_CREATION_IN_FLIGHT",
  SONG_WORKFLOWS_DENIED: "BOT_WORKFLOWS_DENIED",
  SONG_WORKFLOWS_INVALID: "BOT_WORKFLOWS_INVALID",
  SONG_WORKFLOWS_LIMIT: "BOT_WORKFLOWS_LIMIT",
  SONG_WORKFLOWS_NOT_FOUND: "BOT_WORKFLOWS_NOT_FOUND",
  SONG_WORKFLOWS_RECOVERY_REQUIRED: "BOT_WORKFLOWS_RECOVERY_REQUIRED",
  SONG_WORKFLOWS_SLACK_CAPACITY: "BOT_WORKFLOWS_SLACK_CAPACITY",
  SONG_WORKFLOWS_SLACK_CREATION_SCOPE_CHANGED: "BOT_WORKFLOWS_SLACK_CREATION_SCOPE_CHANGED",
  SONG_WORKFLOWS_SLACK_CREATION_UNKNOWN: "BOT_WORKFLOWS_SLACK_CREATION_UNKNOWN",
  SONG_WORKFLOWS_SLACK_DENIED: "BOT_WORKFLOWS_SLACK_DENIED",
  SONG_WORKFLOWS_SLACK_GRANT_REQUIRED: "BOT_WORKFLOWS_SLACK_GRANT_REQUIRED",
  SONG_WORKFLOWS_SLACK_PAUSED: "BOT_WORKFLOWS_SLACK_PAUSED",
  SONG_WORKFLOWS_SLACK_RETIRED: "BOT_WORKFLOWS_SLACK_RETIRED",
  SONG_WORKFLOWS_SLACK_REVOKED: "BOT_WORKFLOWS_SLACK_REVOKED",
  SONG_WORKFLOWS_SLACK_TEXT_CHANNEL_REQUIRED: "BOT_WORKFLOWS_SLACK_TEXT_CHANNEL_REQUIRED",
  SONG_WORKFLOWS_SLACK_TEXT_PROFILE_REQUIRED: "BOT_WORKFLOWS_SLACK_TEXT_PROFILE_REQUIRED",
  SONG_WORKFLOWS_SLACK_THREAD_CHANGED: "BOT_WORKFLOWS_SLACK_THREAD_CHANGED",
  SONG_WORKFLOWS_UNAVAILABLE: "BOT_WORKFLOWS_UNAVAILABLE",
  SONG_WORKFLOW_DENIED: "BOT_WORKFLOW_DENIED",
  SONG_WORKFLOW_UNAVAILABLE: "BOT_WORKFLOW_UNAVAILABLE",
};

/** COMPAT(botsWireNames): families of error codes built from a prefix and a reason. */
export const LEGACY_CODE_PREFIXES: Readonly<Record<string, string>> = {
  SONG_CHORDS_MEMORY_: "BOT_CHORDS_MEMORY_",
  SONG_COMPUTER_: "BOT_COMPUTER_",
  SONG_CONNECTIONS_: "BOT_CONNECTIONS_",
  SONG_KNOWLEDGE_: "BOT_KNOWLEDGE_",
  SONG_LEARNING_: "BOT_LEARNING_",
  SONG_LIVE_: "BOT_LIVE_",
  SONG_PETS_: "BOT_PETS_",
  SONG_RESEARCH_: "BOT_RESEARCH_",
  SONG_ROOM_TRANSCRIPT_: "BOT_ROOM_TRANSCRIPT_",
  SONG_RUNTIME_: "BOT_RUNTIME_",
  SONG_RUN_REFLECTION_SKIP_: "BOT_RUN_REFLECTION_SKIP_",
  SONG_SCHEDULE_: "BOT_SCHEDULE_",
  SONG_SLACK_TOOLS_: "BOT_SLACK_TOOLS_",
  SONG_TEACH_: "BOT_TEACH_",
  SONG_WORKFLOWS_: "BOT_WORKFLOWS_",
};

/** COMPAT(botsWireNames): client capability ids of 0.2.3 and earlier. */
export const LEGACY_CAPABILITY_IDS: Readonly<Record<string, string>> = {
  song_approval_answers_v1: "bot_approval_answers_v1",
  song_connections_v2: "bot_connections_v2",
  song_host_browser_v1: "bot_host_browser_v1",
  song_pet_library_v1: "bot_pet_library_v1",
  song_pets_changed_v1: "bot_pets_changed_v1",
  song_responsibilities_v1: "bot_responsibilities_v1",
  song_runtime_call_ended_v1: "bot_runtime_call_ended_v1",
  song_source_rules_v1: "bot_source_rules_v1",
  song_teach_drafts_v1: "bot_teach_drafts_v1",
  song_teach_recorder_v1: "bot_teach_recorder_v1",
};

/** COMPAT(botsWireNames): `server_info.features` keys of 0.2.3 and earlier. */
export const LEGACY_FEATURE_KEYS: Readonly<Record<string, string>> = {
  songAccountSpecialists: "botAccountSpecialists",
  songApprovalAnswers: "botApprovalAnswers",
  songBotAccess: "botAccess",
  songBotCheckpoints: "botCheckpoints",
  songBotCurator: "botCurator",
  songBotImport: "botImport",
  songBotIsolation: "botIsolation",
  songBotLook: "botLook",
  songBotSync: "botSync",
  songChatCreation: "botChatCreation",
  songChordsMemory: "botChordsMemory",
  songComputerActions: "botComputerActions",
  songComputerAutoReview: "botComputerAutoReview",
  songConnections: "botConnections",
  songConnectionsV2: "botConnectionsV2",
  songCreation: "botCreation",
  songHostBrowser: "botHostBrowser",
  songKnowledge: "botKnowledge",
  songLearning: "botLearning",
  songLiveBrowser: "botLiveBrowser",
  songLiveBrowserHelpCancel: "botLiveBrowserHelpCancel",
  songOwnerApprovals: "botOwnerApprovals",
  songPages: "botPages",
  songPetLibrary: "botPetLibrary",
  songPetsChanged: "botPetsChanged",
  songResearch: "botResearch",
  songResponsibilities: "botResponsibilities",
  songRoomTranscript: "botRoomTranscript",
  songRunAudit: "botRunAudit",
  songRunRecall: "botRunRecall",
  songRunReflection: "botRunReflection",
  songRuntime: "botRuntime",
  songRuntimeCallEnded: "botRuntimeCallEnded",
  songSlackTools: "botSlackTools",
  songSourceRules: "botSourceRules",
  songSpecialists: "botSpecialists",
  songTeachDrafts: "botTeachDrafts",
  songTeachRecorder: "botTeachRecorder",
  songTracking: "botTracking",
  songWorkflows: "botWorkflows",
};

/**
 * COMPAT(botToolNames): added in v0.1.11, remove after 2027-05-07. The former agent tools became
 * Bots tools. Saved prompts, older apps and older skill text still name the old tools, so a call by
 * an old name resolves to its new tool. The old names are never listed.
 */
export const LEGACY_BOT_TOOL_NAMES: Readonly<Record<string, string>> = {
  create_song_agent: "create_bot",
  list_song_agents: "list_bots",
  list_chords_bots: "list_bot_assignments",
  assign_chords_bot: "assign_bot",
  remove_chords_bot: "remove_bot",
  handoff_to_chords_bot: "handoff_to_bot",
  search_chords_history: "search_bot_history",
  manage_chords_project: "manage_bots_project",
  manage_chords_space: "manage_bots_space",
  get_chords_runtime: "get_bots_runtime",
  set_chords_runtime_paused: "set_bots_runtime_paused",
  get_chords_approval: "get_bots_approval",
  get_chords_computer: "get_bot_computer",
  set_chords_computer_grant: "set_bot_computer_grant",
  read_song_knowledge: "read_bot_knowledge",
  recall_song_memories: "recall_bot_memories",
  record_song_research: "record_bot_research",
  read_song_research: "read_bot_research",
  search_song_public_sources: "search_bot_public_sources",
  read_song_public_sources: "read_bot_public_sources",
  propose_song_learning: "propose_bot_learning",
  read_song_learning_evidence: "read_bot_learning_evidence",
  list_song_connections: "list_bot_connections",
  list_song_connection_tools: "list_bot_connection_tools",
  describe_song_connection_tool: "describe_bot_connection_tool",
  prepare_song_connection_action: "prepare_bot_connection_action",
  prepare_song_connection_resource: "prepare_bot_connection_resource",
  get_song_connection_action: "get_bot_connection_action",
  run_song_connection_action: "run_bot_connection_action",
  create_song_responsibility: "create_bot_responsibility",
  list_song_responsibilities: "list_bot_responsibilities",
  report_song_responsibility: "report_bot_responsibility",
  check_song_responsibility_sources: "check_bot_responsibility_sources",
  schedule_song_responsibility_wake: "schedule_bot_responsibility_wake",
  get_song_monitor_effect_state: "get_bot_monitor_effect_state",
  // The browser actions of a Bot, named before the Bots rename.
  music_browser_navigate: "bot_browser_navigate",
  music_browser_read: "bot_browser_read",
  music_browser_snapshot: "bot_browser_snapshot",
  music_browser_screenshot: "bot_browser_screenshot",
  music_browser_click: "bot_browser_click",
  music_browser_type: "bot_browser_type",
  music_browser_key: "bot_browser_key",
  music_browser_scroll: "bot_browser_scroll",
};

/** The name a Bots tool had before the rename, or undefined for a tool that never had one. */
export function formerBotToolName(current: string): string | undefined {
  for (const [former, now] of Object.entries(LEGACY_BOT_TOOL_NAMES)) {
    if (now === current) return former;
  }
  return undefined;
}

const CURRENT_TYPE_NAMES = invert(LEGACY_TYPE_NAMES);
const CURRENT_CODE_NAMES = invert(LEGACY_CODE_NAMES);
const CURRENT_CAPABILITY_IDS = invert(LEGACY_CAPABILITY_IDS);
const CURRENT_FEATURE_KEYS = invert(LEGACY_FEATURE_KEYS);
const CURRENT_CODE_PREFIXES = invert(LEGACY_CODE_PREFIXES);

function invert(table: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [legacy, current] of Object.entries(table)) out[current] = legacy;
  return out;
}

const CODE_PREFIX = /^[A-Z][A-Z0-9_]{5,}/;

interface Direction {
  names: Readonly<Record<string, string>>;
  codes: Readonly<Record<string, string>>;
  prefixes: Readonly<Record<string, string>>;
  capabilities: Readonly<Record<string, string>>;
  featureKeys: Readonly<Record<string, string>>;
  /** Field that carries the Bot creation intent on `create_agent_request`. */
  createField: [from: string, to: string];
}

const TO_CURRENT: Direction = {
  names: LEGACY_TYPE_NAMES,
  codes: LEGACY_CODE_NAMES,
  prefixes: LEGACY_CODE_PREFIXES,
  capabilities: LEGACY_CAPABILITY_IDS,
  featureKeys: LEGACY_FEATURE_KEYS,
  createField: ["song", "bot"],
};
const TO_LEGACY: Direction = {
  names: CURRENT_TYPE_NAMES,
  codes: CURRENT_CODE_NAMES,
  prefixes: CURRENT_CODE_PREFIXES,
  capabilities: CURRENT_CAPABILITY_IDS,
  featureKeys: CURRENT_FEATURE_KEYS,
  createField: ["bot", "song"],
};

/** Requests whose top-level `bot` field carries the Bot creation intent (`song` on 0.2.3). */
const CREATION_INTENT_HOSTS: ReadonlySet<string> = new Set([
  "create_agent_request",
  "agent.create.request",
  "agent.orchestrate.request",
]);

function renameField(
  record: Record<string, unknown>,
  [from, to]: [from: string, to: string],
): Record<string, unknown> {
  if (!(from in record)) return record;
  const { [from]: intent, ...rest } = record;
  return { ...rest, [to]: intent };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapString(value: string, dir: Direction): string {
  const direct = dir.names[value] ?? dir.codes[value];
  if (direct !== undefined) return direct;
  const prefix = CODE_PREFIX.exec(value)?.[0];
  if (prefix === undefined) return value;
  // An error message may lead with its code ("CODE: detail"); only a leading code is rewritten.
  const rest = value.slice(prefix.length);
  if (rest !== "" && !/^[:\s]/.test(rest)) return value;
  const code = dir.codes[prefix];
  if (code !== undefined) return code + rest;
  for (const [from, to] of Object.entries(dir.prefixes)) {
    if (prefix.startsWith(from)) return to + prefix.slice(from.length) + rest;
  }
  return value;
}

function mapKeys(
  record: Record<string, unknown>,
  table: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) out[table[key] ?? key] = value;
  return out;
}

function mapDeep(value: unknown, dir: Direction): unknown {
  if (typeof value === "string") return mapString(value, dir);
  if (Array.isArray(value)) return value.map((item) => mapDeep(item, dir));
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = mapDeep(item, dir);
  return out;
}

function touchesBots(type: unknown): boolean {
  return typeof type === "string" && (type in LEGACY_TYPE_NAMES || type in CURRENT_TYPE_NAMES);
}

function translate(message: unknown, dir: Direction): unknown {
  if (!isRecord(message)) return message;
  const type = message.type;
  if (type === "session" && isRecord(message.message)) {
    const inner = translate(message.message, dir);
    return inner === message.message ? message : { ...message, message: inner };
  }
  if (typeof type === "string" && CREATION_INTENT_HOSTS.has(type)) {
    return renameField(message, dir.createField);
  }
  if (type === "workspace.create.request" && isRecord(message.agent)) {
    return { ...message, agent: renameField(message.agent, dir.createField) };
  }
  if (type === "hello" && isRecord(message.capabilities)) {
    return { ...message, capabilities: mapKeys(message.capabilities, dir.capabilities) };
  }
  if (type === "status" && isRecord(message.payload) && isRecord(message.payload.features)) {
    return {
      ...message,
      payload: { ...message.payload, features: mapKeys(message.payload.features, dir.featureKeys) },
    };
  }
  if (!touchesBots(type)) return message;
  return mapDeep(message, dir);
}

/** Rewrites a message from a peer that still uses the 0.2.3 names to the current names. */
export function botsWireToCurrent<T>(message: T): T {
  return translate(message, TO_CURRENT) as T;
}

/** Rewrites a message to the 0.2.3 names for a peer that does not advertise `botsWireNames`. */
export function botsWireToLegacy<T>(message: T): T {
  return translate(message, TO_LEGACY) as T;
}

/** Rewrites an advertised capability id from an older peer to its current id. */
export function currentCapabilityId(id: string): string {
  return LEGACY_CAPABILITY_IDS[id] ?? id;
}

/** The legacy spelling of a current capability id, when one existed. */
export function legacyCapabilityId(id: string): string | undefined {
  return CURRENT_CAPABILITY_IDS[id];
}

/** Every legacy name, for tests that prove each one still has a current counterpart. */
export const LEGACY_BOTS_WIRE_TABLES = {
  types: LEGACY_TYPE_NAMES,
  codes: LEGACY_CODE_NAMES,
  codePrefixes: LEGACY_CODE_PREFIXES,
  capabilities: LEGACY_CAPABILITY_IDS,
  featureKeys: LEGACY_FEATURE_KEYS,
} as const;

/** Adds each current capability id's 0.2.3 spelling, so a 0.2.3 host still sees what a client supports. */
export function withLegacyCapabilityIds<T extends Record<string, unknown>>(capabilities: T): T {
  const out: Record<string, unknown> = { ...capabilities };
  for (const [id, enabled] of Object.entries(capabilities)) {
    const legacy = CURRENT_CAPABILITY_IDS[id];
    if (legacy !== undefined) out[legacy] = enabled;
  }
  return out as T;
}

function mapEverything(value: unknown, dir: Direction): unknown {
  if (typeof value === "string") {
    return dir.capabilities[value] ?? dir.featureKeys[value] ?? mapString(value, dir);
  }
  if (Array.isArray(value)) return value.map((item) => mapEverything(item, dir));
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[dir.capabilities[key] ?? dir.featureKeys[key] ?? key] = mapEverything(item, dir);
  }
  return out;
}

/**
 * Rewrites every name in a JSON value, including schema documents and fixtures: unlike the message
 * functions above it does not look at `type` first. Used by the compatibility tests to compare a
 * 0.2.3 schema with the current one in the same spelling.
 */
export function botsWireNamesDeep<T>(value: T, spelling: "current" | "legacy"): T {
  return mapEverything(value, spelling === "current" ? TO_CURRENT : TO_LEGACY) as T;
}

/**
 * COMPAT(botsWireNames): saved timelines and older hosts name the browser actions of a Bot with the
 * former prefix. Patterns that recognise a browser tool call match either spelling.
 */
export const BOT_BROWSER_TOOL_NAME_PATTERN = "(?:bot_browser|music_browser)";

/** The former prefix of a Bot browser tool, which agent catalogs still resolve (see the tool table). */
export const LEGACY_BOT_BROWSER_TOOL_PREFIX = "music_browser_";

/**
 * COMPAT(botsStorageNames): identifiers that 0.2.3 persisted or exchanged and that cannot be
 * rewritten per peer, so they keep their spelling. Each is used through its constant.
 */

/** Prefix of the schedule and update ids of a Bot responsibility. 0.2.3 hosts guard schedules by it. */
export const RESPONSIBILITY_ID_PREFIX = "song-responsibility-";

/** Prefix of a chat id the app imported from an agent label; saved chat lists carry it. */
export const IMPORTED_CHAT_ID_PREFIX = "host-song-";

/** Domain separator of the connection source snapshot digest; stored digests were made with it. */
export const SOURCE_SNAPSHOT_HASH_DOMAIN = "amble-song-source-snapshot-v1\0";

/** The directory of Bots data under the host home that 0.2.3 wrote; read once, see the migration. */
export const LEGACY_BOTS_DATA_DIRECTORY = "song";

/** Pet character ids saved in Bot documents on every device; the art set keeps its original ids. */
export const PERSISTED_PET_CHARACTER_IDS = [
  "music-rose",
  "music-teal",
  "music-butter",
  "music-lilac",
  "music-coral",
  "music-sky",
  "music-slate",
  "music-lime",
] as const;

/**
 * Device storage key bases renamed in 0.2.4 (current base: the base 0.2.3 wrote under
 * `amble-<base>` and 0.1.11 under `amble-<base>`).
 */
export const PREVIOUS_STORAGE_KEY_BASES: Readonly<Record<string, string>> = {
  "bot-creation-receipt-v1": "song-creation-receipt-v1",
  "bot-draft-context-v1": "song-draft-context-v1",
  "bot-draft-ordinary-v1": "song-draft-ordinary-v1",
  "bot-draft-policy-v1": "song-draft-policy-v1",
  "bot-host-sync-v1": "music-host-sync-v1",
  "bot-prepared-draft-v1": "song-prepared-draft-v1",
  "bot-responsibility-draft-v1": "song-responsibility-draft-v1",
  "bot-runtime-v1": "song-runtime-v1",
  "bot-send-review-v1": "song-send-review-v1",
};
