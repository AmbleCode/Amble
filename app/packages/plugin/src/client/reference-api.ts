// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  AmbleApi,
  AmbleAgent,
  AmbleAgentHandle,
  AmbleWorkspace,
  AmbleWorkspaceHandle,
  AmbleWorkspaceCreateOptions,
} from "@amble/client";
import type { AmbleTerminal, AmbleTerminalHandle } from "@amble/client";
import type { PluginProjectSnapshot } from "../contracts.js";
import type { AgentRef, ProjectRef, TerminalRef, WorkspaceRef } from "../refs.js";
import type { PluginSidebarViewProps } from "./contracts.js";

export interface PluginProjectHandle {
  readonly ref: ProjectRef;
  open(): void;
  createWorkspace(
    input?: Omit<AmbleWorkspaceCreateOptions, "source"> & {
      source?: AmbleWorkspaceCreateOptions["source"];
    },
  ): Promise<AmbleWorkspaceHandle>;
}
export interface PluginTerminalHandle extends AmbleTerminalHandle {
  focus(): void;
}
export interface PluginAmbleApi extends AmbleApi {
  workspaces: Omit<AmbleApi["workspaces"], "ref"> & {
    ref(workspace: string | AmbleWorkspace | WorkspaceRef): AmbleWorkspaceHandle;
  };
  agents: Omit<AmbleApi["agents"], "ref"> & {
    ref(agent: string | AmbleAgent | AgentRef): AmbleAgentHandle;
  };
  projects: AmbleApi["projects"] & { ref(project: ProjectRef): PluginProjectHandle };
  terminals: Omit<AmbleApi["terminals"], "ref"> & {
    ref(terminal: TerminalRef): PluginTerminalHandle;
    ref(terminal: string | AmbleTerminal): AmbleTerminalHandle;
  };
}

/** Host adapter; the installation retains its single API identity across every surface. */
export function createPluginReferenceApi(input: {
  amble: AmbleApi;
  resolveHost(hostId: string): AmbleApi;
  readProject(ref: ProjectRef): PluginProjectSnapshot | null;
  navigation: PluginSidebarViewProps["navigation"];
}): PluginAmbleApi {
  const { amble } = input;
  const workspaceRef = amble.workspaces.ref;
  const agentRef = amble.agents.ref;
  const terminalRef = amble.terminals.ref;
  function refWorkspace(workspace: string | AmbleWorkspace | WorkspaceRef) {
    if (typeof workspace !== "string" && "hostId" in workspace)
      return input.resolveHost(workspace.hostId).workspaces.ref(workspace.id);
    return workspaceRef(workspace);
  }
  function refAgent(agent: string | AmbleAgent | AgentRef) {
    if (typeof agent !== "string" && "hostId" in agent)
      return input.resolveHost(agent.hostId).agents.ref(agent.id);
    return agentRef(agent);
  }
  function terminal(ref: TerminalRef): PluginTerminalHandle;
  function terminal(ref: string | AmbleTerminal): AmbleTerminalHandle;
  function terminal(ref: TerminalRef | string | AmbleTerminal): AmbleTerminalHandle {
    if (typeof ref !== "string" && "hostId" in ref) {
      const handle = input.resolveHost(ref.hostId).terminals.ref(ref.id);
      return Object.assign(handle, { focus: () => input.navigation.openTerminal(ref) });
    }
    return terminalRef(ref);
  }
  function project(ref: ProjectRef): PluginProjectHandle {
    return {
      ref,
      open: () => input.navigation.openProject(ref),
      async createWorkspace(options = {}) {
        const snapshot = input.readProject(ref);
        if (!snapshot) throw new Error("Project is no longer available");
        const source = options.source ?? { kind: "directory", path: snapshot.rootPath };
        return input.resolveHost(ref.hostId).workspaces.create({ ...options, source });
      },
    };
  }
  return Object.assign(amble, {
    workspaces: Object.assign(amble.workspaces, { ref: refWorkspace }),
    agents: Object.assign(amble.agents, { ref: refAgent }),
    projects: Object.assign(amble.projects, { ref: project }),
    terminals: Object.assign(amble.terminals, { ref: terminal }),
  });
}
