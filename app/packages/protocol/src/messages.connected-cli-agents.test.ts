import { describe, expect, it } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

describe("connected CLI work wire contract", () => {
  it("accepts CLI lookup results through the generated transport validator", () => {
    const commands = [
      "codex",
      "claude",
      "cursor-agent",
      "C:/Program Files/Tool/tool.exe",
      "/opt/My Tool/cli",
    ];
    const message = {
      type: "cli-agents.find-tools.response",
      payload: {
        requestId: "transport",
        tools: commands.map((command) => ({ name: command, command, status: "found" })),
      },
    };
    expect(validateWSOutboundMessage({ type: "session", message }).success).toBe(true);
    message.payload.tools[0].command = "codex\nother";
    expect(validateWSOutboundMessage({ type: "session", message }).success).toBe(false);
  });
  it("adds bounded executable discovery without changing existing work requests", () => {
    for (const command of [
      undefined,
      "codex",
      "C:/Program Files/Tool/tool.exe",
      "/opt/My Tool/cli",
    ]) {
      expect(
        SessionInboundMessageSchema.safeParse({
          type: "cli-agents.find-tools.request",
          requestId: "find",
          command,
        }).success,
      ).toBe(true);
    }
    for (const command of [
      "",
      "-a",
      "codex --version",
      "codex;echo secret",
      "codex\nother",
      "a".repeat(513),
      "./relative/tool",
    ]) {
      expect(
        SessionInboundMessageSchema.safeParse({
          type: "cli-agents.find-tools.request",
          requestId: "find",
          command,
        }).success,
      ).toBe(false);
    }
    expect(
      SessionOutboundMessageSchema.parse({
        type: "cli-agents.find-tools.response",
        payload: {
          requestId: "find",
          tools: [{ name: "Codex", command: "codex", status: "found" }],
        },
      }).type,
    ).toBe("cli-agents.find-tools.response");
  });
  it("accepts bounded owner requests while rejecting unreviewed empty context", () => {
    expect(
      SessionInboundMessageSchema.parse({
        type: "cli-agents.connect.request",
        requestId: "r1",
        workspaceId: "w1",
        provider: "codex",
        providerHandleId: "s1",
        taskSummary: "Review the editor",
      }).type,
    ).toBe("cli-agents.connect.request");
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "cli-agents.connect.request",
        requestId: "r1",
        workspaceId: "w1",
        provider: "codex",
        providerHandleId: "s1",
        taskSummary: "   ",
      }).success,
    ).toBe(false);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "cli-agents.start.request",
        requestId: "r2",
        workspaceId: "w1",
        command: "arbitrary shell",
        taskSummary: "Review",
      }).success,
    ).toBe(false);
    expect(
      SessionInboundMessageSchema.parse({
        type: "cli-agents.attach-terminal.request",
        requestId: "r3",
        workspaceId: "w1",
        terminalId: "terminal1",
        taskSummary: "Import assets",
      }).type,
    ).toBe("cli-agents.attach-terminal.request");
  });

  it("reports terminal process state separately from provider-session freshness", () => {
    const result = SessionOutboundMessageSchema.parse({
      type: "cli-agents.list.response",
      payload: {
        requestId: "r1",
        entries: [
          {
            id: "link1",
            origin: "amble-terminal",
            provider: "codex",
            workspaceId: "w1",
            projectId: "p1",
            taskSummary: "Review",
            connectedAt: "2026-09-22T12:00:00.000Z",
            lastActivityAt: null,
            status: "terminal-missing",
            terminalId: "terminal1",
          },
        ],
      },
    });
    expect(result.type).toBe("cli-agents.list.response");
    expect(
      SessionOutboundMessageSchema.parse({
        type: "cli-agents.attach-terminal.response",
        payload: {
          requestId: "r3",
          entries: [
            {
              id: "link2",
              origin: "existing-terminal",
              provider: "Unity CLI",
              workspaceId: "w1",
              projectId: "p1",
              taskSummary: "Import assets",
              connectedAt: "2026-09-22T12:00:00.000Z",
              lastActivityAt: null,
              status: "terminal-open",
              terminalId: "terminal1",
            },
          ],
        },
      }).type,
    ).toBe("cli-agents.attach-terminal.response");
  });
});
