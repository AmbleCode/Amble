import {
  BUILTIN_TOOL_METADATA,
  type AmbleToolMetadata,
} from "../../../server/agent/tools/tool-metadata.js";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";

/** Amble tools retain their existing permissions and now follow the host group switches. */
export const AMBLE_TOOL_METADATA: AmbleToolMetadata = {
  group: "amble",
  scope: "both",
  permission: "workspace.write",
};

export function resolveToolMetadata(name: string): AmbleToolMetadata {
  if (Object.hasOwn(BUILTIN_TOOL_METADATA, name)) {
    return BUILTIN_TOOL_METADATA[name as keyof typeof BUILTIN_TOOL_METADATA];
  }
  let group = AMBLE_TOOL_METADATA.group;
  if (name.startsWith("remote_desktop_")) group = "remoteDesktop";
  else if (
    [
      "inspect_publish",
      "prepare_publish",
      "get_publish_preparation",
      "get_publish_setup",
      "change_publish_setup",
      "app_build_status",
      "read_native_build_status",
    ].includes(name)
  )
    group = "publishing";
  else if (
    name.startsWith("work_computer_") ||
    name === "list_work_computers" ||
    name === "cross_host_agent" ||
    name === "send_file_to_computer"
  )
    group = "crossHost";
  else if (
    /(?:^|_)(?:bot|bots|space|spaces|coordinator)(?:_|$)/.test(name) ||
    name.startsWith("copilotkit_")
  )
    group = "bots";
  else if (name.startsWith("show_")) group = "genui";
  else if (
    name.startsWith("peer_") ||
    [
      "create_agents",
      "get_multitask_teams",
      "get_orchestration",
      "get_usage_status",
      "unload_agent",
      "list_agent_switch_targets",
      "switch_agent_account",
    ].includes(name)
  )
    group = "orchestration";
  else if (name === "schedule_message" || name === "list_scheduled_messages") group = "schedules";
  return { ...AMBLE_TOOL_METADATA, group };
}

/**
 * The catalog's registration callback as Amble's tools see it: any name, metadata resolved by
 * {@link resolveToolMetadata}. Amble's own option types name only its built-in tools.
 */
export type AmbleRegisterTool = (
  name: string,
  config: AmbleToolConfig,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool inputs are validated by the catalog before execution.
  handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
) => void;
