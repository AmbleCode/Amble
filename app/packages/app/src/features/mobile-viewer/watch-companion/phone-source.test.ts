import { describe, expect, it } from "vitest";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { readPhoneWatchTargets, watchApprovalFor, type PhoneWatchSource } from "./phone-source";

function fixture() {
  const agent = {
    id: "a",
    workspaceId: "w",
    title: "Build",
    status: "running",
    pendingPermissions: [],
    lastActivityAt: new Date(10),
    cwd: "/private/source",
    runtimeInfo: { sessionId: "private-provider-id" },
  } as unknown as Agent;
  const workspace = {
    id: "w",
    projectId: "p",
    projectDisplayName: "Garden",
  } as WorkspaceDescriptor;
  const connection = {
    online: true,
    identity: "client:1",
    permissions: ["workspace.read", "workspace.write"],
  };
  const source: PhoneWatchSource = {
    hosts: [{ serverId: "h", label: "My Mac" }],
    sessions: {
      h: {
        hasHydratedAgents: true,
        agents: new Map([[agent.id, agent]]),
        workspaces: new Map([[workspace.id, workspace]]),
        agentStreamTail: new Map([
          [
            agent.id,
            [{ kind: "assistant_message", id: "reply", text: "Done", timestamp: new Date() }],
          ],
        ]),
      },
    },
    connection: () => connection,
    isWorking: () => true,
  };
  return { source, connection, agent, workspace };
}
describe("watch phone projection", () => {
  it("projects only the readable, host-authorized agent fields", () => {
    const f = fixture();
    expect(readPhoneWatchTargets(f.source)).toEqual([
      {
        serverId: "h",
        agentId: "a",
        identity: '["client:1","w","p"]',
        title: "Build",
        computer: "My Mac",
        project: "Garden",
        status: "working",
        latestReply: "Done",
        updatedAt: 10,
      },
    ]);
    const json = JSON.stringify(readPhoneWatchTargets(f.source));
    expect(json).not.toContain("/private/source");
    expect(json).not.toContain("private-provider-id");
  });
  it.each([undefined, [], ["workspace.read"], ["workspace.write"]])(
    "denies missing development permissions %j",
    (permissions) => {
      const f = fixture();
      f.source.connection = () => ({ ...f.connection, permissions });
      expect(readPhoneWatchTargets(f.source)).toEqual([]);
    },
  );
  it.each(["offline", "unhydrated", "archived", "archiving", "no-workspace", "missing-host"])(
    "excludes %s data",
    (state) => {
      const f = fixture();
      if (state === "offline") f.connection.online = false;
      if (state === "unhydrated") f.source.sessions.h!.hasHydratedAgents = false;
      if (state === "archived") f.agent.archivedAt = new Date();
      if (state === "archiving") f.workspace.archivingAt = new Date().toISOString();
      if (state === "no-workspace") f.agent.workspaceId = undefined;
      if (state === "missing-host") f.source.hosts = [];
      expect(readPhoneWatchTargets(f.source)).toEqual([]);
    },
  );
  it("does not acknowledge attention by listing agents", () => {
    const f = fixture();
    f.agent.requiresAttention = true;
    f.agent.attentionReason = "permission";
    expect(readPhoneWatchTargets(f.source)[0].status).toBe("needsInput");
    expect(f.agent.requiresAttention).toBe(true);
    expect(f.agent.attentionReason).toBe("permission");
  });
});

describe("pending requests held outside the agent snapshot", () => {
  const request = {
    id: "per_1",
    provider: "opencode",
    kind: "tool",
    name: "shell",
    description: "echo hello",
    actions: [
      { id: "once", label: "Allow once", behavior: "allow" },
      { id: "always", label: "Always allow", behavior: "allow" },
      { id: "reject", label: "Deny", behavior: "deny" },
    ],
  };

  it("offers the approval when only the live request map holds it", () => {
    const f = fixture();
    f.source.sessions.h!.pendingPermissions = new Map([
      ["k", { key: "k", agentId: "a", request: request as never }],
    ]);
    const [target] = readPhoneWatchTargets(f.source);
    expect(f.agent.pendingPermissions).toEqual([]);
    expect(target.status).toBe("needsInput");
    expect(target.approval).toMatchObject({
      requestId: "per_1",
      allowActionId: "once",
      denyActionId: "reject",
    });
  });

  it("ignores live requests that belong to another agent", () => {
    const f = fixture();
    f.source.sessions.h!.pendingPermissions = new Map([
      ["k", { key: "k", agentId: "other", request: request as never }],
    ]);
    const [target] = readPhoneWatchTargets(f.source);
    expect(target.status).toBe("working");
    expect(target.approval).toBeUndefined();
  });

  it("falls back to the agent snapshot when the live map has nothing for it", () => {
    const f = fixture();
    f.agent.pendingPermissions = [request as never];
    f.source.sessions.h!.pendingPermissions = new Map();
    expect(readPhoneWatchTargets(f.source)[0].approval).toMatchObject({ requestId: "per_1" });
  });

  it("prefers the live request over a stale snapshot entry", () => {
    const f = fixture();
    f.agent.pendingPermissions = [{ ...request, id: "stale" } as never];
    f.source.sessions.h!.pendingPermissions = new Map([
      ["k", { key: "k", agentId: "a", request: request as never }],
    ]);
    expect(readPhoneWatchTargets(f.source)[0].approval).toMatchObject({ requestId: "per_1" });
  });
});

