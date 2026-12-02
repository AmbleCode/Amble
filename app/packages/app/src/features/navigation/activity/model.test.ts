import { describe, expect, it } from "vitest";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import type { TodoEntry } from "@/types/stream";
import {
  activityAgentKey,
  activityProjectKey,
  activityProjectOptions,
  buildActivityItems,
  collectActivityCounts,
  countAttentionAgentsByStateForWorkspaces,
  countAttentionAgentsForWorkspaces,
  deriveActivityAvailability,
  deriveActivityHostAvailability,
  filterActivityItems,
  groupActivityByProject,
  groupActivitySections,
  scopeActivityItems,
  type ActivityHostInput,
} from "./model";

function agent(input: {
  id: string;
  workspaceId?: string;
  status?: Agent["status"];
  turnOpen?: boolean;
  pendingPermissions?: number;
  requiresAttention?: boolean;
  attentionReason?: Agent["attentionReason"];
  attentionTimestamp?: Date | null;
  archivedAt?: Date | null;
  parentAgentId?: string | null;
  title?: string | null;
  lastError?: string | null;
  projectPlacement?: Agent["projectPlacement"];
}): Agent {
  return {
    serverId: "srv",
    id: input.id,
    provider: "claude" as Agent["provider"],
    status: input.status ?? "idle",
    turn: input.turnOpen
      ? { phase: "open", turnId: null, startedAt: null, cancellationRequestId: null }
      : { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(1_000),
    lastUserMessageAt: null,
    lastActivityAt: new Date(1_000),
    capabilities: {} as Agent["capabilities"],
    currentModeId: null,
    availableModes: [],
    pendingPermissions: Array.from({ length: input.pendingPermissions ?? 0 }, (_, index) => ({
      id: `perm-${input.id}-${index}`,
    })) as Agent["pendingPermissions"],
    persistence: null,
    title: input.title ?? null,
    cwd: "/repo",
    workspaceId: input.workspaceId ?? "ws-1",
    model: null,
    parentAgentId: input.parentAgentId ?? null,
    labels: {},
    requiresAttention: input.requiresAttention,
    attentionReason: input.attentionReason,
    attentionTimestamp: input.attentionTimestamp,
    archivedAt: input.archivedAt ?? null,
    lastError: input.lastError ?? null,
    projectPlacement: input.projectPlacement,
  };
}

function workspace(input: {
  id: string;
  projectId?: string;
  projectName?: string;
  name?: string;
}): WorkspaceDescriptor {
  return {
    id: input.id,
    projectId: input.projectId ?? "project-a",
    projectDisplayName: input.projectName ?? "Project A",
    projectRootPath: "/repo",
    workspaceDirectory: "/repo",
    projectKind: "git",
    workspaceKind: "worktree",
    name: input.name ?? input.id,
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  } as WorkspaceDescriptor;
}

function makeHost(input: {
  serverId?: string;
  agents: Agent[];
  workspaces?: WorkspaceDescriptor[];
  tasks?: Map<string, TodoEntry[]>;
}): ActivityHostInput {
  return {
    serverId: input.serverId ?? "srv",
    agents: new Map(input.agents.map((entry) => [entry.id, entry])),
    workspaces: new Map((input.workspaces ?? [workspace({ id: "ws-1" })]).map((w) => [w.id, w])),
    tasks: input.tasks,
  };
}

function tasks(entries: { text: string; completed?: boolean; status?: TodoEntry["status"] }[]) {
  return entries.map((entry, index) => ({
    id: `task-${index}`,
    text: entry.text,
    completed: entry.completed ?? false,
    status: entry.status,
  })) as TodoEntry[];
}

function sectionKeys(sections: ReturnType<typeof groupActivitySections>): string[] {
  const keys: string[] = [];
  for (const section of sections) {
    for (const item of section.items) keys.push(item.key);
  }
  return keys;
}

describe("buildActivityItems", () => {
  it("removes read failures from Activity and project counts while retaining their error", () => {
    const failed = agent({
      id: "failed",
      status: "error",
      requiresAttention: true,
      attentionReason: "error",
      lastError: "boom",
    });
    const host = makeHost({ agents: [failed] });
    expect(collectActivityCounts(buildActivityItems([host])).total).toBe(1);
    host.agents = new Map([
      [failed.id, { ...failed, requiresAttention: false, attentionReason: null }],
    ]);
    expect(buildActivityItems([host])).toEqual([]);
    expect(
      countAttentionAgentsByStateForWorkspaces({
        agents: host.agents,
        workspaceIds: new Set(["ws-1"]),
      }),
    ).toEqual({ total: 0, failed: 0, needsInput: 0, ready: 0 });
    expect(host.agents.get(failed.id)).toMatchObject({
      status: "error",
      lastError: "boom",
      archivedAt: null,
    });
    host.agents = new Map([[failed.id, failed]]);
    expect(buildActivityItems([host]).map((item) => item.state)).toEqual(["failed"]);
  });

  it("classifies pending permission, error, unread completion and running turns", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "perm", pendingPermissions: 2 }),
          agent({
            id: "err",
            status: "error",
            requiresAttention: true,
            attentionReason: "error",
            lastError: "boom",
          }),
          agent({
            id: "ready",
            requiresAttention: true,
            attentionReason: "finished",
            attentionTimestamp: new Date(5_000),
          }),
          agent({ id: "run", turnOpen: true }),
          agent({ id: "idle" }),
        ],
      }),
    ]);
    expect(items.map((item) => [item.agentId, item.state])).toEqual([
      ["perm", "needs_input"],
      ["err", "failed"],
      ["ready", "ready"],
      ["run", "running"],
    ]);
    expect(items.find((item) => item.agentId === "err")?.lastError).toBe("boom");
    expect(items.find((item) => item.agentId === "perm")?.pendingPermissionCount).toBe(2);
  });

  it("excludes archived agents and subagents running inside their parent's workspace", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "archived", archivedAt: new Date(2_000), requiresAttention: true }),
          agent({
            id: "child",
            parentAgentId: "parent",
            requiresAttention: true,
            attentionReason: "finished",
          }),
          agent({
            id: "parent",
            requiresAttention: true,
            attentionReason: "finished",
          }),
        ],
      }),
    ]);
    expect(items.map((item) => item.agentId)).toEqual(["parent"]);
  });

  it("rolls cross-workspace child status into its parent", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "parent", workspaceId: "ws-parent" }),
          agent({
            id: "root",
            workspaceId: "ws-1",
            parentAgentId: "parent",
            requiresAttention: true,
            attentionReason: "finished",
          }),
        ],
        workspaces: [workspace({ id: "ws-1" }), workspace({ id: "ws-parent", projectId: "p2" })],
      }),
    ]);
    expect(items.map((item) => [item.agentId, item.state])).toEqual([["parent", "ready"]]);
  });

  it("includes project-placed CLI work before a workspace id is assigned", () => {
    const cli = agent({
      id: "cli",
      turnOpen: true,
      projectPlacement: {
        projectKey: "project-a",
        projectName: "Project A",
        workspaceName: null,
        checkout: {
          worktreeRoot: null,
          cwd: "/repo",
          isGit: false,
          currentBranch: null,
          remoteUrl: null,
          isPaseoOwnedWorktree: false,
          mainRepoRoot: null,
        },
      },
    });
    cli.workspaceId = undefined;
    const items = buildActivityItems([makeHost({ agents: [cli] })]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ agentId: "cli", projectId: "project-a", state: "running" });
  });

  it("rolls a child turn into one top-level working item", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "parent" }),
          agent({ id: "child", parentAgentId: "parent", turnOpen: true }),
        ],
      }),
    ]);
    expect(items.map((item) => [item.agentId, item.state])).toEqual([["parent", "running"]]);
  });

  it("derives task progress from real provider tasks only", () => {
    const taskMap = new Map<string, TodoEntry[]>([
      [
        "run",
        tasks([
          { text: "One", completed: true },
          { text: "Two", status: "in_progress" },
          { text: "Three" },
        ]),
      ],
    ]);
    const items = buildActivityItems([
      makeHost({ agents: [agent({ id: "run", turnOpen: true })], tasks: taskMap }),
    ]);
    expect(items[0].taskProgress).toEqual({ completed: 1, total: 3, currentTask: "Two" });
  });

  it("is empty when no host exposes a developer agent directory (app-only viewer)", () => {
    // App-only viewers keep their restricted Library/App surface and expose no developer agent
    // directory, so Activity has no rows to reveal even if it were reachable.
    expect(buildActivityItems([])).toEqual([]);
    expect(buildActivityItems([makeHost({ agents: [] })])).toEqual([]);
    expect(collectActivityCounts(buildActivityItems([makeHost({ agents: [] })]))).toEqual({
      total: 0,
      byHost: {},
      byProject: {},
      byAgent: {},
    });
  });

  it("has no task progress when the provider supplied no tasks", () => {
    const items = buildActivityItems([
      makeHost({ agents: [agent({ id: "run", turnOpen: true })] }),
    ]);
    expect(items[0].taskProgress).toBeNull();
  });
});

