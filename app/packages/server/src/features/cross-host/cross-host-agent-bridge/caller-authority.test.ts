import { describe, expect, it } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { createCrossHostAgentCallerAuthority } from "./caller-authority.js";

const caller = { agentId: "caller", workspaceId: "source" };
const request = {
  requestId: "test",
  operation: "inspect" as const,
  serverId: "target",
  projectId: "target-project",
  workspaceId: "target-workspace",
  agentId: "target-agent",
};
const discovery = { requestId: request.requestId, operation: "discover" as const };

function fixture() {
  let agent: {
    workspaceId?: string;
    owner?:
      | { kind: "device"; principalId: string }
      | { kind: "daemon"; daemonId: string; executionId: string };
  } | null = { workspaceId: "source", owner: { kind: "device", principalId: "principal" } };
  const principal = { permissions: [...OWNER_PERMISSIONS] as string[] };
  let revoked = false;
  let ownersChat = true;
  const authorize = createCrossHostAgentCallerAuthority({
    serverId: "local",
    ownersChat: async () => ownersChat,
    agent: () => agent,
    requirePrincipal: () => {
      if (revoked) throw new Error("OWNER_CREDENTIAL_DENIED");
      return principal;
    },
  });
  return {
    authorize,
    setAgent: (value: typeof agent) => {
      agent = value;
    },
    principal,
    writtenBySomeoneElse: () => {
      ownersChat = false;
    },
    revoke: () => {
      revoked = true;
    },
  };
}

describe("cross-host managed caller authority", () => {
  it("requires live source write authority for an exact request response", async () => {
    const f = fixture();
    const respond = {
      ...request,
      operation: "respond" as const,
      permissionRequestId: "permission-1",
      response: { behavior: "deny" as const },
    };
    await expect(f.authorize(caller, respond)).resolves.toBe("owner");
    f.principal.permissions = ["workspace.read", "daemon.read"];
    await expect(f.authorize(caller, respond)).resolves.toBeNull();
    await expect(f.authorize(caller, request)).resolves.toBe("owner");
    f.revoke();
    await expect(f.authorize(caller, respond)).resolves.toBeNull();
  });

  it("starts no work elsewhere for a chat somebody else wrote into", async () => {
    const f = fixture();
    f.writtenBySomeoneElse();
    for (const operation of ["create", "create_workspace", "send", "respond"] as const)
      await expect(
        f.authorize(caller, { ...request, operation } as Parameters<typeof f.authorize>[1]),
      ).resolves.toBeNull();
    await expect(f.authorize(caller, request)).resolves.toBe("owner");
    await expect(f.authorize(caller, discovery)).resolves.toBe("owner");
  });

  it("allows managed local and current Owner callers", async () => {
    const f = fixture();
    await expect(f.authorize(caller, request)).resolves.toBe("owner");
    await expect(f.authorize(caller, discovery)).resolves.toBe("owner");
    await expect(
      f.authorize(caller, { ...request, operation: "send", prompt: "Continue" }),
    ).resolves.toBe("owner");
    f.setAgent({ workspaceId: "source" });
    await expect(f.authorize(caller, request)).resolves.toBe("owner");
    f.setAgent({
      workspaceId: "source",
      owner: { kind: "daemon", daemonId: "local", executionId: "run" },
    });
    await expect(f.authorize(caller, request)).resolves.toBe("owner");
  });

  it("accepts the host-stamped local owner without a registered principal", async () => {
    const f = fixture();
    f.revoke(); // The registry knows no principal; only the local owner may pass.
    f.setAgent({ workspaceId: "source", owner: { kind: "device", principalId: "owner" } });
    await expect(f.authorize(caller, discovery)).resolves.toBe("owner");
    await expect(
      f.authorize(caller, { ...request, operation: "send", prompt: "Continue" }),
    ).resolves.toBe("owner");
    f.setAgent({ workspaceId: "other", owner: { kind: "device", principalId: "owner" } });
    await expect(f.authorize(caller, discovery)).resolves.toBeNull();
    f.setAgent({ workspaceId: "source", owner: { kind: "device", principalId: "stranger" } });
    await expect(f.authorize(caller, discovery)).resolves.toBeNull();
  });

  it("denies missing agents, substituted workspaces and foreign daemon provenance", async () => {
    const f = fixture();
    f.setAgent(null);
    await expect(f.authorize(caller, request)).resolves.toBeNull();
    f.setAgent({ workspaceId: "other" });
    await expect(f.authorize(caller, request)).resolves.toBeNull();
    f.setAgent({
      workspaceId: "source",
      owner: { kind: "daemon", daemonId: "foreign", executionId: "run" },
    });
    await expect(f.authorize(caller, request)).resolves.toBeNull();
  });

  it("denies revoked principals and removed permissions", async () => {
    const f = fixture();
    f.principal.permissions = ["desktop.use"];
    await expect(f.authorize(caller, request)).resolves.toBeNull();
    f.principal.permissions = [...OWNER_PERMISSIONS];
    f.revoke();
    await expect(f.authorize(caller, request)).resolves.toBeNull();
  });

  it("refuses discovery without write authority while retaining legacy reads", async () => {
    const f = fixture();
    f.principal.permissions = ["workspace.read"];
    await expect(f.authorize(caller, discovery)).resolves.toBeNull();
    await expect(f.authorize(caller, request)).resolves.toBe("owner");
  });
});
