/** @vitest-environment jsdom */
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { getOpenAgentTabLabel } from "@getpaseo/protocol/agent-labels";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Agent } from "@/stores/session-store";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { useOpenAgentTabLabels } from "./use-open-agent-tab-labels";

const fixture = vi.hoisted(() => ({
  agents: new Map<string, Agent>(),
  clientId: vi.fn<() => Promise<string>>(),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: { host: { agents: fixture.agents, agentDetails: null } },
    }),
}));
vi.mock("@/utils/client-id", () => ({ getOrCreateClientId: () => fixture.clientId() }));

const label = getOpenAgentTabLabel("browser");
const child: WorkspaceTab = {
  tabId: "agent_child",
  target: { kind: "agent", agentId: "child" },
  createdAt: 1,
};
interface View {
  tabs: WorkspaceTab[];
  sheetTabs: WorkspaceTab[];
  enabled?: boolean;
}
function mount(initial: View) {
  const updateAgent = vi.fn(async (_id: string, update: { labels: Record<string, string> }) => {
    Object.assign(fixture.agents.get("child")!.labels, update.labels);
  });
  const client = { updateAgent } as unknown as DaemonClient;
  const hook = renderHook(
    (view: View) =>
      useOpenAgentTabLabels({
        ...view,
        client,
        serverId: "host",
        enabled: view.enabled ?? true,
      }),
    { initialProps: initial },
  );
  return { ...hook, updateAgent };
}
async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  fixture.agents.clear();
  fixture.agents.set("child", { id: "child", parentAgentId: "parent", labels: {} } as Agent);
  fixture.clientId.mockReset().mockResolvedValue("browser");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("open child conversation protection", () => {
  it("marks a visible sheet and releases it after implicit dismissal", async () => {
    const hook = mount({ tabs: [child], sheetTabs: [child] });
    await waitFor(() =>
      expect(hook.updateAgent).toHaveBeenCalledWith("child", { labels: { [label]: "true" } }),
    );
    hook.rerender({ tabs: [], sheetTabs: [] });
    await waitFor(() =>
      expect(hook.updateAgent).toHaveBeenCalledWith("child", { labels: { [label]: "false" } }),
    );
  });

  it("keeps a promoted sheet protected while the child remains in a pane", async () => {
    const hook = mount({ tabs: [child], sheetTabs: [child] });
    await waitFor(() => expect(hook.updateAgent).toHaveBeenCalledTimes(1));
    hook.rerender({ tabs: [child], sheetTabs: [] });
    await flush();
    expect(hook.updateAgent).toHaveBeenCalledTimes(1);
    expect(fixture.agents.get("child")?.labels[label]).toBe("true");
  });

  it("does not mark a sheet open after its delayed client identity resolves", async () => {
    let resolveId!: (id: string) => void;
    fixture.clientId.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveId = resolve;
        }),
    );
    const hook = mount({ tabs: [child], sheetTabs: [child] });
    const opening = resolveId;
    hook.rerender({ tabs: [], sheetTabs: [] });
    const closing = resolveId;
    await act(async () => {
      opening("browser");
      closing("browser");
    });
    expect(hook.updateAgent.mock.calls).toEqual([["child", { labels: { [label]: "false" } }]]);
  });

  it("retries a failed dismissal without losing the pending release", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const hook = mount({ tabs: [child], sheetTabs: [child] });
    await flush();
    hook.updateAgent.mockRejectedValueOnce(new Error("offline"));
    hook.rerender({ tabs: [], sheetTabs: [] });
    await flush();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(hook.updateAgent).toHaveBeenLastCalledWith("child", { labels: { [label]: "false" } });
    expect(fixture.agents.get("child")?.labels[label]).toBe("false");
  });

  it("cancels a pending release if the child reopens before identity resolution", async () => {
    const hook = mount({ tabs: [child], sheetTabs: [child] });
    await waitFor(() => expect(hook.updateAgent).toHaveBeenCalledTimes(1));
    let resolveId!: (id: string) => void;
    fixture.clientId.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveId = resolve;
        }),
    );
    hook.rerender({ tabs: [], sheetTabs: [] });
    const closing = resolveId;
    hook.rerender({ tabs: [child], sheetTabs: [child] });
    const reopening = resolveId;
    await act(async () => {
      closing("browser");
      reopening("browser");
    });
    expect(hook.updateAgent).toHaveBeenCalledTimes(1);
  });
});
