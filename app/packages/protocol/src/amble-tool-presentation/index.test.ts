// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { buildAgentMessageDisplay as legacyAgentMessageDisplay } from "../agent-message-display.js";
import { describe, expect, it } from "vitest";

import {
  legacyAgentNotificationToolCall,
  buildAmbleToolDisplay,
  getAmbleToolTargetAgentId,
  MAX_SUMMARY_CHARS,
  AMBLE_TOOL_NAMES,
} from "./index.js";
import { buildToolCallDisplayModel } from "../tool-call-display.js";

function display(toolName: string, input: unknown, targetAgentTitle?: string) {
  return buildAmbleToolDisplay({
    toolName,
    detail: { type: "unknown", input, output: null },
    ...(targetAgentTitle ? { targetAgentTitle } : {}),
  });
}

describe("Amble tool display", () => {
  it.each([
    [
      "send_agent_prompt",
      { agentId: "agt_1", prompt: "Fix the failing test" },
      "Send message",
      "Fix the failing test",
    ],
    ["create_agent", { title: "Reviewer", initialPrompt: "Review it" }, "Create agent", "Reviewer"],
    ["create_agent", { initialPrompt: "Review it" }, "Create agent", "Review it"],
    ["get_agent_status", { agentId: "agt_1" }, "Check agent", "agt_1"],
    ["unload_agent", { agentId: "agt_1" }, "Unload agent", "agt_1"],
    ["update_agent", { agentId: "agt_1", name: "Renamed" }, "Update agent", "Renamed"],
    ["create_workspace", { path: "/tmp/repo/feature-x" }, "Create workspace", "feature-x"],
    ["create_workspace", { title: "Docs", branchName: "docs" }, "Create workspace", "Docs"],
    ["update_workspace", { title: "Payments" }, "Update workspace", "Payments"],
    [
      "update_workspace",
      { workspaceId: "wks_1", metadata: { issues: ["#42"] } },
      "Update workspace",
      "wks_1",
    ],
    ["start_workspace_script", { scriptName: "web" }, "Start script", "web"],
    ["send_terminal_keys", { terminalId: "t1", keys: "npm test" }, "Send keys", "npm test"],
    ["explain_terminal_activity", { terminalId: "t1" }, "Explain terminal", "t1"],
    ["create_schedule", { prompt: "Check CI", cron: "0 9 * * 1" }, "Create schedule", "0 9 * * 1"],
    ["browser_navigate", { url: "https://paseo.sh" }, "Navigate", "https://paseo.sh"],
    [
      "browser_upload",
      { ref: "@e1", filePaths: ["/a.png", "/b.png"] },
      "Upload files",
      "/a.png +1",
    ],
    ["browser_resize", { width: 800, height: 600 }, "Resize browser", "800×600"],
  ])("presents %s with a fixed label and its context", (tool, input, label, summary) => {
    expect(display(`mcp__amble__${tool}`, input)).toEqual({ displayName: label, summary });
  });

  it.each([
    ["get_capabilities", "Discover capabilities"],
    ["open_workflow", "Open workflow"],
  ])("catalogs %s as navigation without exposing its opaque target", (tool, label) => {
    expect(AMBLE_TOOL_NAMES).toContain(tool);
    for (const name of [`mcp__amble__${tool}`, `mcp__amble__${tool}`]) {
      expect(display(name, { targetId: "workflow:client:opaque" })).toEqual({
        displayName: label,
      });
    }
  });

  it("omits the summary when a call has no context", () => {
    expect(display("mcp__amble__list_agents", {})).toEqual({ displayName: "List agents" });
  });

  it("recognizes every Amble namespace format", () => {
    for (const name of ["mcp__amble__kill_agent", "amble.kill_agent", "amble_remote.kill_agent"]) {
      expect(display(name, { agentId: "agt_1" })?.displayName).toBe("Kill agent");
    }
  });

  it("returns null outside the Amble namespace, including speak", () => {
    expect(display("Bash", {})).toBeNull();
    expect(display("mcp__amble__speak", { text: "hi" })).toBeNull();
  });

  it("humanizes an Amble tool that has no catalog entry", () => {
    expect(display("mcp__amble__brand_new_tool", {})).toEqual({ displayName: "Brand new tool" });
  });

  it("prefers the known agent title over the agent ID", () => {
    expect(display("mcp__amble__cancel_agent", { agentId: "agt_1" }, "Reviewer")).toEqual({
      displayName: "Cancel agent",
      summary: "Reviewer",
    });
    expect(
      getAmbleToolTargetAgentId("mcp__amble__cancel_agent", {
        type: "unknown",
        input: { agentId: "agt_1" },
        output: null,
      }),
    ).toBe("agt_1");
    expect(
      getAmbleToolTargetAgentId("Bash", { type: "unknown", input: { agentId: "x" }, output: null }),
    ).toBeNull();
  });

  it("truncates a massive single-line prompt and collapses whitespace", () => {
    const prompt = `Line one\n\n   line two ${"x".repeat(1_000_000)}`;
    const summary = display("mcp__amble__send_agent_prompt", { agentId: "a", prompt })?.summary;
    expect(summary).toHaveLength(MAX_SUMMARY_CHARS);
    expect(summary?.startsWith("Line one line two xxx")).toBe(true);
    expect(summary?.endsWith("…")).toBe(true);
  });

  it("bounds the scan even when the prompt opens with a wall of whitespace", () => {
    const prompt = `${" ".repeat(10_000)}hidden`;
    const summary = display("mcp__amble__send_agent_prompt", { agentId: "a", prompt })?.summary;
    expect(summary).toBeUndefined();
  });

  it("keeps a short prompt intact", () => {
    expect(
      display("mcp__amble__send_agent_prompt", { agentId: "a", prompt: " hi\nthere " })?.summary,
    ).toBe("hi there");
  });

  it("catalogs tool names as lowercase leaf names", () => {
    for (const name of AMBLE_TOOL_NAMES) {
      expect(name).toMatch(/^[a-z_]+$/);
    }
  });

  it("marks work-on-this-computer steps with On <computer>", () => {
    expect(
      display("mcp__amble__work_computer_read_file", { computer: "laptop-1", path: "~/notes.md" }),
    ).toEqual({ displayName: "Read file", summary: "On laptop-1 · ~/notes.md" });
    expect(
      buildAmbleToolDisplay({
        toolName: "mcp__amble__work_computer_run_command",
        detail: {
          type: "unknown",
          input: { computer: "laptop-1", command: "ls" },
          output: { structuredContent: { status: "ok", onComputer: "Jon's Laptop" } },
        },
      }),
    ).toEqual({ displayName: "Run command", summary: "On Jon's Laptop · ls" });
  });
});

