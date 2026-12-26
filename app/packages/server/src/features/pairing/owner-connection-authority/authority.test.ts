import { describe, expect, it, vi } from "vitest";
import { createAgentMessageAuthority, isOwnerPrincipal, type MessageAgent } from "./index.js";

const OWNER = { permissions: ["daemon.manage", "workspace.write"] };
const VIEWER = { permissions: ["workspace.read"] };
const APP_ONLY = { permissions: ["preview.view"] };
const WRITER = { permissions: ["workspace.write"] };
const MANAGER_ONLY = { permissions: ["daemon.manage"] };

function setup(principals: Record<string, unknown>, agents: Record<string, MessageAgent>) {
  const audit = vi.fn();
  const authorize = createAgentMessageAuthority({
    read: async (id) => agents[id] ?? null,
    workspaceActive: async () => true,
    requirePrincipal: (id) => {
      const principal = principals[id];
      if (!principal) throw new Error("OWNER_CREDENTIAL_DENIED");
      return principal as never;
    },
    audit,
  });
  return { authorize, audit };
}

const owned = (principalId: string): MessageAgent => ({
  workspaceId: "w1",
  owner: { kind: "device", principalId },
});

function actor(principalId: string, current = () => {}) {
  return { principalId, assertCurrent: current };
}

describe("agent message authority with an Owner connection", () => {
  it("without a connection actor, a revoked stored owner is still denied", async () => {
    const { authorize } = setup({ A: OWNER }, { src: owned("A"), dst: owned("gone") });
    await expect(authorize("src", "dst")).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  });

  it("allows and audits an Owner connection prompting an agent of a revoked or other credential", async () => {
    const { authorize, audit } = setup(
      { A: OWNER, B: WRITER },
      { src: owned("A"), dst: owned("gone"), other: owned("B") },
    );
    await expect(authorize("src", "dst", actor("A"))).resolves.toBeUndefined();
    await expect(authorize("src", "other", actor("A"))).resolves.toBeUndefined();
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "OWNER_AUTHORITY_APPLIED",
        actorPrincipalId: "A",
        agentId: "dst",
        storedOwner: "gone",
      }),
    );
    // No audit row when the agent already belongs to the connection's own credential.
    expect(audit.mock.calls.some(([e]) => e.agentId === "src")).toBe(false);
  });

  it.each([
    ["Viewer", VIEWER],
    ["app-only viewer", APP_ONLY],
    ["write-only", WRITER],
    ["manage-only", MANAGER_ONLY],
  ])("%s connection does not gain Owner authority", async (_name, principal) => {
    const { authorize, audit } = setup(
      { A: principal, B: OWNER },
      { src: owned("A"), dst: owned("gone") },
    );
    await expect(authorize("src", "dst", actor("A"))).rejects.toThrow();
    expect(audit).not.toHaveBeenCalled();
    expect(isOwnerPrincipal(principal as never)).toBe(false);
  });

  it("an unknown or revoked connection principal is denied", async () => {
    const { authorize, audit } = setup({}, { src: owned("A"), dst: owned("gone") });
    await expect(authorize("src", "dst", actor("A"))).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    expect(audit).not.toHaveBeenCalled();
  });

  it("a connection that is no longer current is denied (expired, closed, downgraded)", async () => {
    const { authorize, audit } = setup({ A: OWNER }, { src: owned("A"), dst: owned("gone") });
    const dead = actor("A", () => {
      throw new Error("OWNER_CREDENTIAL_DENIED");
    });
    await expect(authorize("src", "dst", dead)).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    expect(audit).not.toHaveBeenCalled();
  });

  it("revocation between the checks and delivery is caught by the final recheck", async () => {
    const principals: Record<string, unknown> = { A: OWNER };
    const { authorize } = setup(principals, { src: owned("A"), dst: owned("gone") });
    let calls = 0;
    const flaky = actor("A", () => {
      if (++calls > 1) throw new Error("OWNER_CREDENTIAL_DENIED");
    });
    await expect(authorize("src", "dst", flaky)).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  });

  it("downgrade of the connection principal mid-flight is denied", async () => {
    const principals: Record<string, unknown> = { A: OWNER };
    const { authorize } = setup(principals, { src: owned("A"), dst: owned("gone") });
    const downgrade = actor("A", () => {
      principals.A = VIEWER;
    });
    await expect(authorize("src", "dst", downgrade)).rejects.toThrow();
  });

  it("a forged claim cannot supply authority: labels and unknown agents are not consulted", async () => {
    const forged: MessageAgent = {
      workspaceId: "w1",
      owner: { kind: "device", principalId: "gone" },
      ...({ labels: { "lyre.owner": "true", role: "owner" } } as object),
    };
    const { authorize } = setup({ A: OWNER }, { src: forged, dst: forged });
    await expect(authorize("src", "dst")).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    await expect(authorize("ghost", "dst", actor("A"))).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  });

  it("an agent-originated call carries no connection actor and keeps stored-owner checks", async () => {
    const { authorize } = setup({ A: OWNER }, { src: owned("A"), dst: owned("gone") });
    await expect(authorize("src", "dst", undefined)).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  });

  it("placement checks still apply to an Owner connection", async () => {
    const audit = vi.fn();
    const authorize = createAgentMessageAuthority({
      read: async () => owned("gone"),
      workspaceActive: async () => false,
      requirePrincipal: () => OWNER as never,
      audit,
    });
    await expect(authorize("a", "b", actor("A"))).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  });
});

