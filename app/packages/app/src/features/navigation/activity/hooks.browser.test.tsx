import { act, Profiler } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { useSessionStore, type Agent, type WorkspaceDescriptor } from "@/stores/session-store";
import type { StreamItem } from "@/types/stream";
import { useActivityCounts, useActivityItems } from "./hooks";

const runtime = vi.hoisted(() => ({
  hosts: [{ serverId: "activity-hooks-local" }, { serverId: "activity-hooks-remote" }],
  acquired: vi.fn(),
  released: vi.fn(),
}));

// Keep the production hooks, model, selectors and session store. Only the host
// registry/directory-demand dependency is supplied here; no daemon is started.
vi.mock("@/runtime/host-runtime", () => {
  const owner = {
    acquireDirectoryDemand(serverId: string) {
      runtime.acquired(serverId);
      return () => runtime.released(serverId);
    },
  };
  return { useHosts: () => runtime.hosts, getHostRuntimeStore: () => owner };
});

const LOCAL = "activity-hooks-local";
const REMOTE = "activity-hooks-remote";
const AGENT = "activity-root";
const commits = { items: 0, counts: 0 };

function recordCommit(id: string) {
  if (id === "items") commits.items++;
  else commits.counts++;
}

function workspace(name: string): WorkspaceDescriptor {
  return {
    id: "activity-workspace",
    projectId: "activity-project",
    projectDisplayName: "Activity project",
    projectRootPath: "/activity-project",
    workspaceDirectory: "/activity-project",
    projectKind: "git",
    workspaceKind: "local_checkout",
    name,
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

function agent(): Agent {
  return {
    id: AGENT,
    serverId: LOCAL,
    provider: "claude",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(1000),
    lastUserMessageAt: null,
    lastActivityAt: new Date(1000),
    capabilities: {} as Agent["capabilities"],
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: "Review app",
    cwd: "/activity-project",
    workspaceId: "activity-workspace",
    model: null,
    parentAgentId: null,
    labels: {},
    requiresAttention: false,
    attentionReason: null,
  };
}

test("real Activity hooks skip unrelated commits, publish directory changes and release demand", async () => {
  runtime.acquired.mockClear();
  runtime.released.mockClear();
  const store = useSessionStore.getState();
  store.initializeSession(LOCAL, null);
  store.initializeSession(REMOTE, null);
  store.setWorkspaces(LOCAL, new Map([["activity-workspace", workspace("Original")]]));
  const rootAgent = agent();
  store.setAgents(LOCAL, new Map([[AGENT, rootAgent]]));
  commits.items = 0;
  commits.counts = 0;

  function Items() {
    const items = useActivityItems();
    return (
      <output data-testid="activity-items">
        {items
          .filter((item) => item.serverId === LOCAL)
          .map(
            (item) => `${item.title}|${item.workspaceName}|${item.taskProgress?.currentTask ?? ""}`,
          )
          .join(";")}
      </output>
    );
  }

  function Counts() {
    const counts = useActivityCounts();
    return <output data-testid="activity-count">{counts.byHost[LOCAL] ?? 0}</output>;
  }

  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const output = (id: string) => container.querySelector(`[data-testid="${id}"]`)?.textContent;
  try {
    await act(async () => {
      root.render(
        <>
          <Profiler id="items" onRender={recordCommit}>
            <Items />
          </Profiler>
          <Profiler id="counts" onRender={recordCommit}>
            <Counts />
          </Profiler>
        </>,
      );
    });
    expect(output("activity-count")).toBe("0");
    expect(runtime.acquired.mock.calls).toEqual([[LOCAL], [REMOTE]]);
    commits.items = 0;
    commits.counts = 0;

    await act(async () => {
      store.setAgentStreamHead(
        REMOTE,
        new Map<string, StreamItem[]>([
          [
            "other-agent",
            [
              {
                kind: "assistant_message",
                id: "remote-text",
                text: "More text",
                timestamp: new Date(2000),
              },
            ],
          ],
        ]),
      );
      store.setFocusedAgentId(REMOTE, "other-agent");
    });
    expect(commits).toEqual({ items: 0, counts: 0 });
    expect(output("activity-count")).toBe("0");

    await act(async () => {
      store.setAgents(
        LOCAL,
        new Map<string, Agent>([
          [AGENT, { ...rootAgent, requiresAttention: true, attentionReason: "finished" }],
        ]),
      );
    });
    expect(output("activity-count")).toBe("1");
    expect(output("activity-items")).toBe("Review app|Original|");
    expect(commits.items).toBeGreaterThan(0);
    expect(commits.counts).toBeGreaterThan(0);

    const beforeWorkspace = { ...commits };
    await act(async () => {
      store.setWorkspaces(LOCAL, new Map([["activity-workspace", workspace("Renamed")]]));
    });
    expect(output("activity-items")).toBe("Review app|Renamed|");
    expect(commits.items).toBeGreaterThan(beforeWorkspace.items);
    expect(commits.counts).toBeGreaterThan(beforeWorkspace.counts);

    const beforeTasks = { ...commits };
    await act(async () => {
      store.setAgentStreamState(LOCAL, AGENT, {
        taskSnapshot: [{ id: "review", text: "Review changes", completed: false }],
      });
    });
    expect(output("activity-items")).toBe("Review app|Renamed|Review changes");
    expect(output("activity-count")).toBe("1");
    expect(commits.items).toBeGreaterThan(beforeTasks.items);
    expect(commits.counts).toBeGreaterThan(beforeTasks.counts);
    expect(runtime.acquired.mock.calls).toEqual([[LOCAL], [REMOTE]]);
    expect(runtime.released).not.toHaveBeenCalled();
    expect(useSessionStore.getState().sessions[LOCAL]?.agents.get(AGENT)?.requiresAttention).toBe(
      true,
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    store.clearSession(LOCAL);
    store.clearSession(REMOTE);
  }
  expect(runtime.released.mock.calls).toEqual([[LOCAL], [REMOTE]]);
});
