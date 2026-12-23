// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * One entry per Amble MCP tool: the timeline label, the context shown after it,
 * and how the expanded details lay out the call.
 *
 * Labels are fixed text so truncation never hides them. Actions read verb-first
 * ("Send message"); the context goes in the summary.
 */

type ToolInput = Readonly<Record<string, unknown>>;

/** `targetAgent` is the target agent's title when known, else its ID. */
export type PaseoToolContext = (
  input: ToolInput,
  targetAgent: string | undefined,
  output?: unknown,
) => unknown;

export interface PaseoToolDetailSpec {
  promptField?: string;
  inputOrder?: readonly string[];
  outputFields?: readonly string[];
}

export interface PaseoToolEntry {
  label: string;
  completedLabel: string;
  context?: PaseoToolContext;
  detail?: PaseoToolDetailSpec;
}

const WORKSPACE_FIELDS = [
  "title",
  "workspaceId",
  "projectId",
  "isolation",
  "path",
  "mode",
  "worktreeSlug",
  "branchName",
  "baseBranch",
  "branch",
  "prNumber",
  "forge",
  "metadata",
] as const;
const AGENT_FIELDS = [
  "title",
  "agentId",
  "provider",
  "workspaceId",
  "cwd",
  "sessionMode",
  "modeId",
  "background",
  "detached",
  "subscribe",
  "notifyOnFinish",
  "internal",
  "settings",
  "labels",
] as const;
const AUTOMATION_FIELDS = [
  "name",
  "id",
  "cron",
  "timezone",
  "provider",
  "cwd",
  "isolation",
  "archiveOnFinish",
  "maxRuns",
  "expiresIn",
  "clearExpires",
] as const;
const BROWSER_FIELDS = [
  "browserId",
  "url",
  "ref",
  "sourceRef",
  "targetRef",
  "value",
  "text",
  "key",
  "button",
  "doubleClick",
  "modifiers",
  "filePaths",
  "fullPage",
  "maxEntries",
  "timeoutMs",
  "deltaX",
  "deltaY",
  "width",
  "height",
  "function",
] as const;

const AUTOMATION_OUTPUT = ["id", "status", "nextRunAt", "expiresAt"] as const;

function field(...keys: string[]): PaseoToolContext {
  return (input) => keys.map((key) => input[key]).find(isPresent);
}

function targetAgent(): PaseoToolContext {
  return (_input, agent) => agent;
}

function fieldOrTargetAgent(key: string): PaseoToolContext {
  return (input, agent) => (isPresent(input[key]) ? input[key] : agent);
}

function workspaceContext(): PaseoToolContext {
  return (input) =>
    [input.title, input.branchName, input.branch, baseName(input.path)].find(isPresent);
}

function viewportContext(): PaseoToolContext {
  return (input) =>
    typeof input.width === "number" && typeof input.height === "number"
      ? `${input.width}×${input.height}`
      : undefined;
}

function readOnComputer(output: unknown, input: ToolInput): string | undefined {
  if (typeof output === "object" && output !== null && !Array.isArray(output)) {
    const record = output as Record<string, unknown>;
    const structured = record.structuredContent;
    if (typeof structured === "object" && structured !== null && !Array.isArray(structured)) {
      const onComputer = (structured as Record<string, unknown>).onComputer;
      if (typeof onComputer === "string" && onComputer.trim().length > 0) return onComputer.trim();
    }
    if (typeof record.onComputer === "string" && record.onComputer.trim().length > 0) {
      return record.onComputer.trim();
    }
  }
  return typeof input.computer === "string" && input.computer.trim().length > 0
    ? input.computer.trim()
    : undefined;
}

function workComputerContext(targetKey: string): PaseoToolContext {
  return (input, _agent, output) => {
    const computer = readOnComputer(output, input);
    const target = isPresent(input[targetKey]) ? String(input[targetKey]) : undefined;
    const prefix = computer ? `On ${computer}` : undefined;
    if (prefix && target) return `${prefix} · ${target}`;
    return prefix ?? target;
  };
}

function isPresent(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === "number";
}

function baseName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.split(/[\\/]/).findLast((segment) => segment.length > 0);
}

