import { describe, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import { subscribeWithSelector } from "zustand/middleware";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import type { TodoEntry } from "@/types/stream";
import { buildActivityItems, collectActivityCounts, scopeActivityItems } from "./model";
import {
  createActivitySessionsSelector,
  selectActivityCounts,
  selectActivityHosts,
  selectActivityItems,
  type ActivitySessionSlice,
  type ActivitySessions,
} from "./session-selectors";

interface FixtureSession extends ActivitySessionSlice {
  agentStreamHead: Map<string, string>;
  agentTimelineCursor: number;
  hasHydratedAgents: boolean;
}

interface FixtureState {
  sessions: Record<string, FixtureSession | undefined>;
  audioPlaying: boolean;
}

function agent(id: string, overrides: Partial<Agent> = {}): Agent {
  return {
    id,
    serverId: "local",
    provider: "claude",
    workspaceId: "workspace",
    cwd: "/repo",
    title: id,
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    pendingPermissions: [],
    requiresAttention: true,
    attentionReason: "finished",
    attentionTimestamp: new Date(1000),
    archivedAt: null,
    parentAgentId: null,
    ...overrides,
  } as Agent;
}

function workspace(name = "Workspace"): WorkspaceDescriptor {
  return {
    id: "workspace",
    projectId: "project",
    projectDisplayName: "Project",
    name,
    workspaceDirectory: "/repo",
    projectRootPath: "/repo",
  } as WorkspaceDescriptor;
}

function session(agents: Agent[] = []): FixtureSession {
  return {
    agents: new Map(agents.map((entry) => [entry.id, entry])),
    workspaces: new Map([["workspace", workspace()]]),
    agentTasks: new Map(),
    agentStreamHead: new Map(),
    agentTimelineCursor: 0,
    hasHydratedAgents: false,
  };
}

function store(sessions: FixtureState["sessions"]) {
  return createStore<FixtureState>()(
    subscribeWithSelector((): FixtureState => ({ sessions, audioPlaying: false })),
  );
}

function observe(input: ReturnType<typeof store>) {
  const select = createActivitySessionsSelector();
  const projectItems = vi.fn(selectActivityItems);
  const projectCounts = vi.fn(selectActivityCounts);
  let items = projectItems(select(input.getState()));
  let counts = projectCounts(select(input.getState()));
  const publish = vi.fn((sessions: ActivitySessions) => {
    items = projectItems(sessions);
    counts = projectCounts(sessions);
  });
  const stop = input.subscribe(select, publish);
  return {
    select,
    projectItems,
    projectCounts,
    publish,
    stop,
    get items() {
      return items;
    },
    get counts() {
      return counts;
    },
  };
}

/** The previous hooks projected directly from every complete sessions publication. */
function previousItems(sessions: ActivitySessions) {
  return buildActivityItems(
    Object.entries(sessions).flatMap(([serverId, entry]) =>
      entry
        ? [
            {
              serverId,
              agents: entry.agents,
              workspaces: entry.workspaces,
              tasks: entry.agentTasks,
            },
          ]
        : [],
    ),
  );
}

function expectParity(observed: ReturnType<typeof observe>, input: ReturnType<typeof store>) {
  const previous = previousItems(input.getState().sessions);
  expect(observed.items).toEqual(previous);
  expect(observed.counts).toEqual(collectActivityCounts(previous));
}

describe("Activity directory selector subscriptions", () => {
  it("does not publish or project for local/other-host stream, cursor or unrelated state updates", () => {
    const local = session([agent("root")]);
    const remote = session([agent("root", { serverId: "remote" })]);
    const input = store({ local, remote });
    const observed = observe(input);
    const initial = observed.select(input.getState());

    for (const serverId of ["local", "remote"]) {
      input.setState((state) => ({
        sessions: {
          ...state.sessions,
          [serverId]: {
            ...state.sessions[serverId]!,
            agentStreamHead: new Map([["root", "more text"]]),
            agentTimelineCursor: 42,
          },
        },
      }));
    }
    input.setState({ audioPlaying: true });

    expect(observed.select(input.getState())).toBe(initial);
    expect(observed.publish).not.toHaveBeenCalled();
    expect(observed.projectItems).toHaveBeenCalledTimes(1);
    expect(observed.projectCounts).toHaveBeenCalledTimes(1);
    expectParity(observed, input);
    observed.stop();
  });

  it("publishes agent attention, workspace context and task updates while matching the prior projection", () => {
    const root = agent("root", { requiresAttention: false });
    const local = session([root]);
    const input = store({ local });
    const observed = observe(input);

    input.setState({
      sessions: {
        local: {
          ...local,
          agents: new Map([
            [root.id, { ...root, pendingPermissions: [{}] as Agent["pendingPermissions"] }],
          ]),
        },
      },
    });
    expect(observed.counts.total).toBe(1);
    expect(observed.items[0].state).toBe("needs_input");
    expectParity(observed, input);

    input.setState((state) => ({
      sessions: {
        local: {
          ...state.sessions.local!,
          workspaces: new Map([["workspace", workspace("Renamed")]]),
        },
      },
    }));
    expect(observed.items[0].workspaceName).toBe("Renamed");
    expectParity(observed, input);

    const tasks = [{ id: "task", text: "Review", completed: false }] as TodoEntry[];
    input.setState((state) => ({
      sessions: { local: { ...state.sessions.local!, agentTasks: new Map([["root", tasks]]) } },
    }));
    expect(observed.items[0].taskProgress).toEqual({
      completed: 0,
      total: 1,
      currentTask: "Review",
    });
    expect(observed.publish).toHaveBeenCalledTimes(3);
    expectParity(observed, input);
    observed.stop();
  });

  it("handles delayed hydration, removal and reappearance without retaining a previous host", () => {
    const input = store({ waiting: undefined });
    const observed = observe(input);
    expect(observed.items).toEqual([]);

    input.setState({ sessions: { local: session() } });
    expectParity(observed, input);
    const local = input.getState().sessions.local!;
    input.setState({
      sessions: {
        local: { ...local, agents: new Map([["root", agent("root")]]), hasHydratedAgents: true },
      },
    });
    expect(observed.counts.total).toBe(1);
    expectParity(observed, input);

    input.setState({ sessions: {} });
    expect(observed.items).toEqual([]);
    expect(observed.counts.byHost).toEqual({});
    expectParity(observed, input);

    input.setState({ sessions: { remote: session([agent("root", { serverId: "remote" })]) } });
    expect(observed.counts.byHost).toEqual({ remote: 1 });
    expect(observed.publish).toHaveBeenCalledTimes(4);
    expectParity(observed, input);
    observed.stop();
  });

  it("keeps hydration-only metadata changes output-identical without another projection", () => {
    const local = session([agent("root")]);
    const input = store({ local });
    const observed = observe(input);
    input.setState({ sessions: { local: { ...local, hasHydratedAgents: true } } });
    expect(observed.publish).not.toHaveBeenCalled();
    expect(observed.projectItems).toHaveBeenCalledTimes(1);
    expectParity(observed, input);
    observed.stop();
  });

  it("preserves host/workspace scope, child rollup and distinct attention counts without mutating inputs", () => {
    const parent = agent("root", { requiresAttention: false });
    const child = agent("child", {
      parentAgentId: "root",
      workspaceId: "other-workspace",
      pendingPermissions: [{}] as Agent["pendingPermissions"],
    });
    const archived = agent("archived", { archivedAt: new Date(2000) });
    const local = session([parent, child, archived]);
    const remote = session([agent("root", { serverId: "remote" })]);
    const input = store({ local, remote });
    const observed = observe(input);

    expect(observed.counts).toMatchObject({ total: 2, byHost: { local: 1, remote: 1 } });
    expect(
      scopeActivityItems(observed.items, { serverId: "local", workspaceId: "workspace" }),
    ).toMatchObject([{ serverId: "local", agentId: "root", state: "needs_input" }]);
    expect(scopeActivityItems(observed.items, { workspaceId: "workspace" })).toEqual([]);
    expect(
      selectActivityHosts(observed.select(input.getState())).map((host) => host.serverId),
    ).toEqual(["local", "remote"]);
    expect(local.agents.get("root")).toBe(parent);
    expect(parent.requiresAttention).toBe(false);
    expect(child.pendingPermissions).toHaveLength(1);
    expectParity(observed, input);
    observed.stop();
  });
});