it("scopes attention to one exact computer/workspace without sibling or cross-host matches", () => {
  const items = buildActivityItems([
    makeHost({
      agents: [
        agent({ id: "needs-input", workspaceId: "same", pendingPermissions: 1 }),
        agent({
          id: "failed",
          workspaceId: "same",
          status: "error",
          requiresAttention: true,
          attentionReason: "error",
        }),
        agent({ id: "working", workspaceId: "same", turnOpen: true }),
        agent({ id: "sibling", workspaceId: "other", pendingPermissions: 1 }),
      ],
      workspaces: [workspace({ id: "same" }), workspace({ id: "other" })],
    }),
    makeHost({
      serverId: "other-host",
      agents: [agent({ id: "other-host", workspaceId: "same", pendingPermissions: 1 })],
      workspaces: [workspace({ id: "same" })],
    }),
  ]);
  const scoped = scopeActivityItems(items, { serverId: "srv", workspaceId: "same" });
  expect(filterActivityItems(scoped, "needs_attention").map((entry) => entry.agentId)).toEqual([
    "needs-input",
    "failed",
  ]);
  expect(scopeActivityItems(items, { workspaceId: "same" })).toEqual([]);
});

describe("collectActivityCounts", () => {
  it("counts distinct blocked agents, not workspaces, so a sibling is not hidden", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "a1", requiresAttention: true, attentionReason: "permission" }),
          agent({ id: "a2", requiresAttention: true, attentionReason: "finished" }),
          agent({ id: "a3", turnOpen: true }),
          agent({ id: "a4" }),
        ],
      }),
    ]);
    const counts = collectActivityCounts(items);
    expect(counts.total).toBe(2);
    expect(counts.byHost.srv).toBe(2);
    expect(Object.keys(counts.byAgent)).toHaveLength(2);
  });

  it("counts an agent once even with several pending permission requests", () => {
    const items = buildActivityItems([
      makeHost({ agents: [agent({ id: "a1", pendingPermissions: 4 })] }),
    ]);
    expect(collectActivityCounts(items).total).toBe(1);
  });

  it("keeps same-named projects on different hosts separate", () => {
    const items = buildActivityItems([
      makeHost({
        serverId: "srv",
        agents: [agent({ id: "a1", requiresAttention: true, attentionReason: "finished" })],
      }),
      makeHost({
        serverId: "other",
        agents: [agent({ id: "a2", requiresAttention: true, attentionReason: "finished" })],
      }),
    ]);
    const counts = collectActivityCounts(items);
    expect(counts.byHost.srv).toBe(1);
    expect(counts.byHost.other).toBe(1);
    expect(Object.keys(counts.byProject).sort()).toEqual(
      [activityProjectKey("srv", "project-a"), activityProjectKey("other", "project-a")].sort(),
    );
  });
});