function browser(
  label: string,
  completedLabel: string,
  context?: PaseoToolContext,
): PaseoToolEntry {
  return {
    label,
    completedLabel,
    ...(context ? { context } : {}),
    detail: { inputOrder: BROWSER_FIELDS },
  };
}

export const PASEO_TOOL_CATALOG = {
  // Agents
  create_agent: {
    label: "Create agent",
    completedLabel: "Created agent",
    context: field("title", "initialPrompt"),
    detail: {
      promptField: "initialPrompt",
      inputOrder: AGENT_FIELDS,
      outputFields: ["agentId", "status", "detached", "subscribed", "currentModeId", "cwd"],
    },
  },
  send_agent_prompt: {
    label: "Send message",
    completedLabel: "Sent message",
    context: field("prompt"),
    detail: {
      promptField: "prompt",
      inputOrder: AGENT_FIELDS,
      outputFields: ["status", "subscribed", "lastMessage", "permission"],
    },
  },
  subscribe_agent: {
    label: "Subscribe to agent",
    completedLabel: "Subscribed to agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId", "serverId"] },
  },
  unsubscribe_agent: {
    label: "Unsubscribe from agent",
    completedLabel: "Unsubscribed from agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId", "serverId"] },
  },
  list_agent_subscriptions: {
    label: "List agent subscriptions",
    completedLabel: "Listed agent subscriptions",
  },
  get_agent_status: {
    label: "Check agent",
    completedLabel: "Checked agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId"] },
  },
  get_agent_activity: {
    label: "Read agent activity",
    completedLabel: "Read agent activity",
    context: targetAgent(),
    detail: { inputOrder: ["agentId", "limit"] },
  },
  list_agents: {
    label: "List agents",
    completedLabel: "Listed agents",
    context: field("query", "workspaceId", "cwd"),
    detail: {
      inputOrder: [
        "query",
        "workspaceId",
        "cwd",
        "statuses",
        "labels",
        "includeArchived",
        "includeBackground",
        "limit",
        "serverId",
      ],
    },
  },
  update_agent: {
    label: "Update agent",
    completedLabel: "Updated agent",
    context: fieldOrTargetAgent("name"),
    detail: { inputOrder: AGENT_FIELDS },
  },
  list_agent_switch_targets: {
    label: "List account switch targets",
    completedLabel: "Listed account switch targets",
    context: targetAgent(),
    detail: { inputOrder: ["agentId"] },
  },
  switch_agent_account: {
    label: "Switch agent account",
    completedLabel: "Switched agent account",
    context: field("provider"),
    detail: { inputOrder: ["agentId", "provider", "model"] },
  },
  set_agent_mode: {
    label: "Set agent mode",
    completedLabel: "Set agent mode",
    context: field("modeId"),
    detail: { inputOrder: ["agentId", "modeId"] },
  },
  cancel_agent: {
    label: "Cancel agent",
    completedLabel: "Canceled agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId"] },
  },
  archive_agent: {
    label: "Archive agent",
    completedLabel: "Archived agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId"] },
  },
  kill_agent: {
    label: "Kill agent",
    completedLabel: "Killed agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId"] },
  },
  unload_agent: {
    label: "Unload agent",
    completedLabel: "Unloaded agent",
    context: targetAgent(),
    detail: { inputOrder: ["agentId"] },
  },
  list_pending_permissions: { label: "List permissions", completedLabel: "Listed permissions" },
  respond_to_permission: {
    label: "Respond to permission",
    completedLabel: "Responded to permission",
    context: targetAgent(),
    detail: { inputOrder: ["agentId", "requestId", "response"] },
  },

  // Workspaces and scripts
  create_workspace: {
    label: "Create workspace",
    completedLabel: "Created workspace",
    context: workspaceContext(),
    detail: { inputOrder: WORKSPACE_FIELDS, outputFields: ["workspaceId", "projectId"] },
  },
  request_keys: { label: "Ask you for keys", completedLabel: "Asked you for keys" },
  list_api_keys: { label: "List API keys", completedLabel: "Listed API keys" },
  call_api: { label: "Call an API", completedLabel: "Called an API", context: field("key") },
  list_hosts: { label: "List hosts", completedLabel: "Listed hosts" },
  list_workspaces: {
    label: "List workspaces",
    completedLabel: "Listed workspaces",
    context: field("query", "projectId", "cwd"),
    detail: {
      inputOrder: ["query", "projectId", "cwd", "includeBackground", "limit", "serverId"],
    },
  },
  inspect_workspace: {
    label: "Inspect workspace",
    completedLabel: "Inspected workspace",
    context: field("workspaceId"),
    detail: { inputOrder: ["workspaceId", "serverId"] },
  },
  memory: {
    label: "Update memory",
    completedLabel: "Updated memory",
    context: field("target"),
    detail: { inputOrder: ["target", "action", "content", "old_text", "operations"] },
  },
  session_search: {
    label: "Search past chats",
    completedLabel: "Searched past chats",
    context: field("query"),
    detail: { inputOrder: ["query", "chat_id", "around", "limit"] },
  },
  rename_workspace: {
    label: "Rename workspace",
    completedLabel: "Renamed workspace",
    context: field("title"),
    detail: { inputOrder: ["title", "workspaceId"] },
  },
  update_workspace: {
    label: "Update workspace",
    completedLabel: "Updated workspace",
    context: field("title", "workspaceId"),
    detail: { inputOrder: ["title", "workspaceId", "metadata"] },
  },
  archive_workspace: {
    label: "Archive workspace",
    completedLabel: "Archived workspace",
    context: field("workspaceId"),
    detail: {
      inputOrder: ["workspaceId"],
      outputFields: ["workspaceId", "archivedAgentIds", "removedDirectory"],
    },
  },
  list_workspace_scripts: {
    label: "List scripts",
    completedLabel: "Listed scripts",
    detail: { inputOrder: ["workspaceId"] },
  },
  start_workspace_script: {
    label: "Start script",
    completedLabel: "Started script",
    context: field("scriptName"),
    detail: { inputOrder: ["workspaceId", "scriptName"] },
  },
  stop_workspace_script: {
    label: "Stop script",
    completedLabel: "Stopped script",
    context: field("scriptName"),
    detail: { inputOrder: ["workspaceId", "scriptName"] },
  },

  // Terminals
  create_terminal: {
    label: "Create terminal",
    completedLabel: "Created terminal",
    context: field("name", "command"),
    detail: { inputOrder: ["cwd", "workspaceId", "name", "command"] },
  },
  list_terminals: {
    label: "List terminals",
    completedLabel: "Listed terminals",
    detail: { inputOrder: ["cwd", "all"] },
  },
  capture_terminal: {
    label: "Read terminal",
    completedLabel: "Read terminal",
    context: field("terminalId"),
    detail: { inputOrder: ["terminalId", "lines"] },
  },
  send_terminal_keys: {
    label: "Send keys",
    completedLabel: "Sent keys",
    context: field("keys"),
    detail: { inputOrder: ["terminalId", "keys", "literal"] },
  },
  kill_terminal: {
    label: "Kill terminal",
    completedLabel: "Killed terminal",
    context: field("terminalId"),
    detail: { inputOrder: ["terminalId"] },
  },
  explain_terminal_activity: {
    label: "Explain terminal",
    completedLabel: "Explained terminal",
    context: field("terminalId"),
    detail: { inputOrder: ["terminalId"] },
  },

  subscribe_change_request: {
    label: "Watch change request",
    completedLabel: "Watching change request",
    context: field("url"),
  },
  unsubscribe_change_request: {
    label: "Stop watching change request",
    completedLabel: "Stopped watching change request",
    context: field("url"),
  },
  change_request_update: {
    label: "Change request update",
    completedLabel: "Change request update",
  },

  // Schedules and heartbeats
  create_schedule: {
    label: "Create schedule",
    completedLabel: "Created schedule",
    context: field("name", "cron"),
    detail: {
      promptField: "prompt",
      inputOrder: AUTOMATION_FIELDS,
      outputFields: AUTOMATION_OUTPUT,
    },
  },
  create_heartbeat: {
    label: "Create heartbeat",
    completedLabel: "Created heartbeat",
    context: field("name", "cron"),
    detail: {
      promptField: "prompt",
      inputOrder: AUTOMATION_FIELDS,
      outputFields: AUTOMATION_OUTPUT,
    },
  },
  update_schedule: {
    label: "Update schedule",
    completedLabel: "Updated schedule",
    context: field("name", "id"),
    detail: { promptField: "prompt", inputOrder: AUTOMATION_FIELDS },
  },
  list_schedules: { label: "List schedules", completedLabel: "Listed schedules" },
  schedule_message: {
    label: "Schedule message",
    completedLabel: "Scheduled message",
    context: field("at", "delay", "reset"),
    detail: { promptField: "message", inputOrder: ["message", "at", "delay", "reset"] },
  },
  list_scheduled_messages: {
    label: "List scheduled messages",
    completedLabel: "Listed scheduled messages",
  },
  get_usage_status: {
    label: "Check usage",
    completedLabel: "Checked usage",
  },
  inspect_schedule: {
    label: "Inspect schedule",
    completedLabel: "Inspected schedule",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },
  schedule_logs: {
    label: "Read schedule logs",
    completedLabel: "Read schedule logs",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },
  run_schedule_once: {
    label: "Run schedule",
    completedLabel: "Ran schedule",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },
  pause_schedule: {
    label: "Pause schedule",
    completedLabel: "Paused schedule",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },
  resume_schedule: {
    label: "Resume schedule",
    completedLabel: "Resumed schedule",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },
  delete_schedule: {
    label: "Delete schedule",
    completedLabel: "Deleted schedule",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },
  delete_heartbeat: {
    label: "Delete heartbeat",
    completedLabel: "Deleted heartbeat",
    context: field("id"),
    detail: { inputOrder: ["id"] },
  },

  // Providers
  list_providers: { label: "List providers", completedLabel: "Listed providers" },
  list_models: {
    label: "List models",
    completedLabel: "Listed models",
    context: field("provider"),
    detail: { inputOrder: ["provider"] },
  },
  list_profiles: { label: "List profiles", completedLabel: "Listed profiles" },
  inspect_provider: {
    label: "Inspect provider",
    completedLabel: "Inspected provider",
    context: field("provider"),
    detail: { inputOrder: ["provider", "cwd", "settings"] },
  },

  // Capability discovery and existing workflow navigation.
  get_capabilities: { label: "Discover capabilities", completedLabel: "Discovered capabilities" },
  open_workflow: { label: "Open workflow", completedLabel: "Opened workflow" },

  // App progress, view focus and existing orchestration/peer tools.
  app_build_status: { label: "App build progress", completedLabel: "Checked app build progress" },
  list_view_targets: { label: "List views to focus", completedLabel: "Listed views" },
  focus_view: { label: "Focus a view", completedLabel: "Focused a view" },
  create_agents: { label: "Launch parallel agents", completedLabel: "Launched parallel agents" },
  get_multitask_teams: { label: "Inspect saved teams", completedLabel: "Inspected saved teams" },
  get_orchestration: {
    label: "Get model orchestration",
    completedLabel: "Got model orchestration",
  },
  peer_audit_list: { label: "List peer audit events", completedLabel: "Listed peer audit events" },
  peer_claim_acquire: {
    label: "Acquire a peer coordination claim",
    completedLabel: "Acquired a peer coordination claim",
  },
  peer_claim_renew: {
    label: "Renew a peer coordination claim",
    completedLabel: "Renewed a peer coordination claim",
  },
  peer_claim_release: {
    label: "Release a peer coordination claim",
    completedLabel: "Released a peer coordination claim",
  },
  peer_claim_list: {
    label: "List peer coordination claims",
    completedLabel: "Listed peer coordination claims",
  },

  // Browser
  browser_list_hosts: browser("List browser hosts", "Listed browser hosts"),
  browser_list_tabs: browser("List browser tabs", "Listed browser tabs"),
  browser_new_tab: browser("Open browser tab", "Opened browser tab", field("url")),
  browser_close_tab: browser("Close browser tab", "Closed browser tab", field("browserId")),
  browser_navigate: browser("Navigate", "Navigated", field("url")),
  browser_back: browser("Go back", "Went back"),
  browser_forward: browser("Go forward", "Went forward"),
  browser_reload: browser("Reload page", "Reloaded page"),
  browser_snapshot: browser("Snapshot page", "Snapshotted page"),
  browser_screenshot: browser("Take screenshot", "Took screenshot"),
  browser_click: browser("Click element", "Clicked element", field("ref")),
  browser_hover: browser("Hover element", "Hovered element", field("ref")),
  browser_drag: browser("Drag element", "Dragged element", field("sourceRef")),
  browser_fill: browser("Fill field", "Filled field", field("ref")),
  browser_select: browser("Select option", "Selected option", field("value", "ref")),
  browser_type: browser("Type text", "Typed text", field("text")),
  browser_keypress: browser("Press key", "Pressed key", field("key")),
  browser_upload: browser("Upload files", "Uploaded files", field("filePaths")),
  browser_wait: browser("Wait for page", "Waited for page", field("text", "url")),
  browser_scroll: browser("Scroll page", "Scrolled page"),
  browser_resize: browser("Resize browser", "Resized browser", viewportContext()),
  browser_emulate_device: browser("Emulate device", "Emulated device", field("device")),
  request_login: browser("Ask you to sign in", "Asked you to sign in", field("reason")),
  request_code: browser("Ask you for a code", "Asked you for a code", field("reason")),
  browser_logs: browser("Read browser logs", "Read browser logs"),
  browser_evaluate: browser("Run JavaScript", "Ran JavaScript", field("function")),

  // App previews
  preview_list: browser("List app previews", "Listed app previews"),
  preview_start: browser("Start app preview", "Started app preview", field("targetId")),
  preview_stop: browser("Stop app preview", "Stopped app preview", field("preview")),
  preview_screenshot: browser("Screenshot app preview", "Screenshotted app preview"),
  preview_elements: browser("List app preview elements", "Listed app preview elements"),
  preview_tap: browser("Tap app preview", "Tapped app preview"),
  preview_swipe: browser("Swipe app preview", "Swiped app preview"),
  preview_type: browser("Type into app preview", "Typed into app preview", field("text")),
  preview_press_button: browser("Press device button", "Pressed device button", field("button")),
  preview_rotate: browser("Rotate app preview", "Rotated app preview", field("orientation")),
  preview_logs: browser("Read app preview logs", "Read app preview logs"),

  // Work on this computer (#16)
  list_work_computers: {
    label: "List computers",
    completedLabel: "Listed computers",
  },
  work_computer_read_file: {
    label: "Read file",
    completedLabel: "Read file",
    context: workComputerContext("path"),
    detail: { inputOrder: ["computer", "path"] },
  },
  work_computer_write_file: {
    label: "Write file",
    completedLabel: "Wrote file",
    context: workComputerContext("path"),
    detail: { inputOrder: ["computer", "path"] },
  },
  work_computer_edit_file: {
    label: "Edit file",
    completedLabel: "Edited file",
    context: workComputerContext("path"),
    detail: { inputOrder: ["computer", "path"] },
  },
  work_computer_list_files: {
    label: "List folder",
    completedLabel: "Listed folder",
    context: workComputerContext("path"),
    detail: { inputOrder: ["computer", "path"] },
  },
  work_computer_search_files: {
    label: "Search files",
    completedLabel: "Searched files",
    context: workComputerContext("query"),
    detail: { inputOrder: ["computer", "path", "query", "caseSensitive"] },
  },
  work_computer_run_command: {
    label: "Run command",
    completedLabel: "Ran command",
    context: workComputerContext("command"),
    detail: { inputOrder: ["computer", "command", "cwd", "timeoutMs"] },
  },
} satisfies Record<string, PaseoToolEntry>;

export type PaseoToolName = keyof typeof PASEO_TOOL_CATALOG;

export function getPaseoToolEntry(leafName: string): PaseoToolEntry | undefined {
  return Object.prototype.hasOwnProperty.call(PASEO_TOOL_CATALOG, leafName)
    ? PASEO_TOOL_CATALOG[leafName as PaseoToolName]
    : undefined;
}
