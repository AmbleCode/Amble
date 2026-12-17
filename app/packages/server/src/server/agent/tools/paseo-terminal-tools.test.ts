import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { TerminalActivity } from "@getpaseo/protocol/terminal-activity";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { TerminalActivityExplain } from "../../../terminal/terminal-activity-explain.js";
import type { TerminalSession } from "../../../terminal/terminal.js";
import type { PaseoToolHostDependencies } from "./paseo-tools.js";
import { createPaseoToolCatalog } from "./paseo-tools.js";

interface FixtureOptions {
  callerAgentId?: string;
  topLevel?: boolean;
  modeId?: string;
  owner?: { kind: "device"; principalId: string };
  permissions?: readonly string[];
  activity?: TerminalActivity | null;
  terminalWorkspaceId?: string;
  terminalCwd?: string;
  terminalId?: string;
}

const WORKSPACE_ID = "workspace-1";
const WORKSPACE_ROOT = resolve("amble-workspace-root");
const SUBDIR = join(WORKSPACE_ROOT, "sub");

function createFixture(options: FixtureOptions = {}) {
  const terminalId = options.terminalId ?? "terminal-1";
  const terminalWorkspaceId = options.terminalWorkspaceId ?? WORKSPACE_ID;
  const terminalCwd = options.terminalCwd ?? SUBDIR;
  const activity = options.activity === undefined ? null : options.activity;
  const send = vi.fn();
  const explain: TerminalActivityExplain = {
    terminalId,
    name: "Terminal 1",
    cwd: terminalCwd,
    workspaceId: terminalWorkspaceId,
    activity,
    activitySource: "screen",
    hookActivityAuthority: false,
    screenActivitySource: true,
    detectedAgent: "grok",
    foregroundProcess: { pid: 12, name: "grok", commandLine: "grok" },
    detection: {
      agent: "grok",
      state: "idle",
      manifestSource: "bundled",
      matchedRule: null,
      screenDetectionSkipped: false,
      visibleIdle: false,
      visibleBlocker: false,
      visibleWorking: false,
      skipStateUpdate: false,
      skippedUpdateReason: null,
      fallbackReason: "default_known_agent_idle_fallback",
      evaluatedRules: [],
      warning: null,
      manifestVersion: "2026.10.05.1",
    },
  };
  const terminal = {
    id: terminalId,
    name: "Terminal 1",
    cwd: terminalCwd,
    workspaceId: terminalWorkspaceId,
    send,
    getReplayPreamble: () => "",
    getActivity: () => activity,
    explainActivity: () => explain,
  } as unknown as TerminalSession;

  const terminalManager = {
    getTerminal: vi.fn((id: string) => (id === terminalId ? terminal : undefined)),
    getTerminals: vi.fn(async () => [terminal]),
    createTerminal: vi.fn(async () => terminal),
    captureTerminal: vi.fn(async () => ({ lines: ["line"], totalLines: 1 })),
    killTerminalAndWait: vi.fn(async () => undefined),
    explainTerminalActivity: vi.fn(async () => explain),
    listDirectories: () => [WORKSPACE_ROOT, resolve("other-workspace")],
  };

  const callerAgent = {
    id: options.callerAgentId ?? "agent-1",
    provider: "claude",
    cwd: WORKSPACE_ROOT,
    workspaceId: WORKSPACE_ID,
    currentModeId: options.modeId ?? "default",
    availableModes: [
      { id: "default", label: "Default" },
      { id: "plan", label: "Plan", colorTier: "planning" },
      { id: "read-only", label: "Read only", permissionTier: "planning" },
    ],
    owner: options.owner,
    labels: {},
    config: {},
    effectiveOptions: {},
    lifecycle: "idle",
  };

  const dependencies = {
    agentManager: {
      getAgent: (id: string) => (id === callerAgent.id ? callerAgent : null),
      getPluginTools: () => [],
      isManagerCoordinator: () => false,
    },
    agentStorage: {},
    providerSnapshotManager: {},
    terminalManager: terminalManager as unknown as TerminalManager,
    workspaceRegistry: {
      get: async (id: string) =>
        id === WORKSPACE_ID ? { workspaceId: WORKSPACE_ID, cwd: WORKSPACE_ROOT } : null,
    },
    callerAgentId: options.topLevel ? undefined : callerAgent.id,
    callerPrincipalPermissions: options.permissions ? () => options.permissions! : undefined,
    logger: createTestLogger(),
  } as unknown as PaseoToolHostDependencies;

  const catalog = createPaseoToolCatalog(dependencies);
  return { catalog, terminalId, send, terminalManager, explain, callerAgent };
}

