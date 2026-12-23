import { realpath } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { TerminalSession } from "../../../terminal/terminal.js";
import { createRemoteTerminalHost, createRemoteTerminalTools } from "./terminal-tools.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function fixture() {
  const cwd = await realpath(await createTempDir("amble-remote-terminal-", { cleanup: "manual" }));
  roots.push(cwd);
  const sessions = new Map<string, TerminalSession>();
  const send = vi.fn();
  let nextId = 0;
  const manager = {
    createTerminal: vi.fn(async (options: { cwd: string; workspaceId: string; name?: string }) => {
      const id = `terminal-${++nextId}`;
      const terminal = {
        id,
        cwd: options.cwd,
        workspaceId: options.workspaceId,
        name: options.name ?? id,
        send,
        getReplayPreamble: () => "\u001b[?1h",
      } as unknown as TerminalSession;
      sessions.set(id, terminal);
      return terminal;
    }),
    getTerminal: vi.fn((id: string) => sessions.get(id)),
    getTerminals: vi.fn(async (_cwd: string, options: { workspaceId?: string }) =>
      [...sessions.values()].filter((session) => session.workspaceId === options.workspaceId),
    ),
    captureTerminal: vi.fn(async () => ({ lines: ["terminal output"], totalLines: 1 })),
    killTerminalAndWait: vi.fn(async (id: string) => {
      sessions.delete(id);
    }),
  };
  const state = {
    workspaceActive: true,
    projectActive: true,
    grant: true,
    principalActive: true,
  };
  const requirePrincipal = vi.fn((id: string) => {
    if (id !== "developer-1" || !state.principalActive) throw new Error("OWNER_CREDENTIAL_DENIED");
    return {
      permissions: state.grant ? ["workspace.write"] : ["workspace.read"],
      developer: { projectIds: state.grant ? ["project-1"] : [] },
    };
  });
  const host = createRemoteTerminalHost({
    manager: manager as unknown as TerminalManager,
    getAgent: (id) =>
      id === "agent-1"
        ? {
            cwd,
            workspaceId: "workspace-1",
            owner: { kind: "device" as const, principalId: "developer-1" },
          }
        : null,
    getWorkspace: async (id) =>
      id === "workspace-1" && state.workspaceActive
        ? { cwd, projectId: "project-1", archivedAt: null }
        : null,
    getProject: async (id) =>
      id === "project-1" && state.projectActive ? { archivedAt: null } : null,
    requirePrincipal,
  });
  const tools = createRemoteTerminalTools({
    host,
    agentId: "agent-1",
    workspaceId: "workspace-1",
    cwd,
    assertActive: () => {},
  });
  return { cwd, sessions, send, manager, state, requirePrincipal, tools, host };
}

test("terminal tools use the live Developer project grant and only their execution workspace", async () => {
  const { cwd, manager, state, requirePrincipal, tools } = await fixture();
  const created = JSON.parse(
    (await tools.executeTool("create_terminal", { name: "Project" })).content,
  );
  expect(manager.createTerminal).toHaveBeenCalledWith({
    cwd,
    workspaceId: "workspace-1",
    name: "Project",
  });
  expect(requirePrincipal).toHaveBeenCalledWith("developer-1");
  expect(JSON.parse((await tools.executeTool("list_terminals", {})).content).terminals).toEqual([
    { id: created.id, name: "Project", cwd },
  ]);
  await tools.executeTool("send_terminal_keys", { terminalId: created.id, keys: "Enter" });
  expect(manager.getTerminal(created.id)?.send).toHaveBeenCalledWith({ type: "input", data: "\r" });
  expect(
    JSON.parse((await tools.executeTool("capture_terminal", { terminalId: created.id })).content)
      .lines,
  ).toEqual(["terminal output"]);
  state.grant = false;
  await expect(
    tools.executeTool("send_terminal_keys", { terminalId: created.id, keys: "x" }),
  ).rejects.toThrow("REMOTE_TERMINAL_DENIED");
  expect(manager.getTerminal(created.id)).toBeDefined();
  await tools.close();
  expect(manager.killTerminalAndWait).toHaveBeenCalledWith(created.id);
});