describe("countAttentionAgentsForWorkspaces", () => {
  it("counts eligible agents in the project's workspaces and ignores other workspaces", () => {
    const agents = new Map(
      [
        agent({ id: "a1", workspaceId: "ws-1", pendingPermissions: 1 }),
        agent({
          id: "a2",
          workspaceId: "ws-1",
          requiresAttention: true,
          attentionReason: "finished",
        }),
        agent({ id: "running", workspaceId: "ws-1", turnOpen: true }),
        agent({
          id: "other",
          workspaceId: "ws-other",
          requiresAttention: true,
          attentionReason: "finished",
        }),
      ].map((entry) => [entry.id, entry]),
    );
    expect(countAttentionAgentsForWorkspaces({ agents, workspaceIds: new Set(["ws-1"]) })).toBe(2);
  });

  it("is zero for an empty project scope", () => {
    expect(
      countAttentionAgentsForWorkspaces({
        agents: new Map([["a1", agent({ id: "a1", pendingPermissions: 1 })]]),
        workspaceIds: new Set(),
      }),
    ).toBe(0);
  });
});

describe("countAttentionAgentsByStateForWorkspaces", () => {
  it("counts two blocked roots and excludes the running sibling", () => {
    const agents = new Map(
      [
        agent({ id: "perm", workspaceId: "ws-1", pendingPermissions: 1 }),
        agent({
          id: "err",
          workspaceId: "ws-1",
          status: "error",
          requiresAttention: true,
          attentionReason: "error",
          lastError: "boom",
        }),
        agent({ id: "run", workspaceId: "ws-1", turnOpen: true }),
      ].map((entry) => [entry.id, entry]),
    );
    expect(
      countAttentionAgentsByStateForWorkspaces({ agents, workspaceIds: new Set(["ws-1"]) }),
    ).toEqual({ total: 2, needsInput: 1, failed: 1, ready: 0 });
  });

  it("excludes archived roots and subagents in the same workspace", () => {
    const agents = new Map(
      [
        agent({
          id: "archived",
          workspaceId: "ws-1",
          archivedAt: new Date(2_000),
          pendingPermissions: 1,
        }),
        agent({ id: "parent", workspaceId: "ws-1", pendingPermissions: 1 }),
        agent({ id: "child", workspaceId: "ws-1", parentAgentId: "parent", pendingPermissions: 1 }),
      ].map((entry) => [entry.id, entry]),
    );
    expect(
      countAttentionAgentsByStateForWorkspaces({ agents, workspaceIds: new Set(["ws-1"]) }),
    ).toEqual({ total: 1, needsInput: 1, failed: 0, ready: 0 });
  });

  it("drops an agent once its permission requests clear", () => {
    const blocked = new Map(
      [
        agent({ id: "a1", workspaceId: "ws-1", pendingPermissions: 2 }),
        agent({ id: "a2", workspaceId: "ws-1", pendingPermissions: 1 }),
      ].map((entry) => [entry.id, entry]),
    );
    expect(
      countAttentionAgentsByStateForWorkspaces({ agents: blocked, workspaceIds: new Set(["ws-1"]) })
        .total,
    ).toBe(2);

    // Same agents after the prompts are answered: no pending permission, no open turn.
    const cleared = new Map(
      [agent({ id: "a1", workspaceId: "ws-1" }), agent({ id: "a2", workspaceId: "ws-1" })].map(
        (entry) => [entry.id, entry],
      ),
    );
    expect(
      countAttentionAgentsByStateForWorkspaces({ agents: cleared, workspaceIds: new Set(["ws-1"]) })
        .total,
    ).toBe(0);
  });
});