describe("agent terminal tools authority", () => {
  it("reads, types and explains a terminal inside the caller workspace", async () => {
    const { catalog, terminalId, send, explain } = createFixture();
    const captured = await catalog.executeTool("capture_terminal", { terminalId });
    expect(captured.structuredContent).toMatchObject({ lines: ["line"] });

    await catalog.executeTool("send_terminal_keys", { terminalId, keys: "Enter" });
    expect(send).toHaveBeenCalledWith({ type: "input", data: "\r" });

    const explained = await catalog.executeTool("explain_terminal_activity", { terminalId });
    expect(explained.structuredContent).toEqual(explain);
  });

  it("rejects a terminal outside the agent workspace authority", async () => {
    const otherWorkspace = createFixture({ terminalWorkspaceId: "workspace-2" });
    await expect(
      otherWorkspace.catalog.executeTool("capture_terminal", { terminalId: "terminal-1" }),
    ).rejects.toThrow("TERMINAL_WORKSPACE_DENIED");
    await expect(
      otherWorkspace.catalog.executeTool("send_terminal_keys", {
        terminalId: "terminal-1",
        keys: "x",
      }),
    ).rejects.toThrow("TERMINAL_WORKSPACE_DENIED");
    await expect(
      otherWorkspace.catalog.executeTool("explain_terminal_activity", { terminalId: "terminal-1" }),
    ).rejects.toThrow("TERMINAL_WORKSPACE_DENIED");

    const outsideCwd = createFixture({ terminalCwd: resolve("outside-root") });
    await expect(
      outsideCwd.catalog.executeTool("send_terminal_keys", {
        terminalId: "terminal-1",
        keys: "x",
      }),
    ).rejects.toThrow("TERMINAL_WORKSPACE_DENIED");
  });

  it("never types into a terminal waiting on a human approval", async () => {
    const waiting = createFixture({
      activity: {
        state: "attention",
        attentionReason: "needs_input",
        changedAt: 1,
      },
    });
    await expect(
      waiting.catalog.executeTool("send_terminal_keys", { terminalId: "terminal-1", keys: "y" }),
    ).rejects.toThrow("TERMINAL_WAITING_FOR_APPROVAL");
    expect(waiting.send).not.toHaveBeenCalled();
    await expect(
      waiting.catalog.executeTool("capture_terminal", { terminalId: "terminal-1" }),
    ).resolves.toMatchObject({ structuredContent: { lines: ["line"] } });
  });

  it("never types while the screen still shows a prompt, even once attention is cleared", async () => {
    const { catalog, terminalId, send, explain } = createFixture({ activity: null });
    explain.detection!.state = "blocked";
    await expect(
      catalog.executeTool("send_terminal_keys", { terminalId, keys: "y" }),
    ).rejects.toThrow("TERMINAL_WAITING_FOR_APPROVAL");
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses a calling agent that is no longer known", async () => {
    const { catalog, terminalId, send, callerAgent } = createFixture();
    callerAgent.id = "gone";
    await expect(
      catalog.executeTool("send_terminal_keys", { terminalId, keys: "x" }),
    ).rejects.toThrow("not found");
    await expect(catalog.executeTool("capture_terminal", { terminalId })).rejects.toThrow(
      "not found",
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("enforces the caller's read-only permission mode", async () => {
    const planning = createFixture({ modeId: "plan" });
    await expect(
      planning.catalog.executeTool("send_terminal_keys", { terminalId: "terminal-1", keys: "x" }),
    ).rejects.toThrow("TERMINAL_READ_ONLY_MODE");
    await expect(planning.catalog.executeTool("create_terminal", {})).rejects.toThrow(
      "TERMINAL_READ_ONLY_MODE",
    );
    await expect(
      planning.catalog.executeTool("capture_terminal", { terminalId: "terminal-1" }),
    ).resolves.toBeDefined();

    const acpPlan = createFixture({
      modeId: "https://agentclientprotocol.com/protocol/session-modes#plan",
    });
    await expect(
      acpPlan.catalog.executeTool("send_terminal_keys", { terminalId: "terminal-1", keys: "x" }),
    ).rejects.toThrow("TERMINAL_READ_ONLY_MODE");
    await expect(
      acpPlan.catalog.executeTool("explain_terminal_activity", { terminalId: "terminal-1" }),
    ).resolves.toBeDefined();
  });

  it("enforces Owner and Viewer principal permissions for a device-owned agent", async () => {
    const viewer = createFixture({
      owner: { kind: "device", principalId: "principal-1" },
      permissions: ["workspace.read"],
    });
    await expect(
      viewer.catalog.executeTool("capture_terminal", { terminalId: "terminal-1" }),
    ).resolves.toBeDefined();
    await expect(
      viewer.catalog.executeTool("send_terminal_keys", { terminalId: "terminal-1", keys: "x" }),
    ).rejects.toThrow("TERMINAL_VIEWER_READ_ONLY");
    await expect(viewer.catalog.executeTool("create_terminal", {})).rejects.toThrow(
      "TERMINAL_VIEWER_READ_ONLY",
    );

    const owner = createFixture({
      owner: { kind: "device", principalId: "principal-1" },
      permissions: ["workspace.read", "workspace.write"],
    });
    await owner.catalog.executeTool("send_terminal_keys", { terminalId: "terminal-1", keys: "x" });
    expect(owner.send).toHaveBeenCalled();
  });

  it("scopes agent list_terminals to its workspace and refuses all", async () => {
    const { catalog, terminalId } = createFixture();
    const listed = await catalog.executeTool("list_terminals", {});
    expect(listed.structuredContent).toEqual({
      terminals: [{ id: terminalId, name: "Terminal 1", cwd: SUBDIR }],
    });
    await expect(catalog.executeTool("list_terminals", { all: true })).rejects.toThrow(
      /owner session/,
    );
  });

  it("lets an owner-level caller explain any terminal but still blocks approval typing", async () => {
    const owner = createFixture({
      topLevel: true,
      terminalWorkspaceId: "workspace-2",
      activity: { state: "idle", attentionReason: "needs_input", changedAt: 1 },
    });
    await expect(
      owner.catalog.executeTool("explain_terminal_activity", { terminalId: "terminal-1" }),
    ).resolves.toMatchObject({ structuredContent: { terminalId: "terminal-1" } });
    await expect(
      owner.catalog.executeTool("send_terminal_keys", { terminalId: "terminal-1", keys: "x" }),
    ).rejects.toThrow("TERMINAL_WAITING_FOR_APPROVAL");
  });
});