test("current Owner can control the same agent's terminal after its device creator is revoked", async () => {
  const { tools, state, requirePrincipal, manager } = await fixture();
  state.principalActive = false;
  const created = JSON.parse(
    (
      await tools.executeTool("create_terminal", { name: "Owner work" }, undefined, {
        kind: "owner",
      })
    ).content,
  );
  expect(requirePrincipal).not.toHaveBeenCalled();
  await expect(
    tools.executeTool("send_terminal_keys", { terminalId: created.id, keys: "x" }),
  ).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  await tools.executeTool("kill_terminal", { terminalId: created.id }, undefined, {
    kind: "owner",
  });
  expect(manager.killTerminalAndWait).toHaveBeenCalledWith(created.id);
  await tools.close();
});

test("foreign terminal IDs are denied while same-workspace terminals can be read and typed", async () => {
  const { cwd, manager, sessions, send, tools } = await fixture();
  sessions.set("shared", {
    id: "shared",
    cwd,
    workspaceId: "workspace-1",
    name: "Human terminal",
    send,
    getReplayPreamble: () => "",
  } as unknown as TerminalSession);
  sessions.set("foreign", {
    id: "foreign",
    cwd,
    workspaceId: "workspace-2",
    name: "Other project",
  } as TerminalSession);
  const created = JSON.parse((await tools.executeTool("create_terminal", {})).content);
  expect(
    JSON.parse((await tools.executeTool("capture_terminal", { terminalId: "shared" })).content)
      .lines,
  ).toEqual(["terminal output"]);
  await tools.executeTool("send_terminal_keys", { terminalId: "shared", keys: "Enter" });
  expect(send).toHaveBeenCalledWith({ type: "input", data: "\r" });
  for (const terminalId of ["foreign"]) {
    await expect(tools.executeTool("capture_terminal", { terminalId })).rejects.toThrow(
      "REMOTE_TERMINAL_DENIED",
    );
    await expect(
      tools.executeTool("send_terminal_keys", { terminalId, keys: "x" }),
    ).rejects.toThrow("REMOTE_TERMINAL_DENIED");
  }
  for (const terminalId of ["shared", "foreign"]) {
    await expect(tools.executeTool("kill_terminal", { terminalId })).rejects.toThrow(
      "REMOTE_TERMINAL_DENIED",
    );
  }
  expect(
    JSON.parse((await tools.executeTool("list_terminals", {})).content).terminals.map(
      (terminal: { id: string }) => terminal.id,
    ),
  ).toEqual(expect.arrayContaining(["shared", created.id]));
  await tools.interrupt();
  expect(manager.killTerminalAndWait).toHaveBeenCalledWith(created.id);
  expect(sessions.has("shared")).toBe(true);
  expect(sessions.has("foreign")).toBe(true);
});

test("typing into a terminal waiting on human approval is refused", async () => {
  const { cwd, sessions, send, tools } = await fixture();
  sessions.set("waiting", {
    id: "waiting",
    cwd,
    workspaceId: "workspace-1",
    name: "Approval prompt",
    send,
    getReplayPreamble: () => "",
    getActivity: () => ({ state: "attention", attentionReason: "needs_input", changedAt: 1 }),
  } as unknown as TerminalSession);
  await expect(
    tools.executeTool("send_terminal_keys", { terminalId: "waiting", keys: "y" }),
  ).rejects.toThrow("TERMINAL_WAITING_FOR_APPROVAL");
  expect(send).not.toHaveBeenCalled();
  // Focusing a terminal clears the flag while the prompt is still on screen.
  sessions.set("prompt-on-screen", {
    id: "prompt-on-screen",
    cwd,
    workspaceId: "workspace-1",
    name: "Approval prompt",
    send,
    getReplayPreamble: () => "",
    getActivity: () => ({ state: "idle", attentionReason: null, changedAt: 1 }),
    explainActivity: () => ({ detection: { state: "blocked" } }),
  } as unknown as TerminalSession);
  await expect(
    tools.executeTool("send_terminal_keys", { terminalId: "prompt-on-screen", keys: "y" }),
  ).rejects.toThrow("TERMINAL_WAITING_FOR_APPROVAL");
  expect(send).not.toHaveBeenCalled();
  expect(
    JSON.parse((await tools.executeTool("capture_terminal", { terminalId: "waiting" })).content)
      .lines,
  ).toEqual(["terminal output"]);
  await tools.close();
});