// Re-pairing a device revokes its old grant. Agents created under it keep that grant as their
// stored owner, so agent-originated calls were denied until the agent was recreated.
describe("agent message authority when a stored owner credential is dead", () => {
  const driven = (storedOwner: string, driver?: string): MessageAgent => ({
    workspaceId: "w1",
    owner: { kind: "device", principalId: storedOwner },
    ...(driver ? { restartRecovery: { principalId: driver } } : {}),
  });

  function withHealing(principals: Record<string, unknown>, agents: Record<string, MessageAgent>) {
    const adoptOwner = vi.fn(async () => {});
    const audit = vi.fn();
    const authorize = createAgentMessageAuthority({
      read: async (id) => agents[id] ?? null,
      workspaceActive: async () => true,
      requirePrincipal: (id) => {
        if (!principals[id]) throw new Error("OWNER_CREDENTIAL_DENIED");
        return principals[id] as never;
      },
      adoptOwner,
      audit,
    });
    return { authorize, adoptOwner, audit };
  }

  it("acts under the live Owner that last drove the agent", async () => {
    const { authorize } = withHealing(
      { NEW: OWNER },
      { src: driven("old", "NEW"), dst: driven("old", "NEW") },
    );
    await expect(authorize("src", "dst")).resolves.toBeUndefined();
  });

  it("still denies when neither the stored owner nor the driver is live", async () => {
    const { authorize, adoptOwner } = withHealing(
      {},
      { src: driven("old", "also-old"), dst: driven("old") },
    );
    await expect(authorize("src", "dst")).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    expect(adoptOwner).not.toHaveBeenCalled();
  });

  it("a revoked source cannot message a live agent, even when the target is healthy", async () => {
    const { authorize, adoptOwner } = withHealing(
      { A: OWNER },
      { src: driven("old"), dst: driven("A") },
    );
    await expect(authorize("src", "dst")).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    expect(adoptOwner).not.toHaveBeenCalled();
  });

  it("a dead target is still denied for an agent-originated call", async () => {
    const { authorize } = withHealing({ A: OWNER }, { src: driven("A"), dst: driven("old") });
    await expect(authorize("src", "dst")).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  });

  it("a write-only driver can act but is never adopted as the owner", async () => {
    const { authorize, adoptOwner } = withHealing(
      { W: WRITER },
      { src: driven("old", "W"), dst: driven("old", "W") },
    );
    await expect(authorize("src", "dst")).resolves.toBeUndefined();
    expect(adoptOwner).not.toHaveBeenCalled();
  });

  it("a driver without workspace write authority is denied", async () => {
    const { authorize } = withHealing(
      { V: VIEWER },
      { src: driven("old", "V"), dst: driven("old", "V") },
    );
    await expect(authorize("src", "dst")).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  });

  it("records the live Owner on an agent whose stored owner is dead, and audits it", async () => {
    const { authorize, adoptOwner, audit } = withHealing(
      { NEW: OWNER },
      { src: driven("old", "NEW"), dst: driven("NEW") },
    );
    await authorize("src", "dst");
    expect(adoptOwner).toHaveBeenCalledTimes(1);
    expect(adoptOwner).toHaveBeenCalledWith("src", "NEW");
    expect(audit).toHaveBeenCalledWith({
      code: "OWNER_AUTHORITY_ADOPTED",
      actorPrincipalId: "NEW",
      agentId: "src",
      storedOwner: "old",
      sourceAgentId: "src",
    });
  });

  it("leaves a healthy agent alone", async () => {
    const { authorize, adoptOwner, audit } = withHealing(
      { A: OWNER, NEW: OWNER },
      { src: driven("A", "NEW"), dst: driven("A") },
    );
    await authorize("src", "dst");
    expect(adoptOwner).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("does not adopt when the host gave no way to record it", async () => {
    const authorize = createAgentMessageAuthority({
      read: async (id) => ({ src: driven("old", "NEW"), dst: driven("NEW") })[id] ?? null,
      workspaceActive: async () => true,
      requirePrincipal: (id) => {
        if (id !== "NEW") throw new Error("OWNER_CREDENTIAL_DENIED");
        return OWNER as never;
      },
      audit: vi.fn(),
    });
    await expect(authorize("src", "dst")).resolves.toBeUndefined();
  });

  it("a failed write never blocks a request that was already authorized", async () => {
    const { authorize, adoptOwner, audit } = withHealing(
      { NEW: OWNER },
      { src: driven("old", "NEW"), dst: driven("NEW") },
    );
    adoptOwner.mockRejectedValueOnce(new Error("disk full"));
    await expect(authorize("src", "dst")).resolves.toBeUndefined();
    expect(audit).not.toHaveBeenCalled();
  });

  it("audits nothing when the host leaves the record alone", async () => {
    const { authorize, adoptOwner, audit } = withHealing(
      { NEW: OWNER },
      { src: driven("old", "NEW"), dst: driven("NEW") },
    );
    adoptOwner.mockResolvedValueOnce(false as never);
    await expect(authorize("src", "dst")).resolves.toBeUndefined();
    expect(adoptOwner).toHaveBeenCalledTimes(1);
    expect(audit).not.toHaveBeenCalled();
  });

  it("an error that is not a revoked credential is not treated as one", async () => {
    const authorize = createAgentMessageAuthority({
      read: async () => driven("old", "NEW"),
      workspaceActive: async () => true,
      requirePrincipal: () => {
        throw new Error("STORE_UNAVAILABLE");
      },
      audit: vi.fn(),
    });
    await expect(authorize("src", "dst")).rejects.toThrow("STORE_UNAVAILABLE");
  });

  it("the adopting Owner is re-checked at the moment the record would change", async () => {
    const principals: Record<string, unknown> = { NEW: OWNER };
    const adoptOwner = vi.fn(async () => {});
    const agents = { src: driven("old", "NEW"), dst: driven("NEW") };
    let placementChecks = 0;
    const authorize = createAgentMessageAuthority({
      read: async (id) => agents[id as keyof typeof agents] ?? null,
      // Revoke the Owner between resolving the source and finishing the call.
      workspaceActive: async () => {
        if (++placementChecks === 2) delete principals.NEW;
        return true;
      },
      requirePrincipal: (id) => {
        if (!principals[id]) throw new Error("OWNER_CREDENTIAL_DENIED");
        return principals[id] as never;
      },
      adoptOwner,
      audit: vi.fn(),
    });
    await expect(authorize("src", "dst")).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    expect(adoptOwner).not.toHaveBeenCalled();
  });

  it("an Owner connection that prompts an agent with a dead stored owner adopts it, once audited", async () => {
    const { authorize, adoptOwner, audit } = withHealing(
      { A: OWNER, B: WRITER },
      { src: driven("A"), dead: driven("old"), other: driven("B") },
    );
    await authorize("src", "dead", actor("A"));
    await authorize("src", "other", actor("A"));
    expect(adoptOwner).toHaveBeenCalledTimes(1);
    expect(adoptOwner).toHaveBeenCalledWith("dead", "A");
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "OWNER_AUTHORITY_ADOPTED",
        agentId: "dead",
        storedOwner: "old",
      }),
    );
  });

  it("an Owner connection that loses authority before the end adopts nothing", async () => {
    const { authorize, adoptOwner } = withHealing(
      { A: OWNER },
      { src: driven("A"), dead: driven("old") },
    );
    let calls = 0;
    const flaky = actor("A", () => {
      if (++calls > 1) throw new Error("OWNER_CREDENTIAL_DENIED");
    });
    await expect(authorize("src", "dead", flaky)).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
    expect(adoptOwner).not.toHaveBeenCalled();
  });
});

