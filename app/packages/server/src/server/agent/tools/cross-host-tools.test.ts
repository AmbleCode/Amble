import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createProviderSnapshotManagerStub } from "../../test-utils/session-stubs.js";
import { createAmbleToolCatalog, type AmbleToolHostDependencies } from "./paseo-tools.js";
import { setAmbleOwnAgent } from "../../../features/safety/amble-permissions/index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

function fixture(
  workspaceId: string | undefined = "source",
  bridgeEnabled = true,
  disabled: boolean | "all" = false,
  callerLabels: Record<string, string> = {},
) {
  let paseoToolPolicy: { enabled?: boolean; disabledTools?: string[] } | undefined;
  if (disabled === "all") paseoToolPolicy = { enabled: false };
  else if (disabled) paseoToolPolicy = { disabledTools: ["cross_host_agent"] };
  const requestAgent = vi.fn(async (request) => ({
    requestId: request.requestId,
    status: "ok",
    serverId: "mac",
    projectId: "project",
    workspaceId: "anchor",
    createdWorkspaceId: "fresh",
  }));
  const dependencies = {
    agentManager: {
      getAgent: () => ({
        id: "caller",
        workspaceId,
        provider: "codex",
        currentModeId: "full-access",
        labels: callerLabels,
      }),
      getPluginTools: () => [],
    },
    agentStorage: { get: async () => null, listAll: async () => [] },
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
    callerAgentId: "caller",
    crossHostAgentBridge: bridgeEnabled ? { requestAgent } : undefined,
    paseoToolPolicy,
    logger: createTestLogger(),
  } as unknown as AmbleToolHostDependencies;
  return { catalog: createAmbleToolCatalog(dependencies), requestAgent };
}
const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) removeTempDirSync(dir);
});

describe("send_file_to_computer", () => {
  function fileFixture() {
    const cwd = createTempDirSync("amble-send-file-", { cleanup: "manual" });
    tempDirs.push(cwd);
    writeFileSync(join(cwd, "build.zip"), "payload");
    const requestAgent = vi.fn(async (request) => ({
      requestId: request.requestId,
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      file: {
        fileName: "build.zip",
        size: 7,
        sha256: "a".repeat(64),
        path: "/Users/me/Downloads/build.zip",
      },
    }));
    const dependencies = {
      agentManager: {
        getAgent: () => ({ id: "caller", workspaceId: "source", cwd }),
        getPluginTools: () => [],
      },
      agentStorage: {},
      providerSnapshotManager: {},
      callerAgentId: "caller",
      crossHostAgentBridge: { requestAgent },
      logger: createTestLogger(),
    } as unknown as AmbleToolHostDependencies;
    return { cwd, requestAgent, catalog: createAmbleToolCatalog(dependencies) };
  }

  it("validates one workspace file and sends its local evidence to the target", async () => {
    const testFixture = fileFixture();
    const result = await testFixture.catalog.executeTool("send_file_to_computer", {
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      path: "build.zip",
    });
    expect(testFixture.requestAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "send_file",
        serverId: "mac",
        projectId: "project",
        workspaceId: "anchor",
        sourcePath: join(testFixture.cwd, "build.zip"),
        fileName: "build.zip",
        size: 7,
      }),
      { agentId: "caller", workspaceId: "source" },
    );
    expect(result.structuredContent).toMatchObject({
      status: "ok",
      file: { fileName: "build.zip", size: 7 },
    });
  });

  it("refuses a path outside the caller workspace before contacting the target", async () => {
    const testFixture = fileFixture();
    await expect(
      testFixture.catalog.executeTool("send_file_to_computer", {
        serverId: "mac",
        projectId: "project",
        workspaceId: "anchor",
        path: "../outside.zip",
      }),
    ).rejects.toThrow();
    expect(testFixture.requestAgent).not.toHaveBeenCalled();
  });
});