test("principal revocation stops an idle owned terminal without touching a shared terminal", async () => {
  const { cwd, host, sessions, manager, tools } = await fixture();
  sessions.set("shared", {
    id: "shared",
    cwd,
    workspaceId: "workspace-1",
    name: "Human terminal",
  } as TerminalSession);
  const created = JSON.parse((await tools.executeTool("create_terminal", {})).content);
  await host.revokeAgent("agent-1");
  expect(manager.killTerminalAndWait).toHaveBeenCalledWith(created.id);
  expect(sessions.has("shared")).toBe(true);
  await expect(tools.executeTool("create_terminal", {})).rejects.toThrow(
    "REMOTE_TOOL_SESSION_CLOSED",
  );
});

test("in-flight creation is stopped when cancellation races terminal startup", async () => {
  const { cwd, manager, sessions, tools } = await fixture();
  let finishCreate!: (terminal: TerminalSession) => void;
  manager.createTerminal.mockImplementationOnce(
    () => new Promise<TerminalSession>((resolve) => (finishCreate = resolve)),
  );
  const create = tools.executeTool("create_terminal", {});
  await vi.waitFor(() => expect(manager.createTerminal).toHaveBeenCalled());
  let interruptFinished = false;
  const interrupt = tools.interrupt().then(() => {
    interruptFinished = true;
    return undefined;
  });
  await Promise.resolve();
  expect(interruptFinished).toBe(false);
  const terminal = {
    id: "late",
    cwd,
    workspaceId: "workspace-1",
    name: "Late terminal",
  } as TerminalSession;
  sessions.set(terminal.id, terminal);
  finishCreate(terminal);
  await interrupt;
  expect(interruptFinished).toBe(true);
  await expect(create).rejects.toThrow("REMOTE_TOOL_CANCELED");
  expect(manager.killTerminalAndWait).toHaveBeenCalledWith("late");
  expect(sessions.has("late")).toBe(false);
});

test("concurrent close and principal revocation wait for a late terminal to stop", async () => {
  const { cwd, host, manager, sessions, tools } = await fixture();
  let finishCreate!: (terminal: TerminalSession) => void;
  manager.createTerminal.mockImplementationOnce(
    () => new Promise<TerminalSession>((resolve) => (finishCreate = resolve)),
  );
  const create = tools.executeTool("create_terminal", {});
  void create.catch(() => undefined);
  await vi.waitFor(() => expect(manager.createTerminal).toHaveBeenCalled());
  let closeFinished = false;
  let revokeFinished = false;
  const close = tools.close().then(() => {
    closeFinished = true;
    return undefined;
  });
  const revoke = host.revokeAgent("agent-1").then(() => {
    revokeFinished = true;
    return undefined;
  });
  await Promise.resolve();
  expect(closeFinished).toBe(false);
  expect(revokeFinished).toBe(false);
  const terminal = {
    id: "late-close",
    cwd,
    workspaceId: "workspace-1",
    name: "Late close terminal",
  } as TerminalSession;
  sessions.set(terminal.id, terminal);
  finishCreate(terminal);
  await Promise.all([close, revoke]);
  await expect(create).rejects.toThrow("REMOTE_TOOL_CANCELED");
  expect(manager.killTerminalAndWait).toHaveBeenCalledWith(terminal.id);
  expect(manager.killTerminalAndWait).toHaveBeenCalledTimes(1);
  expect(sessions.has(terminal.id)).toBe(false);
});

test("failed stop retains terminal ownership for a later close retry", async () => {
  const { manager, sessions, tools } = await fixture();
  const created = JSON.parse((await tools.executeTool("create_terminal", {})).content);
  manager.killTerminalAndWait.mockRejectedValueOnce(new Error("STOP_UNCONFIRMED"));
  await expect(tools.close()).rejects.toThrow("REMOTE_TERMINAL_CLEANUP_FAILED");
  expect(sessions.has(created.id)).toBe(true);
  await tools.close();
  expect(sessions.has(created.id)).toBe(false);
  expect(manager.killTerminalAndWait).toHaveBeenCalledTimes(2);
});

