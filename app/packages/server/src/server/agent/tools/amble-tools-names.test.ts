import { expect, test } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createAmbleToolCatalog, type AmbleToolHostDependencies } from "./amble-tools.js";

/**
 * Locks the full agent and top-level tool-name lists. Amble tools are appended by feature
 * modules behind the catalog's registration hook; a rename or an accidental removal must
 * show up here as a diff.
 */
function options(extra: Partial<AmbleToolHostDependencies> = {}) {
  return {
    agentManager: {
      getAgent: () => ({ id: "agent", workspaceId: "workspace", labels: {} }),
      getPluginTools: () => [],
    },
    agentStorage: {},
    providerSnapshotManager: {},
    logger: createTestLogger(),
    ...extra,
  } as unknown as AmbleToolHostDependencies;
}

test("agent tools cannot write host orchestration permissions", async () => {
  const catalog = createAmbleToolCatalog(options({ callerAgentId: "agent" }));
  for (const tool of ["set_daemon_config", "patch_daemon_config", "reload_daemon_config"]) {
    expect(catalog.tools.has(tool)).toBe(false);
  }
});

const AGENT_TOOL_NAMES = [
  "app_build_status",
  "archive_agent",
  "archive_workspace",
  "cancel_agent",
  "capture_terminal",
  "create_agent",
  "create_agents",
  "create_heartbeat",
  "create_schedule",
  "create_terminal",
  "create_workspace",
  "delete_heartbeat",
  "delete_schedule",
  "explain_terminal_activity",
  "get_agent_activity",
  "get_agent_status",
  "get_capabilities",
  "get_multitask_teams",
  "get_orchestration",
  "get_usage_status",
  "inspect_provider",
  "inspect_schedule",
  "inspect_workspace",
  "kill_agent",
  "kill_terminal",
  "list_agent_subscriptions",
  "list_agent_switch_targets",
  "list_agents",
  "list_hosts",
  "list_models",
  "list_pending_permissions",
  "list_profiles",
  "list_providers",
  "list_scheduled_messages",
  "list_schedules",
  "list_terminals",
  "list_workspace_scripts",
  "list_workspaces",
  "pause_schedule",
  "peer_audit_list",
  "peer_claim_acquire",
  "peer_claim_list",
  "peer_claim_release",
  "peer_claim_renew",
  "rename_workspace",
  "respond_to_permission",
  "resume_schedule",
  "run_schedule_once",
  "schedule_logs",
  "schedule_message",
  "send_agent_prompt",
  "send_terminal_keys",
  "set_agent_mode",
  "start_workspace_script",
  "stop_workspace_script",
  "subscribe_agent",
  "switch_agent_account",
  "unload_agent",
  "unsubscribe_agent",
  "update_agent",
  "update_schedule",
  // Adopted by default.
  "update_workspace",
];

const TOP_LEVEL_TOOL_NAMES = AGENT_TOOL_NAMES.filter(
  // Heartbeats target the calling agent's conversation; Amble scopes them to agents (v0.19).
  (name) =>
    ![
      "app_build_status",
      "create_agents",
      "get_multitask_teams",
      "create_heartbeat",
      "delete_heartbeat",
      // Subscriptions follow the calling agent's own conversation.
      "list_agent_subscriptions",
      "subscribe_agent",
      "unsubscribe_agent",
    ].includes(name),
);

test("the agent-scoped catalog exposes exactly its known tool names", () => {
  const catalog = createAmbleToolCatalog(options({ callerAgentId: "agent" }));
  expect([...catalog.tools.keys()].sort()).toEqual(AGENT_TOOL_NAMES);
});

test("the top-level catalog exposes exactly its known tool names", () => {
  const catalog = createAmbleToolCatalog(options());
  expect([...catalog.tools.keys()].sort()).toEqual(TOP_LEVEL_TOOL_NAMES);
});
