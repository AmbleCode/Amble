import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import { resolveTerminalKeyToken } from "../../../terminal/terminal-key-token.js";
import {
  assertWorkspaceAutomationAllowed,
  type UntrustedWorkspaceSource,
} from "../../../server/workspace-automation-gate.js";
import type { HarnessToolDefinition } from "../../../server/agent/providers/remote/harness/vendor-client.js";
import type { HarnessWorkspaceToolResult } from "../../../server/agent/providers/remote/harness/workspace-tools.js";

/** The execution daemon owns this service. The lending daemon never receives it. */
export interface RemoteTerminalRunActor {
  kind: "owner";
}

export interface RemoteTerminalHost {
  manager: Pick<
    TerminalManager,
    "createTerminal" | "getTerminal" | "getTerminals" | "captureTerminal" | "killTerminalAndWait"
  >;
  authorize(input: {
    agentId: string;
    workspaceId: string;
    cwd: string;
    actor?: RemoteTerminalRunActor;
  }): Promise<void>;
  registerAgentSession(agentId: string, close: () => Promise<void>): () => void;
  revokeAgent(agentId: string): Promise<void>;
}

export interface RemoteTerminalAuthority {
  manager: RemoteTerminalHost["manager"];
  getAgent(id: string): {
    cwd: string;
    workspaceId?: string;
    owner?: { kind: "device"; principalId: string } | { kind: "daemon" };
  } | null;
  getWorkspace(id: string): Promise<{
    cwd: string;
    projectId: string;
    archivedAt?: string | null;
    untrustedSource?: UntrustedWorkspaceSource;
  } | null>;
  getProject(id: string): Promise<{ archivedAt?: string | null } | null>;
  requirePrincipal(id: string): {
    permissions: readonly string[];
    developer?: { projectIds: readonly string[] };
  };
}

function principalForTerminalRun(
  owner: { kind: "device"; principalId: string } | { kind: "daemon" } | undefined,
  actor?: RemoteTerminalRunActor,
): string | null {
  if (actor?.kind === "owner") return null;
  return owner?.kind === "device" ? owner.principalId : null;
}

/** Recheck current execution-host authority before every model-issued terminal operation. */
export function createRemoteTerminalHost(authority: RemoteTerminalAuthority): RemoteTerminalHost {
  const sessionsByAgent = new Map<string, Set<() => Promise<void>>>();
  return {
    manager: authority.manager,
    registerAgentSession(agentId, close) {
      const sessions = sessionsByAgent.get(agentId) ?? new Set<() => Promise<void>>();
      sessions.add(close);
      sessionsByAgent.set(agentId, sessions);
      return () => {
        sessions.delete(close);
        if (sessions.size === 0) sessionsByAgent.delete(agentId);
      };
    },
    async revokeAgent(agentId) {
      const sessions = [...(sessionsByAgent.get(agentId) ?? [])];
      const outcomes = await Promise.allSettled(sessions.map((close) => close()));
      if (outcomes.some((outcome) => outcome.status === "rejected"))
        throw new Error("REMOTE_TERMINAL_CLEANUP_FAILED");
    },
    async authorize({ agentId, workspaceId, cwd, actor }) {
      const agent = authority.getAgent(agentId);
      if (!agent || agent.workspaceId !== workspaceId || resolve(agent.cwd) !== resolve(cwd))
        throw new Error("REMOTE_TERMINAL_DENIED");
      const workspace = await authority.getWorkspace(workspaceId);
      if (!workspace || workspace.archivedAt) throw new Error("REMOTE_TERMINAL_DENIED");
      assertWorkspaceAutomationAllowed(workspace.untrustedSource);
      const project = await authority.getProject(workspace.projectId);
      if (!project || project.archivedAt) throw new Error("REMOTE_TERMINAL_DENIED");
      const root = await realpath(workspace.cwd);
      const target = await realpath(cwd);
      const within = relative(root, target);
      if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within))
        throw new Error("REMOTE_TERMINAL_DENIED");
      if (agent.owner?.kind === "daemon") throw new Error("REMOTE_TERMINAL_DENIED");
      const principalId = principalForTerminalRun(agent.owner, actor);
      if (principalId) {
        const principal = authority.requirePrincipal(principalId);
        if (!principal.permissions.includes("workspace.write"))
          throw new Error("REMOTE_TERMINAL_DENIED");
        if (principal.developer && !principal.developer.projectIds.includes(workspace.projectId))
          throw new Error("REMOTE_TERMINAL_DENIED");
      }
    },
  };
}

