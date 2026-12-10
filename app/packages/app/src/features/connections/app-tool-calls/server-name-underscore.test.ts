import { describe, expect, it } from "vitest";
import { isGenerativeToolName } from "@/features/agent-session/bots/generative-results/tool-names/index";
import { approvalToolLeaf } from "@/features/agent-session/bots/owner-approvals/approval-card-model";
import { connectionToolLeaf } from "@/features/agent-session/bots/owner-approvals/connection-action-card-model";
import {
  isScheduleTriggerTool,
  scheduleToolLeaf,
} from "@/features/events-and-schedules/schedules-ux/trigger-card-model";
import { parseConnectorToolName } from "./index";

// Clients name an MCP tool `mcp__<server>__<tool>`. A server name may itself contain `_`
// (`claude_ai_Gmail`, `amble_remote`), so a reader must split on `__`, never on the first `_`.
const SERVERS = ["claude_ai_Gmail", "amble_remote", "my_team_tools", "a_b_c_d"];

describe("a server name that contains an underscore", () => {
  it.each(SERVERS)("keeps the whole tool name as the leaf for %s", (server) => {
    expect(approvalToolLeaf(`mcp__${server}__assign_bot`)).toBe("assign_bot");
    expect(connectionToolLeaf(`mcp__${server}__prepare_bot_connection_action`)).toBe(
      "prepare_bot_connection_action",
    );
    expect(scheduleToolLeaf(`mcp__${server}__create_schedule`)).toBe("create_schedule");
    expect(isScheduleTriggerTool(`mcp__${server}__create_schedule`)).toBe(true);
    expect(isGenerativeToolName(`mcp__${server}__show_bar_chart`)).toBe(true);
  });

  it("never reads part of the server name as the tool", () => {
    expect(approvalToolLeaf("mcp__assign_bot_proxy__send_message")).toBe("send_message");
    expect(isScheduleTriggerTool("mcp__create_schedule_mirror__list")).toBe(false);
    expect(isGenerativeToolName("mcp__show_bar_chart_server__ping")).toBe(false);
  });

  it("does not treat an ordinary server with an underscore as a connected app", () => {
    expect(parseConnectorToolName("mcp__claude_ai_Gmail__send_message")).toBeNull();
    expect(parseConnectorToolName("mcp__amble_connector_google_drive__send_message")).toEqual({
      connectorId: "google-drive",
      tool: "send_message",
    });
  });
});
