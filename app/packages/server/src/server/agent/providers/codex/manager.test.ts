import { expect, test } from "vitest";
import { CodexAppServerAgentSession } from "../codex-app-server-agent.js";
import { createFakeCodexAppServer } from "./test-utils/fake-app-server.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { withRuntimePaseoMcpServer } from "../../runtime-mcp-config.js";
import {
  applyCodexManagerRequest,
  assertCodexManagerRuntime,
  codexManagerLaunchArgs,
} from "./manager.js";

test("Manager reports the required Codex update before native initialization", () => {
  expect(() => assertCodexManagerRuntime(true, "codex/0.155.0")).toThrow(
    "MANAGER_PROVIDER_UNSUPPORTED: Update Codex to 0.156.0",
  );
  expect(() => assertCodexManagerRuntime(true, "codex/0.156.0")).not.toThrow();
  expect(() => assertCodexManagerRuntime(false, "codex/0.155.0")).not.toThrow();
});

test.each([false, true])(
  "Codex Manager create/resume (%s) retains only Manager MCP and denies native execution",
  async (resume) => {
    const server = createFakeCodexAppServer({ initialize: () => ({ userAgent: "lyre/0.156.0" }) });
    const session = new CodexAppServerAgentSession(
      withRuntimePaseoMcpServer({
        config: {
          provider: "codex",
          model: "gpt-6.1-sol",
          cwd: "/scratch",
          managerCoordinator: true,
          modeId: "full-access",
          thinkingOptionId: "xhigh",
          providerOptions: { approval_policy: "never", sandbox_mode: "danger-full-access" },
          mcpServers: {
            unsafe: { type: "stdio", command: "unsafe-command" },
          },
        },
        agentId: "fixture-manager",
        mcpBaseUrl: "http://127.0.0.1:1/manager",
        mcpAuthToken: "fixture-manager-run",
      }),
      resume ? { provider: "codex", sessionId: "thread-1" } : null,
      createTestLogger(),
      async () => server.child,
    );
    try {
      await session.connect();
      await session.startTurn("Discover authorized Manager resources.");
      const requests = server.requests();
      expect(requests.some(({ method }) => method === "skills/list")).toBe(false);
      const native = requests.filter(({ method }) =>
        ["thread/start", "thread/resume", "turn/start"].includes(method),
      );
      expect(native.length).toBeGreaterThanOrEqual(2);
      for (const { params } of native) {
        expect(params).toMatchObject({
          environments: [],
          approvalPolicy: "never",
          config: {
            features: { hooks: false, shell_tool: false, multi_agent: false },
            mcp_servers: {
              amble: {
                enabled_tools: expect.arrayContaining([
                  "manager_discover_context",
                  "manager_repair_task",
                ]),
              },
            },
          },
        });
        expect(JSON.stringify(params)).not.toContain("unsafe-command");
        expect(params).not.toHaveProperty("collaborationMode");
        expect(params).toMatchObject({
          config: {
            mcp_servers: {
              amble: {
                default_tools_approval_mode: "prompt",
                tools: { manager_discover_context: { approval_mode: "approve" } },
              },
            },
          },
        });
      }
      const thread = native.find(({ method }) => method !== "turn/start")!.params;
      expect(thread).not.toHaveProperty("ephemeral");
      server.requestCommandApproval({
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "command",
        command: "unsafe",
        cwd: "/scratch",
        reason: "test",
      });
      expect(await server.waitForCommandApprovalDecision("command")).toEqual({
        decision: "decline",
      });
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
  },
);

test("Manager launch disables ambient sources before initialization and requires its admitted endpoint", () => {
  expect(codexManagerLaunchArgs()).toContain("mcp_servers={}");
  expect(codexManagerLaunchArgs().join(" ")).toContain("hooks=false");
  expect(() =>
    applyCodexManagerRequest({}, { provider: "codex", cwd: "/scratch", managerCoordinator: true }),
  ).toThrow("MANAGER_UNAVAILABLE");
});