describe("legacy agent notifications", () => {
  it.each([
    ["finished", "agent_finished", "Agent finished"],
    ["errored", "agent_errored", "Agent errored"],
    ["permission-required", "agent_needs_permission", "Agent needs permission"],
    ["closed", "agent_closed", "Agent closed"],
  ] as const)(
    "reads a %s notification as the plain tool call daemons now send",
    (event, name, label) => {
      const call = legacyAgentNotificationToolCall({
        event,
        sender: { id: "srv::agt_1", title: "QA messenger" },
        text: "Done.",
      });
      expect(call).toEqual({
        name,
        detail: { type: "plain_text", label: "QA messenger", text: "Done.", icon: "bot" },
      });
      expect(buildToolCallDisplayModel({ ...call!, status: "completed", error: null })).toEqual({
        displayName: label,
        summary: "QA messenger",
      });
    },
  );

  it("names the sender ID without a title and leaves peer messages alone", () => {
    expect(
      legacyAgentNotificationToolCall({ event: "closed", sender: { id: "srv::agt_1" }, text: "" })
        ?.detail,
    ).toMatchObject({ label: "srv::agt_1" });
    expect(
      legacyAgentNotificationToolCall({ event: "message", sender: { id: "a" }, text: "Hi" }),
    ).toBeNull();
  });
});

it("retains the published agent-message display import", () => {
  expect(
    legacyAgentMessageDisplay({
      event: "finished",
      sender: { id: "srv::agt_1", title: "Builder" },
      text: "Done",
    }),
  ).toEqual({
    displayName: "Agent finished",
    summary: "Builder",
    detail: { type: "plain_text", text: "From agent: srv::agt_1\n\nDone" },
  });
});
