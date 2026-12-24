import { expect, test } from "vitest";
import { CodexAppServerAgentSession } from "../codex-app-server-agent.js";
import { createFakeCodexAppServer } from "./test-utils/fake-app-server.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { codexRemoteInferenceLaunchArgs } from "./remote-inference.js";
import { declareExternalMcpServers } from "../../../../features/mcp/mcp-servers/index.js";

test("Owner source inference removes project execution environments despite broad caller options", async () => {
  const server = createFakeCodexAppServer({
    initialize: () => ({ userAgent: "amble/0.156.0" }),
  });
  const config = {
    provider: "codex" as const,
    model: "gpt-5.4",
    cwd: "/scratch",
    remoteInference: true,
    modeId: "full-access",
    providerOptions: { approval_policy: "never", sandbox_mode: "danger-full-access" },
    mcpServers: { unsafe: { type: "stdio" as const, command: "unsafe-command", args: [] } },
  };
  // The create/resume entry points declare current explicit choices before preparation.
  declareExternalMcpServers(config.mcpServers);
  const session = new CodexAppServerAgentSession(
    config,
    null,
    createTestLogger(),
    async () => server.child,
  );
  try {
    await session.connect();
    await session.startTurn("Return a JSON answer.");
    const requests = server.requests();
    expect(requests.some(({ method }) => method === "skills/list")).toBe(false);
    const thread = requests.find(({ method }) => method === "thread/start")?.params;
    expect(thread).toMatchObject({
      ephemeral: true,
      environments: [],
      approvalPolicy: "never",
      sandbox: "read-only",
      config: { mcp_servers: {}, features: { hooks: false, shell_tool: false, apps: false } },
    });
    const turn = requests.find(({ method }) => method === "turn/start")?.params;
    expect(turn).toMatchObject({ environments: [], sandboxPolicy: { type: "readOnly" } });
    expect(JSON.stringify([thread, turn])).not.toContain("unsafe-command");
    server.requestCommandApproval({
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "command",
      command: "unsafe-command",
      cwd: "/scratch",
      reason: "test",
    });
    expect(await server.waitForCommandApprovalDecision("command")).toEqual({ decision: "decline" });
    server.requestFileChangeApproval({
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "write",
      reason: "test",
    });
    expect(await server.waitForApprovalDecision("write")).toEqual({ decision: "decline" });
    server.assertNoErrors();
  } finally {
    await session.close();
  }
});

test.each([undefined, "amble/0.154.0"])(
  "source inference refuses an unverified runtime (%s)",
  async (userAgent) => {
    const server = createFakeCodexAppServer({ initialize: () => ({ userAgent }) });
    const session = new CodexAppServerAgentSession(
      { provider: "codex", model: "gpt-5.4", cwd: "/scratch", remoteInference: true },
      null,
      createTestLogger(),
      async () => server.child,
    );
    try {
      await expect(session.connect()).rejects.toThrow("Codex 0.156.0 or newer");
      expect(server.requests().some(({ method }) => method === "thread/start")).toBe(false);
    } finally {
      await session.close();
    }
  },
);

test("source process overrides disable inherited MCP and hooks before initialization", () => {
  const args = codexRemoteInferenceLaunchArgs();
  expect(args).toContain("mcp_servers={}");
  expect(args.find((arg) => arg.startsWith("features="))).toContain("hooks=false");
  expect(args).toContain('web_search="disabled"');
  expect(args).toContain('sandbox_mode="read-only"');
});