describe("cross-host workspace MCP tool", () => {
  it("exposes request handling only through the enabled caller-bound tool catalog", async () => {
    const input = {
      operation: "respond",
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      agentId: "worker",
      permissionRequestId: "permission-1",
      response: { behavior: "allow", selectedActionId: "once" },
    };
    const unrelated = fixture();
    await expect(unrelated.catalog.executeTool("cross_host_agent", input)).rejects.toThrow(
      /descendant agent/,
    );
    expect(unrelated.requestAgent).not.toHaveBeenCalled();
    // The link Amble records on a caller for a helper it started on another computer.
    const enabled = fixture("source", true, false, {
      "amble.cross-host.child.request-1": JSON.stringify({ serverId: "mac", agentId: "worker" }),
    });
    expect(enabled.catalog.tools.has("cross_host_agent")).toBe(true);
    await enabled.catalog.executeTool("cross_host_agent", input);
    expect(enabled.requestAgent).toHaveBeenCalledWith(expect.objectContaining(input), {
      agentId: "caller",
      workspaceId: "source",
    });
    for (const f of [
      fixture("source", false),
      fixture("source", true, true),
      fixture("source", true, "all"),
    ]) {
      expect(f.catalog.tools.has("cross_host_agent")).toBe(false);
      await expect(f.catalog.executeTool("cross_host_agent", input)).rejects.toThrow();
      expect(f.requestAgent).not.toHaveBeenCalled();
    }
  });
  it("rejects permission rule patches before entering the broker", async () => {
    const f = fixture();
    await expect(
      f.catalog.executeTool("cross_host_agent", {
        operation: "respond",
        serverId: "mac",
        projectId: "project",
        workspaceId: "anchor",
        agentId: "worker",
        permissionRequestId: "permission-1",
        response: { behavior: "allow", updatedPermissions: [{ rule: "any" }] },
      }),
    ).rejects.toThrow();
    expect(f.requestAgent).not.toHaveBeenCalled();
  });
  it("passes opt-in pending request reads through the existing caller-bound broker", async () => {
    const { catalog, requestAgent } = fixture();
    await catalog.executeTool("cross_host_agent", {
      operation: "inspect",
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      agentId: "worker",
      includePendingRequests: true,
    });
    expect(requestAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "inspect",
        includePendingRequests: true,
        agentId: "worker",
      }),
      { agentId: "caller", workspaceId: "source" },
    );
    await expect(
      catalog.executeTool("cross_host_agent", {
        operation: "send",
        serverId: "mac",
        projectId: "project",
        workspaceId: "anchor",
        agentId: "worker",
        prompt: "Continue",
        includePendingRequests: true,
      }),
    ).rejects.toThrow();
    expect(requestAgent).toHaveBeenCalledTimes(1);
  });
  it("registers cross-host and CLI schemas in explicit agent manifests without unbound execution", async () => {
    const requestAgent = vi.fn();
    const list = vi.fn();
    const getAgent = vi.fn();
    const dependencies = {
      agentManager: { getAgent, getPluginTools: () => [] },
      agentStorage: {},
      providerSnapshotManager: {},
      schemaScope: "agent",
      crossHostAgentBridge: { requestAgent },
      connectedCliAgents: { list },
      logger: createTestLogger(),
    } as unknown as AmbleToolHostDependencies;
    const manifest = createAmbleToolCatalog(dependencies);
    expect(manifest.getTool("cross_host_agent")).toBeDefined();
    expect(manifest.getTool("list_connected_cli_agents")).toBeDefined();
    await expect(
      manifest.executeTool("cross_host_agent", { operation: "discover" }),
    ).rejects.toThrow("CROSS_HOST_CALLER_REQUIRED");
    await expect(manifest.executeTool("list_connected_cli_agents", {})).rejects.toThrow(
      "CONNECTED_CLI_CALLER_REQUIRED",
    );
    expect(requestAgent).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(getAgent).not.toHaveBeenCalled();
    const publicCatalog = createAmbleToolCatalog({ ...dependencies, schemaScope: undefined });
    expect(publicCatalog.getTool("cross_host_agent")).toBeUndefined();
    expect(publicCatalog.getTool("list_connected_cli_agents")).toBeUndefined();
  });
  it("lets an agent discover candidates without asking the user for identity", async () => {
    const { catalog, requestAgent } = fixture();
    await catalog.executeTool("cross_host_agent", { operation: "discover" });
    expect(requestAgent).toHaveBeenCalledWith(
      { operation: "discover", requestId: expect.any(String) },
      { agentId: "caller", workspaceId: "source" },
    );
  });
  it("requires exact placement for writes even though discovery IDs are optional", async () => {
    const { catalog, requestAgent } = fixture();
    await expect(
      catalog.executeTool("cross_host_agent", {
        operation: "create",
        provider: "codex",
        prompt: "Work",
      }),
    ).rejects.toThrow();
    expect(requestAgent).not.toHaveBeenCalled();
  });
  it("passes launch preferences and safe collaboration through the normal caller-bound broker", async () => {
    const { catalog, requestAgent } = fixture();
    const scope = { serverId: "mac", projectId: "project", workspaceId: "anchor" };
    const settings = { model: "gpt-6.1-sol", modeId: "full-access", thinkingOptionId: "xhigh" };
    await catalog.executeTool("cross_host_agent", {
      ...scope,
      operation: "create",
      provider: "codex",
      prompt: "Work",
      title: "Native input",
      settings,
    });
    expect(requestAgent).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings, title: "Native input" }),
      expect.anything(),
    );
    await catalog.executeTool("cross_host_agent", {
      ...scope,
      operation: "send",
      agentId: "worker",
      prompt: "Update",
      activeTurnBehavior: "steer",
    });
    expect(requestAgent).toHaveBeenLastCalledWith(
      expect.objectContaining({ activeTurnBehavior: "steer" }),
      expect.anything(),
    );
  });
  it("exposes provisioning and preserves the caller-bound identity and retry key", async () => {
    const { catalog, requestAgent } = fixture();
    const requestId = randomUUID();
    const input = {
      operation: "create_workspace",
      requestId,
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      workspaceOptions: { title: "Input check" },
    };
    const result = await catalog.executeTool("cross_host_agent", input);
    expect(requestAgent).toHaveBeenCalledWith(input, { agentId: "caller", workspaceId: "source" });
    expect(result.structuredContent).toMatchObject({ status: "ok", createdWorkspaceId: "fresh" });
  });
  it("rejects filesystem injection before dispatching the provisioning request", async () => {
    const { catalog, requestAgent } = fixture();
    await expect(
      catalog.executeTool("cross_host_agent", {
        operation: "create_workspace",
        serverId: "mac",
        projectId: "project",
        workspaceId: "anchor",
        workspaceOptions: { path: "/outside" },
      }),
    ).rejects.toThrow();
    expect(requestAgent).not.toHaveBeenCalled();
  });
  it("requires a host-managed caller workspace", async () => {
    const { catalog, requestAgent } = fixture("");
    await expect(
      catalog.executeTool("cross_host_agent", {
        operation: "create_workspace",
        serverId: "mac",
        projectId: "project",
        workspaceId: "anchor",
      }),
    ).rejects.toThrow("CROSS_HOST_CALLER_WORKSPACE_REQUIRED");
    expect(requestAgent).not.toHaveBeenCalled();
  });
});