export interface RemoteTerminalTools {
  toolDefinitions(): HarnessToolDefinition[];
  executeTool(
    name: string,
    input: Record<string, unknown>,
    assertTurnActive?: () => void,
    actor?: RemoteTerminalRunActor,
  ): Promise<HarnessWorkspaceToolResult>;
  interrupt(): Promise<void>;
  close(): Promise<void>;
}

const TERMINAL_TOOLS: HarnessToolDefinition[] = [
  {
    name: "list_terminals",
    description: "List terminal sessions created by this agent in its current workspace.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "create_terminal",
    description: "Start a terminal on this project's computer in the current workspace.",
    parameters: {
      type: "object",
      properties: { name: { type: "string", description: "Optional terminal name." } },
      additionalProperties: false,
    },
  },
  {
    name: "capture_terminal",
    description: "Read recent plain-text output from a terminal created by this agent.",
    parameters: {
      type: "object",
      properties: { terminalId: { type: "string" } },
      required: ["terminalId"],
      additionalProperties: false,
    },
  },
  {
    name: "send_terminal_keys",
    description: "Send text or a special key to a terminal created by this agent.",
    parameters: {
      type: "object",
      properties: {
        terminalId: { type: "string" },
        keys: { type: "string", description: "Text, or a key such as Enter or C-c." },
        literal: { type: "boolean", description: "Send keys as literal text." },
      },
      required: ["terminalId", "keys"],
      additionalProperties: false,
    },
  },
  {
    name: "kill_terminal",
    description: "Stop a terminal created by this agent and wait for it to exit.",
    parameters: {
      type: "object",
      properties: { terminalId: { type: "string" } },
      required: ["terminalId"],
      additionalProperties: false,
    },
  },
];

function requiredString(input: Record<string, unknown>, field: string, maxLength: number): string {
  const value = input[field];
  if (typeof value !== "string" || !value || value.length > maxLength)
    throw new Error("REMOTE_TOOL_INVALID_INPUT");
  return value;
}

function result(value: unknown): HarnessWorkspaceToolResult {
  return {
    content: JSON.stringify(value),
    detail: { type: "plain_text", label: "Project terminal", text: JSON.stringify(value) },
  };
}