describe("watchApprovalFor", () => {
  const tool = (extra: object = {}) => ({
    pendingPermissions: [
      {
        id: "p1",
        provider: "claude",
        name: "Bash",
        kind: "tool",
        description: "npm test",
        ...extra,
      },
    ],
  });
  it("offers one plain native tool request only", () => {
    expect(watchApprovalFor(tool() as never)).toMatchObject({
      requestId: "p1",
      detail: "npm test",
    });
    expect(watchApprovalFor({ pendingPermissions: [] } as never)).toBeUndefined();
    expect(watchApprovalFor(tool({ kind: "plan" }) as never)).toBeUndefined();
    expect(watchApprovalFor(tool({ provider: "acp-custom" }) as never)).toBeUndefined();
    expect(
      watchApprovalFor(
        tool({ actions: [{ id: "always", label: "Always", behavior: "allow" }] }) as never,
      ),
    ).toBeUndefined();
    expect(
      watchApprovalFor({
        pendingPermissions: [...tool().pendingPermissions, ...tool().pendingPermissions],
      } as never),
    ).toBeUndefined();
  });

  describe("requests that list actions", () => {
    const once = { id: "once", label: "Allow once", behavior: "allow" };
    const always = { id: "always", label: "Always allow", behavior: "allow" };
    const reject = { id: "reject", label: "Deny", behavior: "deny" };

    it("names the one-time allow and the deny of a real OpenCode request, never the lasting allow", () => {
      // The exact action list OpenCode's v2 permissions send (opencode/v2/permissions.ts).
      const approval = watchApprovalFor(
        tool({ provider: "opencode", actions: [once, always, reject] }) as never,
      );
      expect(approval).toMatchObject({
        requestId: "p1",
        allowActionId: "once",
        denyActionId: "reject",
      });
      expect(JSON.stringify(approval)).not.toContain("always");
    });

    it("names only the allow when the request lists no deny action", () => {
      const approval = watchApprovalFor(
        tool({ provider: "opencode", actions: [once, always] }) as never,
      );
      expect(approval).toMatchObject({ allowActionId: "once" });
      expect(approval).not.toHaveProperty("denyActionId");
    });

    it("keeps a plain request free of an action id", () => {
      expect(watchApprovalFor(tool({ provider: "opencode" }) as never)).not.toHaveProperty(
        "allowActionId",
      );
    });

    it("leaves the answer on the phone without a known one-time allow", () => {
      expect(
        watchApprovalFor(tool({ provider: "opencode", actions: [always] }) as never),
      ).toBeUndefined();
      expect(
        watchApprovalFor(
          tool({ provider: "opencode", actions: [{ ...once, id: "approve" }, always] }) as never,
        ),
      ).toBeUndefined();
    });

    it("does not trust another provider's action ids", () => {
      expect(
        watchApprovalFor(tool({ provider: "claude", actions: [once, always] }) as never),
      ).toBeUndefined();
      expect(
        watchApprovalFor(tool({ provider: "codex", actions: [once, always] }) as never),
      ).toBeUndefined();
    });

    it("leaves the answer on the phone when the deny action is not the known one", () => {
      expect(
        watchApprovalFor(
          tool({
            provider: "opencode",
            actions: [once, always, { ...reject, id: "something-else" }],
          }) as never,
        ),
      ).toBeUndefined();
      expect(
        watchApprovalFor(tool({ provider: "claude", actions: [once, always, reject] }) as never),
      ).toBeUndefined();
    });
  });
});
