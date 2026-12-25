import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectedCliAgentError, ConnectedCliAgentService } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => removeTempDir(dir)));
});

async function harness(overrides?: { write?: () => Promise<void> }) {
  const ambleHome = await createTempDir("amble-connected-cli-test-", { cleanup: "manual" });
  directories.push(ambleHome);
  const workspace = {
    workspaceId: "w1",
    projectId: "p1",
    cwd: join(ambleHome, "project"),
    archivedAt: null,
  };
  const project = { id: "p1", archivedAt: null as string | null };
  const sessions = [
    {
      provider: "codex",
      providerHandleId: "s1",
      cwd: workspace.cwd,
      title: "Existing work",
      firstPromptPreview: null,
      lastPromptPreview: null,
      lastActivityAt: new Date("2026-09-22T12:00:00.000Z"),
    },
  ];
  const createTerminal = vi.fn(async () => ({ id: "t1", getExitInfo: () => null }));
  const killTerminalAndWait = vi.fn(async () => undefined);
  const terminal = {
    id: "t1",
    name: "Unity CLI",
    cwd: workspace.cwd,
    workspaceId: "w1",
    getExitInfo: () => null,
  };
  const options = {
    ambleHome,
    workspaceRegistry: { get: vi.fn(async (id: string) => (id === "w1" ? workspace : null)) },
    projectRegistry: { get: vi.fn(async (id: string) => (id === "p1" ? project : null)) },
    agentManager: { listImportableSessions: vi.fn(async () => ({ sessions, providerErrors: [] })) },
    agentStorage: { listByProviderSession: vi.fn(async () => []) },
    terminalManager: {
      getTerminal: vi.fn((id: string) => (id === "t1" ? terminal : undefined)),
      getTerminals: vi.fn(async () => [terminal]),
      createTerminal,
      killTerminalAndWait,
    },
    daemonConfigStore: {
      get: vi.fn(() => ({ terminalProfiles: undefined, providers: {} as Record<string, unknown> })),
    },
    resolveExecutable: vi.fn(async (command: string): Promise<string | null> => command),
    now: () => new Date("2026-09-22T13:00:00.000Z"),
    ...(overrides?.write ? { write: overrides.write } : {}),
  };
  return {
    service: new ConnectedCliAgentService(options as never),
    options,
    workspace,
    project,
    sessions,
    terminal,
    createTerminal,
    killTerminalAndWait,
    ambleHome,
  };
}