describe("deriveActivityAvailability", () => {
  it("asks the user to connect when no computer is selected", () => {
    expect(deriveActivityAvailability({ hosts: [], itemCount: 0 })).toBe("no-hosts");
  });

  it("is loading while a host connects or is online but not hydrated", () => {
    expect(deriveActivityAvailability({ hosts: ["connecting"], itemCount: 0 })).toBe("loading");
    expect(deriveActivityAvailability({ hosts: ["online-unhydrated"], itemCount: 3 })).toBe(
      "loading",
    );
  });

  it("says offline/unavailable for an offline or unknown host, never loading forever", () => {
    expect(deriveActivityAvailability({ hosts: ["unavailable"], itemCount: 0 })).toBe("offline");
    // A known-offline host wins over a sibling still connecting.
    expect(deriveActivityAvailability({ hosts: ["connecting", "unavailable"], itemCount: 0 })).toBe(
      "offline",
    );
  });

  it("keeps last-known rows as stale when a host is unavailable", () => {
    expect(deriveActivityAvailability({ hosts: ["unavailable"], itemCount: 2 })).toBe("stale");
    expect(
      deriveActivityAvailability({ hosts: ["online-hydrated", "unavailable"], itemCount: 2 }),
    ).toBe("stale");
  });

  it("maps a disconnected host to unavailable even when it hydrated earlier", () => {
    // The actual host-state mapping, so online/offline/hydrated combinations cannot bypass tests.
    expect(
      deriveActivityHostAvailability({
        connectionStatus: "online",
        hasEverLoadedAgentDirectory: true,
      }),
    ).toBe("online-hydrated");
    expect(
      deriveActivityHostAvailability({
        connectionStatus: "online",
        hasEverLoadedAgentDirectory: false,
      }),
    ).toBe("online-unhydrated");
    expect(
      deriveActivityHostAvailability({
        connectionStatus: "connecting",
        hasEverLoadedAgentDirectory: true,
      }),
    ).toBe("connecting");
    expect(
      deriveActivityHostAvailability({
        connectionStatus: "idle",
        hasEverLoadedAgentDirectory: false,
      }),
    ).toBe("connecting");
    // Previously hydrated but now offline/errored/unknown is still unavailable, never online.
    for (const connectionStatus of ["offline", "error", "disconnected", undefined]) {
      expect(
        deriveActivityHostAvailability({ connectionStatus, hasEverLoadedAgentDirectory: true }),
      ).toBe("unavailable");
      expect(
        deriveActivityHostAvailability({ connectionStatus, hasEverLoadedAgentDirectory: false }),
      ).toBe("unavailable");
    }
  });

  it("keeps stale rows when a previously hydrated host goes offline", () => {
    const host = deriveActivityHostAvailability({
      connectionStatus: "offline",
      hasEverLoadedAgentDirectory: true,
    });
    expect(deriveActivityAvailability({ hosts: [host], itemCount: 2 })).toBe("stale");
    expect(deriveActivityAvailability({ hosts: [host], itemCount: 0 })).toBe("offline");
  });

  it("is only empty or ready for a hydrated, online selection", () => {
    expect(deriveActivityAvailability({ hosts: ["online-hydrated"], itemCount: 0 })).toBe("empty");
    expect(deriveActivityAvailability({ hosts: ["online-hydrated"], itemCount: 1 })).toBe("ready");
  });
});