describe("Developer exclusion", () => {
  it("never treats a Developer-marked principal as an Owner, whatever permissions it carries", () => {
    expect(isOwnerPrincipal({ ...OWNER, developer: {} })).toBe(false);
    expect(isOwnerPrincipal(OWNER)).toBe(true);
  });
});

// A send to an archived or missing agent used to answer DEVELOPER_ACCESS_DENIED, which reads as a
// permissions problem. The send is still refused; only a sender that may be told learns why.
describe("why a message to an archived or missing agent is refused", () => {
  const ARCHIVED =
    "Agent old is archived and cannot receive messages. Start a new agent for this work.";
  const MISSING = "Agent ghost not found. Check the ID, or start a new agent for this work.";
  const GENERIC = "DEVELOPER_ACCESS_DENIED";
  const archived = (principalId: string, extra: Partial<MessageAgent> = {}): MessageAgent => ({
    ...owned(principalId),
    archivedAt: "2026-12-01T00:00:00.000Z",
    ...extra,
  });

  function refusing(
    principals: Record<string, unknown>,
    agents: Record<string, MessageAgent>,
    options: {
      workspaceActive?: (workspaceId: string) => boolean;
      mayRead?: (callerAgentId: string, agentId: string) => Promise<boolean>;
    } = {},
  ) {
    const adoptOwner = vi.fn(async () => {});
    const audit = vi.fn();
    const authorize = createAgentMessageAuthority({
      read: async (id) => agents[id] ?? null,
      workspaceActive: async (id) => options.workspaceActive?.(id) ?? true,
      requirePrincipal: (id) => {
        if (!principals[id]) throw new Error("OWNER_CREDENTIAL_DENIED");
        return principals[id] as never;
      },
      mayRead: options.mayRead,
      adoptOwner,
      audit,
    });
    const refusal = async (source: string, target: string, from?: ReturnType<typeof actor>) => {
      try {
        await authorize(source, target, from);
        return "allowed";
      } catch (error) {
        return (error as Error).message;
      }
    };
    return { refusal, adoptOwner, audit };
  }

  it("tells a permitted sender that the agent is archived or not found", async () => {
    const { refusal } = refusing({ A: OWNER }, { src: owned("A"), old: archived("A") });
    expect(await refusal("src", "old")).toBe(ARCHIVED);
    expect(await refusal("src", "ghost")).toBe(MISSING);
    expect(await refusal("src", "old", actor("A"))).toBe(ARCHIVED);
  });

  it("says so even when the archived agent's workspace and credential are gone too", async () => {
    const { refusal } = refusing(
      { A: OWNER },
      { src: owned("A"), old: archived("gone", { workspaceId: "w2" }) },
      { workspaceActive: (id) => id !== "w2" },
    );
    expect(await refusal("src", "old")).toBe(ARCHIVED);
  });

  it.each([
    ["an unknown sender", {}, "nobody", undefined],
    ["a revoked sender", {}, "src", undefined],
    ["a Viewer sender", { A: VIEWER }, "src", undefined],
    ["a Viewer connection over a Viewer sender", { A: VIEWER }, "src", actor("A")],
    ["a revoked connection", {}, "src", actor("A")],
  ])("keeps the generic refusal for %s", async (_name, principals, source, from) => {
    const { refusal, audit, adoptOwner } = refusing(principals, {
      src: owned("A"),
      old: archived("A"),
    });
    expect(await refusal(source, "old", from)).toBe(GENERIC);
    expect(await refusal(source, "ghost", from)).toBe(GENERIC);
    expect(audit).not.toHaveBeenCalled();
    expect(adoptOwner).not.toHaveBeenCalled();
  });

  it("keeps the generic refusal for a sender whose workspace is archived", async () => {
    const { refusal } = refusing(
      { A: OWNER },
      { src: owned("A"), old: archived("A") },
      { workspaceActive: () => false },
    );
    expect(await refusal("src", "old")).toBe(GENERIC);
    expect(await refusal("src", "ghost")).toBe(GENERIC);
  });

  it("keeps the generic refusal for a sender that may not read the agent", async () => {
    const { refusal } = refusing(
      { A: OWNER },
      { src: owned("A"), old: archived("A") },
      { mayRead: async () => false },
    );
    expect(await refusal("src", "old")).toBe(GENERIC);
    expect(await refusal("src", "ghost")).toBe(GENERIC);
  });

  it("never describes a hidden agent", async () => {
    const { refusal } = refusing(
      { A: OWNER },
      { src: owned("A"), old: archived("A", { internal: true }) },
    );
    expect(await refusal("src", "old")).toBe(GENERIC);
  });

  it("audits and adopts nothing for a send that is refused", async () => {
    const { refusal, audit, adoptOwner } = refusing(
      { A: OWNER },
      { src: owned("gone"), old: archived("gone") },
    );
    expect(await refusal("src", "old", actor("A"))).toBe(ARCHIVED);
    expect(audit).not.toHaveBeenCalled();
    expect(adoptOwner).not.toHaveBeenCalled();
  });
});