export function createRemoteTerminalTools(input: {
  host: RemoteTerminalHost;
  agentId: string;
  workspaceId: string;
  cwd: string;
  assertActive(): void;
}): RemoteTerminalTools {
  const owned = new Set<string>();
  const pendingCreations = new Set<Promise<void>>();
  let generation = 0;
  let closed = false;
  let unregistered = false;
  let cleanup: Promise<void> | null = null;

  const assertLive = (assertTurnActive?: () => void) => {
    if (closed) throw new Error("REMOTE_TOOL_SESSION_CLOSED");
    input.assertActive();
    assertTurnActive?.();
  };
  const authorize = async (assertTurnActive?: () => void, actor?: RemoteTerminalRunActor) => {
    assertLive(assertTurnActive);
    await input.host.authorize({
      agentId: input.agentId,
      workspaceId: input.workspaceId,
      cwd: input.cwd,
      actor,
    });
    assertLive(assertTurnActive);
  };
  const ownedTerminal = (terminalId: string) => {
    const terminal = input.host.manager.getTerminal(terminalId);
    if (!owned.has(terminalId) || !terminal || terminal.workspaceId !== input.workspaceId)
      throw new Error("REMOTE_TERMINAL_DENIED");
    return terminal;
  };
  const stopOwned = (): Promise<void> => {
    if (cleanup) return cleanup;
    cleanup = (async () => {
      try {
        // A terminal can become visible only after createTerminal resolves. Do not
        // acknowledge cancellation until that creation and its cleanup settle.
        await Promise.all(pendingCreations);
        const ids = [...owned];
        const failures = await Promise.allSettled(
          ids.map(async (id) => {
            const terminal = input.host.manager.getTerminal(id);
            if (terminal?.workspaceId === input.workspaceId)
              await input.host.manager.killTerminalAndWait(id);
            owned.delete(id);
          }),
        );
        if (failures.some((failure) => failure.status === "rejected"))
          throw new Error("REMOTE_TERMINAL_CLEANUP_FAILED");
      } finally {
        cleanup = null;
      }
    })();
    return cleanup;
  };

  const tools: RemoteTerminalTools = {
    toolDefinitions: () => TERMINAL_TOOLS.map((tool) => Object.assign({}, tool)),
    async executeTool(name, toolInput, assertTurnActive, actor) {
      await authorize(assertTurnActive, actor);
      if (name === "list_terminals") {
        const sessions = await input.host.manager.getTerminals(input.cwd, {
          workspaceId: input.workspaceId,
        });
        await authorize(assertTurnActive, actor);
        return result({
          terminals: sessions
            .filter((session) => owned.has(session.id))
            .map((session) => ({ id: session.id, name: session.name, cwd: session.cwd })),
        });
      }
      if (name === "create_terminal") {
        const nameValue = toolInput.name;
        if (nameValue !== undefined && (typeof nameValue !== "string" || nameValue.length > 120))
          throw new Error("REMOTE_TOOL_INVALID_INPUT");
        const startGeneration = generation;
        const create = (async () => {
          const terminal = await input.host.manager.createTerminal({
            cwd: input.cwd,
            workspaceId: input.workspaceId,
            ...(typeof nameValue === "string" && nameValue.trim()
              ? { name: nameValue.trim() }
              : {}),
          });
          owned.add(terminal.id);
          try {
            if (startGeneration !== generation) throw new Error("REMOTE_TOOL_CANCELED");
            await authorize(assertTurnActive, actor);
          } catch (error) {
            await input.host.manager.killTerminalAndWait(terminal.id);
            owned.delete(terminal.id);
            throw error;
          }
          return result({ id: terminal.id, name: terminal.name, cwd: terminal.cwd });
        })();
        const settled = create.then(
          () => undefined,
          () => undefined,
        );
        pendingCreations.add(settled);
        try {
          return await create;
        } finally {
          pendingCreations.delete(settled);
        }
      }
      const terminalId = requiredString(toolInput, "terminalId", 128);
      const terminal = ownedTerminal(terminalId);
      if (name === "capture_terminal") {
        const count = await input.host.manager.captureTerminal(terminalId, { start: 0, end: 0 });
        const capture = await input.host.manager.captureTerminal(terminalId, {
          start: Math.max(0, count.totalLines - 100),
          end: count.totalLines,
          stripAnsi: true,
        });
        await authorize(assertTurnActive, actor);
        ownedTerminal(terminalId);
        const lines: string[] = [];
        let remaining = 16 * 1024;
        for (const line of capture.lines) {
          if (remaining <= 0) break;
          const bounded = line.slice(0, remaining);
          lines.push(bounded);
          remaining -= bounded.length;
        }
        return result({ terminalId, lines, totalLines: capture.totalLines });
      }
      if (name === "send_terminal_keys") {
        const keys = requiredString(toolInput, "keys", 4096);
        if (toolInput.literal !== undefined && typeof toolInput.literal !== "boolean")
          throw new Error("REMOTE_TOOL_INVALID_INPUT");
        await authorize(assertTurnActive, actor);
        ownedTerminal(terminalId);
        terminal.send({
          type: "input",
          data: resolveTerminalKeyToken(
            keys,
            toolInput.literal === true,
            terminal.getReplayPreamble(),
          ),
        });
        return result({ success: true });
      }
      if (name === "kill_terminal") {
        await authorize(assertTurnActive, actor);
        ownedTerminal(terminalId);
        await input.host.manager.killTerminalAndWait(terminalId);
        owned.delete(terminalId);
        return result({ success: true });
      }
      throw new Error("REMOTE_TOOL_UNSUPPORTED");
    },
    async interrupt() {
      generation += 1;
      await stopOwned();
    },
    async close() {
      if (unregistered) return;
      closed = true;
      generation += 1;
      await stopOwned();
      unregister();
      unregistered = true;
    },
  };
  const unregister = input.host.registerAgentSession(input.agentId, () => tools.close());
  return tools;
}
