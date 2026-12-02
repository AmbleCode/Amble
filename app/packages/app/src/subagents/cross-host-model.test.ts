import { describe, expect, it } from "vitest";
import type { Agent, SessionState } from "@/stores/session-store";
import {
  crossHostAgentBucket,
  crossHostAgentLabel,
  crossHostDirectoryAgents,
  crossHostDirectoryState,
} from "./cross-host-model";

const client = {} as NonNullable<SessionState["client"]>;
const session = {
  client,
  serverInfo: {
    serverId: "remote",
    hostname: "Remote",
    version: "1",
    permissions: ["workspace.read", "workspace.write"],
  },
  agents: new Map<string, Agent>(),
  workspaces: new Map(),
} satisfies Pick<SessionState, "client" | "serverInfo" | "agents" | "workspaces">;
const runtime = {
  client,
  connectionStatus: "online" as const,
  agentDirectoryStatus: "ready" as const,
  hasEverLoadedAgentDirectory: true,
};
function agent(id: string, overrides: Partial<Agent> = {}): Agent {
  return {
    id,
    serverId: "remote",
    title: id,
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    pendingPermissions: [],
    requiresAttention: false,
    lastActivityAt: new Date("2026-10-14T00:00:00Z"),
    ...overrides,
  } as Agent;
}

describe("cross-host Subagents directory admission", () => {
  it("preserves the full computer and model names for responsive layout", () => {
    expect(crossHostAgentLabel("MacBook Pro", "gpt-6.1")).toBe("MacBook Pro - gpt-6.1");
    expect(crossHostAgentLabel(" PC ", "claude-opus")).toBe("PC - claude-opus");
    expect(crossHostAgentLabel("🖥️Jon’s PC", "model-name")).toBe("🖥️Jon’s PC - model-name");
  });
  it("admits an authorized current connection", () => {
    expect(crossHostDirectoryState("remote", session, runtime)).toBe("ready");
  });
  it.each<{ permissions: NonNullable<NonNullable<SessionState["serverInfo"]>["permissions"]> }>([
    { permissions: [] },
    { permissions: ["workspace.read"] },
    { permissions: ["workspace.write"] },
  ])("denies insufficient permissions $permissions", ({ permissions }) => {
    expect(
      crossHostDirectoryState(
        "remote",
        { ...session, serverInfo: { ...session.serverInfo, permissions } },
        runtime,
      ),
    ).toBe("denied");
  });
  it("fails closed for older hosts without permission metadata", () => {
    expect(
      crossHostDirectoryState(
        "remote",
        { ...session, serverInfo: { ...session.serverInfo, permissions: undefined } },
        runtime,
      ),
    ).toBe("unsupported");
  });
  it("rejects foreign host identity and waits for a replacement connection", () => {
    expect(crossHostDirectoryState("foreign", session, runtime)).toBe("denied");
    expect(
      crossHostDirectoryState("remote", session, { ...runtime, client: {} as typeof client }),
    ).toBe("loading");
    expect(crossHostDirectoryState("remote", session, { ...runtime, client: null })).toBe(
      "loading",
    );
  });
  it("distinguishes offline, first load, refresh and directory errors", () => {
    expect(crossHostDirectoryState("remote", session, null)).toBe("loading");
    expect(
      crossHostDirectoryState("remote", session, { ...runtime, connectionStatus: "offline" }),
    ).toBe("offline");
    expect(
      crossHostDirectoryState("remote", session, { ...runtime, connectionStatus: "connecting" }),
    ).toBe("loading");
    expect(
      crossHostDirectoryState("remote", session, {
        ...runtime,
        agentDirectoryStatus: "initial_loading",
        hasEverLoadedAgentDirectory: false,
      }),
    ).toBe("loading");
    expect(
      crossHostDirectoryState("remote", session, {
        ...runtime,
        agentDirectoryStatus: "revalidating",
      }),
    ).toBe("ready");
    expect(
      crossHostDirectoryState("remote", session, {
        ...runtime,
        agentDirectoryStatus: "error_before_first_success",
      }),
    ).toBe("failed");
    expect(
      crossHostDirectoryState("remote", session, {
        ...runtime,
        agentDirectoryStatus: "error_after_ready",
      }),
    ).toBe("stale");
  });
  it.each(["loading", "offline", "denied", "unsupported", "failed"] as const)(
    "hides cached agents when %s",
    (state) => {
      expect(
        crossHostDirectoryAgents(
          state,
          {
            ...session,
            agents: new Map([["secret", agent("secret")]]),
          },
          new Set(["secret"]),
        ),
      ).toEqual([]);
    },
  );
  it("keeps only this chat's creations, prioritizes input and excludes archives/foreign records", () => {
    const agents = [
      agent("idle"),
      agent("child", {
        parentAgentId: "idle",
        status: "running",
        turn: {
          phase: "open",
          cancellationRequestId: null,
          startedAt: new Date("2026-10-14T00:00:00Z"),
          turnId: "turn",
        },
      }),
      agent("waiting", { pendingPermissions: [{}] as Agent["pendingPermissions"] }),
      agent("archived", { archivedAt: new Date() }),
      agent("foreign", { serverId: "different" }),
    ];
    const input = { ...session, agents: new Map(agents.map((a) => [a.id, a])) };
    const childIds = new Set(["waiting", "child", "archived", "foreign"]);
    expect(crossHostDirectoryAgents("ready", input, childIds).map((a) => a.id)).toEqual([
      "waiting",
      "child",
    ]);
    expect(crossHostDirectoryAgents("stale", input, childIds)).toEqual(
      crossHostDirectoryAgents("ready", input, childIds),
    );
    expect(crossHostAgentBucket(agent("old-running", { status: "running" }))).toBe("done");
  });
});