describe("connected CLI work", () => {
  it("finds known and saved CLI commands without launching a terminal or reading sessions", async () => {
    const h = await harness();
    h.options.daemonConfigStore.get.mockReturnValue({
      terminalProfiles: [{ id: "custom", name: "Custom tool", command: "custom" }],
      providers: {},
    } as never);
    const locate = vi.fn(async (command: string) =>
      command === "custom" ? ("found" as const) : ("not-found" as const),
    );
    const service = new ConnectedCliAgentService({ ...h.options, locateCliTool: locate } as never);
    expect(await service.findTools()).toContainEqual({
      name: "Custom tool",
      command: "custom",
      status: "found",
    });
    expect(await service.findTools("other")).toEqual([
      { name: "other", command: "other", status: "not-found" },
    ]);
    expect(h.createTerminal).not.toHaveBeenCalled();
    expect(h.options.agentManager.listImportableSessions).not.toHaveBeenCalled();
    expect(h.options.resolveExecutable).not.toHaveBeenCalled();
  });
  it("locates Amble-managed native commands while returning only the configured prefix", async () => {
    const h = await harness();
    h.options.daemonConfigStore.get.mockReturnValue({
      terminalProfiles: undefined,
      providers: { codex: { command: ["C:/private/runtime/node.exe", "C:/private/codex.js"] } },
    });
    const locate = vi.fn(async () => "found" as const);
    const service = new ConnectedCliAgentService({ ...h.options, locateCliTool: locate } as never);
    expect(await service.findTools("codex")).toEqual([
      { name: "codex", command: "codex", status: "found" },
    ]);
    expect(locate).toHaveBeenCalledWith("C:/private/runtime/node.exe");
  });
  it("connects only a session detected in the selected workspace and persists only reviewed metadata", async () => {
    const h = await harness();
    const input = {
      workspaceId: "w1",
      provider: "codex" as const,
      providerHandleId: "s1",
      taskSummary: "Review the editor",
    };
    const entries = await h.service.connect(input);
    expect(entries).toMatchObject([
      {
        origin: "discovered-session",
        workspaceId: "w1",
        projectId: "p1",
        status: "recent",
        taskSummary: input.taskSummary,
      },
    ]);
    const stored = await readFile(join(h.ambleHome, "connected-cli-agents.json"), "utf8");
    expect(stored).not.toContain("firstPromptPreview");
    expect(stored).not.toContain("Existing work");
    await expect(h.service.connect(input)).rejects.toMatchObject({
      code: "CLI_AGENT_ALREADY_CONNECTED",
    });
    expect(await new ConnectedCliAgentService(h.options as never).list("w1")).toHaveLength(1);
    expect(await h.service.disconnect(entries[0]!.id)).toEqual([]);
    expect(await h.service.connect(input)).toHaveLength(1);
  });

  it("rejects another workspace, vanished sessions, and already managed handles", async () => {
    const h = await harness();
    const input = {
      workspaceId: "w1",
      provider: "codex" as const,
      providerHandleId: "s1",
      taskSummary: "Review",
    };
    h.sessions[0]!.cwd = join(h.ambleHome, "other-project");
    await expect(h.service.connect(input)).rejects.toMatchObject({
      code: "CLI_AGENT_SESSION_MISSING",
    });
    h.sessions[0]!.cwd = h.workspace.cwd;
    h.options.agentStorage.listByProviderSession.mockResolvedValueOnce([
      { archivedAt: null },
    ] as never);
    await expect(h.service.connect(input)).rejects.toMatchObject({
      code: "CLI_AGENT_ALREADY_MANAGED",
    });
    h.options.agentStorage.listByProviderSession.mockResolvedValueOnce([
      { archivedAt: null },
    ] as never);
    expect((await h.service.discover("w1")).sessions).toEqual([]);
    await expect(h.service.connect({ ...input, workspaceId: "missing" })).rejects.toMatchObject({
      code: "CLI_AGENT_WORKSPACE_UNAVAILABLE",
    });
  });

  it("rejects archived or missing parent projects and hides existing links", async () => {
    const h = await harness();
    await h.service.connect({
      workspaceId: "w1",
      provider: "codex",
      providerHandleId: "s1",
      taskSummary: "Review",
    });
    h.project.archivedAt = "2026-09-22T14:00:00.000Z";
    expect(await h.service.list()).toEqual([]);
    await expect(h.service.discover("w1")).rejects.toMatchObject({
      code: "CLI_AGENT_WORKSPACE_UNAVAILABLE",
    });
    await expect(
      h.service.start({ workspaceId: "w1", profileId: "codex", taskSummary: "Review" }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_WORKSPACE_UNAVAILABLE" });
    expect(h.createTerminal).not.toHaveBeenCalled();
    h.project.archivedAt = null;
    h.options.projectRegistry.get.mockResolvedValue(null);
    expect(await h.service.list()).toEqual([]);
    await expect(
      h.service.attachTerminal({ workspaceId: "w1", terminalId: "t1", taskSummary: "Review" }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_WORKSPACE_UNAVAILABLE" });
  });

  it("reports stale, missing, unavailable and archived workspace truthfully", async () => {
    const h = await harness();
    const input = {
      workspaceId: "w1",
      provider: "codex" as const,
      providerHandleId: "s1",
      taskSummary: "Review",
    };
    await h.service.connect(input);
    h.sessions[0]!.lastActivityAt = new Date("2026-09-20T12:00:00.000Z");
    expect((await h.service.list())[0]?.status).toBe("stale");
    h.sessions.splice(0);
    expect((await h.service.list())[0]?.status).toBe("missing");
    h.options.agentManager.listImportableSessions.mockResolvedValueOnce({
      sessions: [],
      providerErrors: [{ provider: "codex", message: "not installed" }],
    } as never);
    expect((await h.service.list())[0]?.status).toBe("unavailable");
    h.workspace.archivedAt = "2026-09-22T14:00:00.000Z" as never;
    expect(await h.service.list()).toEqual([]);
  });

  it("discovers once for several connected sessions in the same workspace", async () => {
    const h = await harness();
    h.sessions.push({ ...h.sessions[0]!, providerHandleId: "s2" });
    await h.service.connect({
      workspaceId: "w1",
      provider: "codex",
      providerHandleId: "s1",
      taskSummary: "First",
    });
    await h.service.connect({
      workspaceId: "w1",
      provider: "codex",
      providerHandleId: "s2",
      taskSummary: "Second",
    });
    h.options.agentManager.listImportableSessions.mockClear();
    expect(await h.service.list()).toHaveLength(2);
    expect(h.options.agentManager.listImportableSessions).toHaveBeenCalledTimes(1);
  });

  it("starts a supported saved CLI profile without inventing a model or prompt and leaves stop to the terminal owner", async () => {
    const h = await harness();
    const entries = await h.service.start({
      workspaceId: "w1",
      profileId: "codex",
      taskSummary: "Investigate logs",
    });
    expect(h.createTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "codex",
        args: [],
        cwd: h.workspace.cwd,
        workspaceId: "w1",
      }),
    );
    expect(entries[0]).toMatchObject({
      origin: "amble-terminal",
      status: "terminal-open",
      terminalId: "t1",
    });
    await h.service.disconnect(entries[0]!.id);
    expect(h.killTerminalAndWait).not.toHaveBeenCalled();
    await expect(
      h.service.start({ workspaceId: "w1", profileId: "unknown", taskSummary: "Investigate" }),
    ).rejects.toBeInstanceOf(ConnectedCliAgentError);
  });

  it("uses the shipped Claude, OpenCode and Pi profile forms without empty prompt flags", async () => {
    for (const provider of ["claude", "opencode", "pi"] as const) {
      const h = await harness();
      const entries = await h.service.start({
        workspaceId: "w1",
        profileId: provider,
        taskSummary: "Investigate",
      });
      expect(h.createTerminal).toHaveBeenCalledWith(
        expect.objectContaining({ command: provider, args: [] }),
      );
      expect(entries[0]?.provider).toBe(provider);
    }
  });

  it("starts a saved project tool in the selected workspace without a provider override", async () => {
    const h = await harness();
    h.options.daemonConfigStore.get.mockReturnValue({
      terminalProfiles: [
        {
          id: "unity",
          name: "Unity CLI",
          command: "C:/tools/Unity.exe",
          args: ["-batchmode", "-projectPath", "."],
        },
      ],
      providers: { codex: { command: ["C:/amble/node.exe", "C:/amble/codex.js"] } },
    });
    const entries = await h.service.start({
      workspaceId: "w1",
      profileId: "unity",
      taskSummary: "Import assets",
    });
    expect(h.createTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "C:/tools/Unity.exe",
        args: ["-batchmode", "-projectPath", "."],
        cwd: h.workspace.cwd,
        workspaceId: "w1",
      }),
    );
    expect(entries[0]).toMatchObject({
      provider: "Unity CLI",
      origin: "amble-terminal",
      projectId: "p1",
      status: "terminal-open",
    });
    expect((await new ConnectedCliAgentService(h.options as never).list("w1"))[0]?.provider).toBe(
      "Unity CLI",
    );
  });

  it("attaches an existing Amble terminal only in its own live workspace", async () => {
    const h = await harness();
    expect((await h.service.discover("w1")).terminals).toMatchObject([
      { id: "t1", name: "Unity CLI", connected: false },
    ]);
    const entries = await h.service.attachTerminal({
      workspaceId: "w1",
      terminalId: "t1",
      taskSummary: "Import assets",
    });
    expect(entries[0]).toMatchObject({
      origin: "existing-terminal",
      provider: "Unity CLI",
      terminalId: "t1",
      projectId: "p1",
    });
    expect((await h.service.discover("w1")).terminals[0]?.connected).toBe(true);
    await expect(
      h.service.attachTerminal({ workspaceId: "w1", terminalId: "t1", taskSummary: "Again" }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_ALREADY_CONNECTED" });
    await h.service.disconnect(entries[0]!.id);
    expect(h.killTerminalAndWait).not.toHaveBeenCalled();
    h.terminal.workspaceId = "different";
    await expect(
      h.service.attachTerminal({ workspaceId: "w1", terminalId: "t1", taskSummary: "Foreign" }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_TERMINAL_MISSING" });
    h.terminal.workspaceId = "w1";
    h.terminal.cwd = join(h.ambleHome, "other-project");
    await expect(
      h.service.attachTerminal({ workspaceId: "w1", terminalId: "t1", taskSummary: "Foreign" }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_TERMINAL_MISSING" });
  });

  it("keeps open workspace terminals discoverable when AI provider scanning fails", async () => {
    const h = await harness();
    h.options.agentManager.listImportableSessions.mockRejectedValueOnce(
      new Error("provider offline"),
    );
    const discovered = await h.service.discover("w1");
    expect(discovered.sessions).toEqual([]);
    expect(discovered.providerErrors).toHaveLength(1);
    expect(discovered.terminals).toMatchObject([{ id: "t1", name: "Unity CLI", connected: false }]);
  });

  it("uses Amble's managed provider runtime and environment for a bare CLI profile", async () => {
    const h = await harness();
    h.options.daemonConfigStore.get.mockReturnValue({
      terminalProfiles: undefined,
      providers: {
        codex: { command: ["C:/amble/node.exe", "C:/amble/codex.js"], env: { PATH: "C:/amble" } },
      },
    });
    await h.service.start({ workspaceId: "w1", profileId: "codex", taskSummary: "Investigate" });
    expect(h.options.resolveExecutable).toHaveBeenCalledWith("C:/amble/node.exe");
    expect(h.createTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "C:/amble/node.exe",
        args: ["C:/amble/codex.js"],
        env: { PATH: "C:/amble" },
      }),
    );
  });

  it("preserves an explicit saved profile executable instead of replacing it with provider config", async () => {
    const h = await harness();
    h.options.daemonConfigStore.get.mockReturnValue({
      terminalProfiles: [
        {
          id: "custom-codex",
          name: "Custom Codex",
          command: "C:/tools/codex.exe",
          args: ["--profile", "review"],
        },
      ],
      providers: { codex: { command: ["C:/amble/node.exe", "C:/amble/codex.js"] } },
    });
    await h.service.start({ workspaceId: "w1", profileId: "custom-codex", taskSummary: "Review" });
    expect(h.options.resolveExecutable).toHaveBeenCalledWith("C:/tools/codex.exe");
    expect(h.createTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "C:/tools/codex.exe",
        args: ["--profile", "review"],
      }),
    );
  });

  it("does not create a terminal when its configured CLI is missing", async () => {
    const h = await harness();
    h.options.resolveExecutable.mockResolvedValue(null);
    await expect(
      h.service.start({ workspaceId: "w1", profileId: "codex", taskSummary: "Investigate" }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_BINARY_MISSING" });
    expect(h.createTerminal).not.toHaveBeenCalled();
  });

  it("rejects a whitespace-only work summary before persisting or launching", async () => {
    const h = await harness();
    await expect(
      h.service.connect({
        workspaceId: "w1",
        provider: "codex",
        providerHandleId: "s1",
        taskSummary: "  ",
      }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_SUMMARY_REQUIRED" });
    await expect(
      h.service.start({ workspaceId: "w1", profileId: "codex", taskSummary: "  " }),
    ).rejects.toMatchObject({ code: "CLI_AGENT_SUMMARY_REQUIRED" });
    expect(h.createTerminal).not.toHaveBeenCalled();
    expect(await h.service.list()).toEqual([]);
  });

  it("deduplicates a replayed launch request and distinguishes a lost terminal from a known exit", async () => {
    const h = await harness();
    const input = {
      workspaceId: "w1",
      profileId: "codex",
      taskSummary: "Investigate",
      requestId: "request-1",
    };
    expect((await h.service.start(input))[0]?.status).toBe("terminal-open");
    await h.service.start(input);
    expect(h.createTerminal).toHaveBeenCalledTimes(1);
    h.options.terminalManager.getTerminal.mockReturnValueOnce(undefined);
    expect((await h.service.list())[0]?.status).toBe("terminal-missing");
  });

  it("kills a newly created terminal when recording its link fails", async () => {
    const h = await harness({
      write: async () => {
        throw new Error("disk failure");
      },
    });
    await expect(
      h.service.start({ workspaceId: "w1", profileId: "codex", taskSummary: "Investigate" }),
    ).rejects.toThrow("disk failure");
    expect(h.killTerminalAndWait).toHaveBeenCalledWith("t1");
    expect(await h.service.list()).toEqual([]);
  });
});