describe("another computer and a chat somebody else wrote into", () => {
  afterEach(() => setAmbleOwnAgent(null));

  function elsewhere() {
    const use = vi.fn(async () => {
      throw new Error("REACHED");
    });
    const execute = vi.fn(async () => ({ result: { status: "ok" }, label: "Mac" }));
    const dependencies = {
      agentManager: {
        getAgent: () => ({ id: "caller", workspaceId: "source", provider: "codex", labels: {} }),
        getPluginTools: () => [],
        canSteer: () => false,
      },
      agentStorage: { get: async () => null, listAll: async () => [] },
      providerSnapshotManager: createProviderSnapshotManagerStub().manager,
      callerAgentId: "caller",
      serverId: "local",
      hosts: () => ({ use, directory: async () => ({ hosts: [] }) }),
      workOnThisComputerBroker: { execute, listComputers: () => [] },
      logger: createTestLogger(),
    } as unknown as AmbleToolHostDependencies;
    return { use, execute, catalog: createAmbleToolCatalog(dependencies) };
  }
  const create = {
    serverId: "mac",
    title: "Help",
    provider: "codex/gpt-5.4",
    initialPrompt: "Go",
    workspaceId: "anchor",
  };

  it("sends no work there, and that computer asks before a command", async () => {
    setAmbleOwnAgent(async () => false);
    const f = elsewhere();
    for (const [name, input] of [
      ["create_agent", create],
      ["send_agent_prompt", { serverId: "mac", agentId: "far", prompt: "Go" }],
    ] as const) {
      const response = await f.catalog.executeTool(name, input);
      expect(response.isError).toBe(true);
      expect(JSON.stringify(response.structuredContent)).toContain(
        "CROSS_HOST_OWNER_CHAT_REQUIRED",
      );
    }
    expect(f.use).not.toHaveBeenCalled();
    await f.catalog.executeTool("work_computer_run_command", { computer: "mac", command: "ls" });
    expect(f.execute).toHaveBeenCalledWith(
      "mac",
      expect.anything(),
      expect.objectContaining({ ownerAgent: false }),
    );
  });

  it("reaches the other computer for the owner's own chat", async () => {
    setAmbleOwnAgent(async () => true);
    const f = elsewhere();
    await f.catalog.executeTool("send_agent_prompt", {
      serverId: "mac",
      agentId: "far",
      prompt: "Go",
    });
    expect(f.use).toHaveBeenCalled();
    await f.catalog.executeTool("work_computer_run_command", { computer: "mac", command: "ls" });
    expect(f.execute).toHaveBeenCalledWith(
      "mac",
      expect.anything(),
      expect.objectContaining({ ownerAgent: true }),
    );
  });
});