test("archived workspace, revoked principal, and daemon ownership fail closed", async () => {
  const { cwd, host, state, tools } = await fixture();
  state.workspaceActive = false;
  await expect(tools.executeTool("create_terminal", {})).rejects.toThrow("REMOTE_TERMINAL_DENIED");
  state.workspaceActive = true;
  state.principalActive = false;
  await expect(tools.executeTool("create_terminal", {})).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  const daemonHost = createRemoteTerminalHost({
    manager: host.manager,
    getAgent: () => ({ cwd, workspaceId: "workspace-1", owner: { kind: "daemon" } }),
    getWorkspace: async () => ({ cwd, projectId: "project-1" }),
    getProject: async () => ({}),
    requirePrincipal: () => {
      throw new Error("Unexpected principal lookup");
    },
  });
  await expect(
    daemonHost.authorize({ agentId: "daemon-agent", workspaceId: "workspace-1", cwd }),
  ).rejects.toThrow("REMOTE_TERMINAL_DENIED");
});

test("terminal keys use the owned program input mode and literal text stays literal", async () => {
  const h = await fixture();
  const created = await h.tools.executeTool("create_terminal", {});
  const terminalId = [...h.sessions.keys()][0]!;
  expect(created).toBeDefined();
  await h.tools.executeTool("send_terminal_keys", { terminalId, keys: "Up" });
  expect(h.send).toHaveBeenLastCalledWith({ type: "input", data: "\u001bOA" });
  await h.tools.executeTool("send_terminal_keys", { terminalId, keys: "Up", literal: true });
  expect(h.send).toHaveBeenLastCalledWith({ type: "input", data: "Up" });
});

test("Viewer principals can read and explain workspace terminals but cannot type or create", async () => {
  const cwd = await realpath(await createTempDir("amble-remote-viewer-", { cleanup: "manual" }));
  roots.push(cwd);
  const explain = {
    terminalId: "viewer-term",
    name: "Shell",
    cwd,
    workspaceId: "workspace-1",
    activity: null,
    activitySource: "none" as const,
    hookActivityAuthority: false,
    screenActivitySource: false,
    detectedAgent: null,
    foregroundProcess: null,
    detection: null,
  };
  const send = vi.fn();
  const session = {
    id: "viewer-term",
    cwd,
    workspaceId: "workspace-1",
    name: "Shell",
    send,
    getReplayPreamble: () => "",
    explainActivity: () => explain,
  } as unknown as TerminalSession;
  const host = createRemoteTerminalHost({
    manager: {
      createTerminal: vi.fn(),
      getTerminal: vi.fn((id: string) => (id === "viewer-term" ? session : undefined)),
      getTerminals: vi.fn(async () => [session]),
      captureTerminal: vi.fn(async () => ({ lines: ["hello"], totalLines: 1 })),
      killTerminalAndWait: vi.fn(),
    } as unknown as TerminalManager,
    getAgent: () => ({
      cwd,
      workspaceId: "workspace-1",
      owner: { kind: "device" as const, principalId: "viewer-1" },
    }),
    getWorkspace: async () => ({ cwd, projectId: "project-1", archivedAt: null }),
    getProject: async () => ({ archivedAt: null }),
    requirePrincipal: () => ({ permissions: ["workspace.read"] }),
  });
  const tools = createRemoteTerminalTools({
    host,
    agentId: "agent-1",
    workspaceId: "workspace-1",
    cwd,
    assertActive: () => {},
  });
  expect(JSON.parse((await tools.executeTool("list_terminals", {})).content).terminals).toEqual([
    { id: "viewer-term", name: "Shell", cwd },
  ]);
  expect(
    JSON.parse((await tools.executeTool("capture_terminal", { terminalId: "viewer-term" })).content)
      .lines,
  ).toEqual(["hello"]);
  expect(
    JSON.parse(
      (await tools.executeTool("explain_terminal_activity", { terminalId: "viewer-term" })).content,
    ),
  ).toEqual(explain);
  await expect(
    tools.executeTool("send_terminal_keys", { terminalId: "viewer-term", keys: "x" }),
  ).rejects.toThrow("REMOTE_TERMINAL_DENIED");
  await expect(tools.executeTool("create_terminal", {})).rejects.toThrow("REMOTE_TERMINAL_DENIED");
  expect(send).not.toHaveBeenCalled();
  await tools.close();
});
