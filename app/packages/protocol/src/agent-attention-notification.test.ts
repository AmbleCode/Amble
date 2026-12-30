// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  AGENT_PERMISSION_NOTIFICATION_CATEGORY,
  AGENT_REPLY_NOTIFICATION_CATEGORY,
  buildAgentAttentionNotificationPayload,
  findLatestAssistantMessageFromTimeline,
  findLatestPermissionRequest,
} from "./agent-attention-notification.js";

describe("buildAgentAttentionNotificationPayload", () => {
  it("carries the workspace needed to open a cold agent destination", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "finished",
      serverId: "srv-1",
      workspaceId: "workspace-1",
      agentId: "agent-1",
    });

    expect(payload.data).toEqual({
      serverId: "srv-1",
      workspaceId: "workspace-1",
      agentId: "agent-1",
      reason: "finished",
    });
  });

  it("builds finished notifications from markdown assistant text", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "finished",
      serverId: "srv-1",
      workspaceId: "workspace-1",
      agentId: "agent-1",
      assistantMessage: "**Done**. Updated `README.md` and [link](https://example.com).",
    });

    expect(payload).toEqual({
      title: "Agent finished",
      body: "Done. Updated README.md and link.",
      categoryId: AGENT_REPLY_NOTIFICATION_CATEGORY,
      data: {
        serverId: "srv-1",
        workspaceId: "workspace-1",
        agentId: "agent-1",
        reason: "finished",
      },
    });
  });

  it("labels queued completion and retains the conversation destination", () => {
    const notification = buildAgentAttentionNotificationPayload({
      reason: "finished",
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
      queued: true,
    });
    expect(notification.title).toBe("Queued message finished");
    expect(notification.data).toEqual({
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
      reason: "finished",
    });
  });

  it("keeps underscores that sit inside a word", () => {
    const body = (assistantMessage: string) =>
      buildAgentAttentionNotificationPayload({
        reason: "finished",
        serverId: "srv-1",
        workspaceId: "workspace-1",
        agentId: "agent-1",
        assistantMessage,
      }).body;

    expect(body("SECOND_REPLY_TOKEN")).toBe("SECOND_REPLY_TOKEN");
    expect(body("Updated agent_manager.ts.")).toBe("Updated agent_manager.ts.");
    expect(body("snake_case_name and other_identifiers")).toBe(
      "snake_case_name and other_identifiers",
    );
    // Underscore emphasis outside a word is still stripped.
    expect(body("see _italic_ here")).toBe("see italic here");
  });

  it.each([
    ["Updated _snake_case_name_ today.", "Updated snake_case_name today."],
    ["_Use agent_manager.ts here._", "Use agent_manager.ts here."],
    ["Updated _test__agent_manager.py_.", "Updated test__agent_manager.py."],
    ["[_README_](docs/README.md)を確認しました。", "READMEを確認しました。"],
  ])("removes outer emphasis from %s", (assistantMessage, expected) => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "finished",
      serverId: "srv-1",
      workspaceId: "workspace-1",
      agentId: "agent-1",
      assistantMessage,
    });

    expect(payload.body).toBe(expected);
  });

  it("builds permission notifications from request details", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "permission",
      serverId: "srv-2",
      workspaceId: "workspace-2",
      agentId: "agent-2",
      permissionRequest: {
        id: "perm-1",
        provider: "claude",
        name: "exec",
        kind: "tool",
        title: "**Approve command**",
        description: "Run `git push`",
      },
    });

    expect(payload).toEqual({
      title: "Agent needs permission",
      body: "Approve command - Run git push",
      data: {
        serverId: "srv-2",
        workspaceId: "workspace-2",
        agentId: "agent-2",
        reason: "permission",
      },
    });
  });

  it("adds approve and deny actions with a category when the request offers them", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "permission",
      serverId: "srv-4",
      workspaceId: "workspace-4",
      agentId: "agent-4",
      permissionRequest: {
        id: "perm-2",
        provider: "claude",
        name: "exec",
        kind: "tool",
        title: "Approve command",
        actions: [
          { id: "deny-once", label: "Deny", behavior: "deny", variant: "danger" },
          { id: "allow-once", label: "Allow", behavior: "allow", variant: "secondary" },
          { id: "allow-primary", label: "Allow this time", behavior: "allow", variant: "primary" },
        ],
      },
    });

    expect(payload.categoryId).toBe(AGENT_PERMISSION_NOTIFICATION_CATEGORY);
    expect(payload.data).toEqual({
      serverId: "srv-4",
      workspaceId: "workspace-4",
      agentId: "agent-4",
      reason: "permission",
      permissionRequestId: "perm-2",
      allowActionId: "allow-primary",
      denyActionId: "deny-once",
    });
  });

  it("omits actions when the request does not offer both allow and deny", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "permission",
      serverId: "srv-5",
      workspaceId: "workspace-5",
      agentId: "agent-5",
      permissionRequest: {
        id: "perm-3",
        provider: "claude",
        name: "exec",
        kind: "tool",
        actions: [{ id: "allow-once", label: "Allow", behavior: "allow", variant: "primary" }],
      },
    });

    expect(payload.categoryId).toBeUndefined();
    expect(payload.data).toEqual({
      serverId: "srv-5",
      workspaceId: "workspace-5",
      agentId: "agent-5",
      reason: "permission",
    });
  });
  it("includes the tool input when a permission has a reason but no title", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "permission",
      serverId: "srv-1",
      workspaceId: "workspace-1",
      agentId: "agent-1",
      permissionRequest: {
        id: "perm-1",
        provider: "claude",
        name: "Bash",
        kind: "tool",
        input: { command: "echo hello" },
        description: "Hook requires approval",
      },
    });

    expect(payload.body).toBe('{"command":"echo hello"} - Hook requires approval');
  });

  it("uses error-specific defaults when reason is error", () => {
    const payload = buildAgentAttentionNotificationPayload({
      reason: "error",
      serverId: "srv-3",
      workspaceId: "workspace-3",
      agentId: "agent-3",
    });

    expect(payload).toEqual({
      title: "Agent needs attention",
      body: "Encountered an error.",
      categoryId: AGENT_REPLY_NOTIFICATION_CATEGORY,
      data: {
        serverId: "srv-3",
        workspaceId: "workspace-3",
        agentId: "agent-3",
        reason: "error",
      },
    });
  });
});

describe("findLatestAssistantMessageFromTimeline", () => {
  it("joins the latest contiguous assistant chunks", () => {
    expect(
      findLatestAssistantMessageFromTimeline([
        { type: "user_message", text: "start" },
        { type: "assistant_message", text: "Part " },
        { type: "assistant_message", text: "one" },
        { type: "reasoning", text: "thinking..." },
        { type: "assistant_message", text: "Done " },
        { type: "assistant_message", text: "now" },
      ]),
    ).toBe("Done now");
  });
});

describe("findLatestPermissionRequest", () => {
  it("returns the most recently inserted request", () => {
    const pending = new Map([
      ["first", { id: "first", provider: "claude", name: "a", kind: "tool" } as const],
      ["second", { id: "second", provider: "claude", name: "b", kind: "tool" } as const],
    ]);

    expect(findLatestPermissionRequest(pending)?.id).toBe("second");
  });
});