describe("filtering and grouping", () => {
  const groupedItems = buildActivityItems([
    makeHost({
      agents: [
        agent({ id: "a1", requiresAttention: true, attentionReason: "finished" }),
        agent({ id: "a2", turnOpen: true }),
      ],
      workspaces: [workspace({ id: "ws-1" })],
    }),
    makeHost({
      serverId: "other",
      agents: [agent({ id: "b1", pendingPermissions: 1 })],
      workspaces: [workspace({ id: "ws-1", projectId: "project-b", projectName: "Project B" })],
    }),
  ]);

  it("splits working from needs-attention", () => {
    expect(filterActivityItems(groupedItems, "working").map((item) => item.agentId)).toEqual([
      "a2",
    ]);
    // needs_input outranks ready, so the pending-permission agent leads.
    expect(
      filterActivityItems(groupedItems, "needs_attention").map((item) => item.agentId),
    ).toEqual(["b1", "a1"]);
    expect(filterActivityItems(groupedItems, "overview")).toHaveLength(3);
  });

  it("groups by host and project with every item present", () => {
    // Sorted globally, so the pending-permission agent's project leads.
    const groups = groupActivityByProject(groupedItems);
    expect(groups.map((group) => group.key)).toEqual([
      activityProjectKey("other", "project-b"),
      activityProjectKey("srv", "project-a"),
    ]);
    expect(groups[0].projectName).toBe("Project B");
    expect(groups[1].items.map((item) => item.agentId)).toEqual(["a1", "a2"]);
    expect(groups[1].serverId).toBe("srv");
  });

  it("scopes by exact host and project identity, never a label", () => {
    const scoped = buildActivityItems([
      makeHost({
        serverId: "srv",
        agents: [agent({ id: "a1", requiresAttention: true, attentionReason: "finished" })],
        workspaces: [workspace({ id: "ws-1" })],
      }),
      makeHost({
        serverId: "other",
        agents: [agent({ id: "b1", requiresAttention: true, attentionReason: "finished" })],
        workspaces: [workspace({ id: "ws-1", projectId: "project-b", projectName: "Project B" })],
      }),
    ]);
    expect(scopeActivityItems(scoped, {})).toHaveLength(2);
    expect(scopeActivityItems(scoped, { serverId: "srv" }).map((item) => item.agentId)).toEqual([
      "a1",
    ]);
    expect(
      scopeActivityItems(scoped, {
        projectKey: activityProjectKey("other", "project-b"),
      }).map((item) => item.agentId),
    ).toEqual(["b1"]);
    // Same-named project on another host is not matched by label or bare projectId.
    expect(
      scopeActivityItems(scoped, {
        serverId: "srv",
        projectKey: activityProjectKey("srv", "project-a"),
      }).map((item) => item.agentId),
    ).toEqual(["a1"]);
  });

  it("derives project filter options from the authorized items, host-scoped", () => {
    const scoped = buildActivityItems([
      makeHost({
        serverId: "srv",
        agents: [agent({ id: "a1", requiresAttention: true, attentionReason: "finished" })],
        workspaces: [workspace({ id: "ws-1" })],
      }),
      makeHost({
        serverId: "other",
        agents: [agent({ id: "b1", requiresAttention: true, attentionReason: "finished" })],
        workspaces: [workspace({ id: "ws-1", projectId: "project-b", projectName: "Project B" })],
      }),
    ]);
    expect(
      activityProjectOptions(scoped)
        .map((option) => option.label)
        .sort(),
    ).toEqual(["Project A", "Project B"]);
    expect(activityProjectOptions(scoped, "srv").map((option) => option.label)).toEqual([
      "Project A",
    ]);
  });

  it("orders sections needs input, ready to review, then working", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "perm", pendingPermissions: 1 }),
          agent({
            id: "err",
            status: "error",
            requiresAttention: true,
            attentionReason: "error",
            lastError: "boom",
          }),
          agent({
            id: "ready",
            requiresAttention: true,
            attentionReason: "finished",
            attentionTimestamp: new Date(5_000),
          }),
          agent({ id: "run", turnOpen: true }),
        ],
      }),
    ]);
    const sections = groupActivitySections(items);
    expect(sections.map((section) => section.id)).toEqual(["needs_input", "review", "working"]);
    // A failed agent still needs a person, so it stays in the first section.
    expect(sections[0].items.map((item) => item.agentId)).toEqual(["perm", "err"]);
    expect(sections[1].items.map((item) => item.agentId)).toEqual(["ready"]);
    expect(sections[2].items.map((item) => item.agentId)).toEqual(["run"]);
  });

  it("omits empty sections and never duplicates an agent across sections", () => {
    const readyOnly = buildActivityItems([
      makeHost({
        agents: [agent({ id: "ready", requiresAttention: true, attentionReason: "finished" })],
      }),
    ]);
    const sections = groupActivitySections(readyOnly);
    expect(sections.map((section) => section.id)).toEqual(["review"]);
    const flattened = sectionKeys(sections);
    expect(new Set(flattened).size).toBe(flattened.length);
  });

  it("keeps a mixed project under the sections its agents belong to", () => {
    const items = buildActivityItems([
      makeHost({
        agents: [
          agent({ id: "blocked", workspaceId: "ws-1", pendingPermissions: 1 }),
          agent({ id: "working", workspaceId: "ws-1", turnOpen: true }),
        ],
      }),
    ]);
    const sections = groupActivitySections(items);
    const keys = sectionKeys(sections);
    expect(new Set(keys)).toEqual(new Set(items.map((item) => item.key)));
  });

  it("keys agents by host so identical ids on two hosts do not merge", () => {
    const hostA = buildActivityItems([
      makeHost({
        agents: [agent({ id: "same", requiresAttention: true, attentionReason: "finished" })],
      }),
    ]);
    const hostB = buildActivityItems([
      makeHost({
        serverId: "other",
        agents: [agent({ id: "same", requiresAttention: true, attentionReason: "finished" })],
      }),
    ]);
    expect(hostA[0].key).toBe(activityAgentKey("srv", "same"));
    expect(hostB[0].key).toBe(activityAgentKey("other", "same"));
    expect(collectActivityCounts([...hostA, ...hostB]).total).toBe(2);
  });
});
