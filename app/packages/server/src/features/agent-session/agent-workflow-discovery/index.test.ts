import { describe, expect, it, vi } from "vitest";
import { registerAgentWorkflowDiscoveryTools } from "./index.js";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";

function fixture(enabled = true) {
  const handlers = new Map<
    string,
    (args: unknown, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>
  >();
  let caller: { id: string; workspaceId: string; cwd: string } | null = {
    id: "a",
    workspaceId: "w",
    cwd: "C:/private/project",
  };
  const execute = vi.fn(async () => ({
    requestId: "r",
    ok: false as const,
    error: { code: "browser_unsupported" as const, message: "unsupported", retryable: false },
  }));
  registerAgentWorkflowDiscoveryTools({
    registerTool: (name: string, _config: PaseoToolConfig, handler) => {
      handlers.set(name, handler);
    },
    callerAgentId: "a",
    resolveCallerAgent: () => caller,
    getSessionToolNames: () => ["get_capabilities", "list_workspace_scripts"],
    ...(enabled ? { broker: { execute } } : {}),
  });
  return {
    handlers,
    execute,
    setCaller: (value: typeof caller) => {
      caller = value;
    },
  };
}
describe("current session capability map", () => {
  it("reports actual filtered names and explicit unsupported UI without leaking cwd", async () => {
    const test = fixture();
    const result = await test.handlers.get("get_capabilities")!({}, {});
    expect(result.structuredContent).toMatchObject({
      workspaceId: "w",
      tools: { status: "available", names: ["get_capabilities", "list_workspace_scripts"] },
      ui: { status: "unsupported", targets: [] },
    });
    expect(JSON.stringify(result)).not.toContain("C:/private");
    expect(test.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: "a",
        workspaceId: "w",
        command: { command: "list_workflow_targets", args: {} },
      }),
    );
  });
  it("retains discovery when UI tools are disabled without registering actions", async () => {
    const test = fixture(false);
    expect([...test.handlers.keys()]).toEqual(["get_capabilities"]);
    expect((await test.handlers.get("get_capabilities")!({}, {})).structuredContent).toMatchObject({
      ui: { status: "disabled" },
    });
  });
  it("denies absent or mismatched caller before dispatch", async () => {
    const test = fixture();
    test.setCaller(null);
    expect((await test.handlers.get("get_capabilities")!({}, {})).isError).toBe(true);
    test.setCaller({ id: "other", workspaceId: "w", cwd: "p" });
    expect((await test.handlers.get("open_workflow")!({ targetId: "t" }, {})).isError).toBe(true);
    expect(test.execute).not.toHaveBeenCalled();
  });
});
