import { describe, expect, it, vi } from "vitest";
import { normalizeAgentSnapshot } from "@/utils/agent-snapshots";
import { pendingPinnedAgentIds, restorePinnedAgent } from "./pinned-agent-restoration";

const historicalAgent = () =>
  normalizeAgentSnapshot(
    {
      id: "history",
      provider: "codex",
      cwd: "/repo",
      workspaceId: "workspace",
      createdAt: "2026-10-14T00:00:00.000Z",
      updatedAt: "2026-10-14T00:00:00.000Z",
      lastUserMessageAt: null,
      status: "idle",
      model: null,
      currentModeId: null,
      availableModes: [],
      pendingPermissions: [],
      persistence: null,
      title: "History",
      labels: {},
      archivedAt: "2026-10-14T00:01:00.000Z",
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: true,
        supportsMcpServers: true,
        supportsReasoningStream: true,
        supportsToolInvocations: true,
      },
    },
    "host",
  );

describe("pinned chat restoration", () => {
  it("verifies only unknown pinned chats instead of treating the active list as all history", () => {
    expect(
      pendingPinnedAgentIds({
        pinnedAgentIds: ["history", "active", "history"],
        knownAgentIds: new Set(["active"]),
      }),
    ).toEqual(new Set(["history"]));
  });

  it("accepts history returned by the saved host for the saved workspace", async () => {
    const agent = historicalAgent();
    const accept = vi.fn();
    const reject = vi.fn();
    await restorePinnedAgent({
      agentId: "history",
      workspaceId: "workspace",
      isCurrent: () => true,
      fetch: async () => agent,
      accept,
      reject,
    });
    expect(accept).toHaveBeenCalledWith(agent);
    expect(reject).not.toHaveBeenCalled();
  });

  it.each(["missing", "other-workspace", "other-agent"])(
    "rejects a confirmed %s target",
    async (kind) => {
      const agent =
        kind === "missing"
          ? null
          : {
              ...historicalAgent(),
              ...(kind === "other-workspace" ? { workspaceId: "elsewhere" } : { id: "other" }),
            };
      const accept = vi.fn();
      const reject = vi.fn();
      await restorePinnedAgent({
        agentId: "history",
        workspaceId: "workspace",
        isCurrent: () => true,
        fetch: async () => agent,
        accept,
        reject,
      });
      expect(reject).toHaveBeenCalledOnce();
      expect(accept).not.toHaveBeenCalled();
    },
  );

  it.each(["offline", "denied"])("retains saved work when lookup is %s", async (message) => {
    const accept = vi.fn();
    const reject = vi.fn();
    await restorePinnedAgent({
      agentId: "history",
      workspaceId: "workspace",
      isCurrent: () => true,
      fetch: async () => {
        throw new Error(message);
      },
      accept,
      reject,
    });
    expect(accept).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "ignores a late %s result after selection or connection changes",
    async (found) => {
      let current = true;
      const accept = vi.fn();
      const reject = vi.fn();
      await restorePinnedAgent({
        agentId: "history",
        workspaceId: "workspace",
        isCurrent: () => current,
        fetch: async () => {
          current = false;
          return found ? historicalAgent() : null;
        },
        accept,
        reject,
      });
      expect(accept).not.toHaveBeenCalled();
      expect(reject).not.toHaveBeenCalled();
    },
  );

  it("does not start an obsolete lookup", async () => {
    const fetch = vi.fn();
    await restorePinnedAgent({
      agentId: "history",
      workspaceId: "workspace",
      isCurrent: () => false,
      fetch,
      accept: vi.fn(),
      reject: vi.fn(),
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
