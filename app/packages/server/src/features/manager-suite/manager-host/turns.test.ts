import { describe, expect, it, vi } from "vitest";
import { createManagerTurnBindings } from "./turns.js";
import type { ManagerPrincipalSnapshot } from "./authority.js";

function setup() {
  let principal: ManagerPrincipalSnapshot | null = {
    permissions: ["workspace.read", "workspace.write"],
    developer: { projectIds: ["finance"] },
  };
  let turnId: string | undefined;
  let coordinator = false;
  let messageIds = ["message"];
  let nativeId = "native-thread";
  const manager = {
    id: "manager",
    hostId: "host",
    workspaceId: "workspace",
    agentId: "chat",
    scope: {
      kind: "project" as const,
      projectId: "finance",
      workspaceId: "workspace",
      agentId: "chat",
    },
  };
  const setRole = vi.fn(async (_agentId: string, enabled: boolean, assertCurrent: () => void) => {
    assertCurrent();
    coordinator = enabled;
  });
  const bindings = createManagerTurnBindings({
    authority: { principal: () => principal },
    resolve: async () => manager,
    scope: async () => manager.scope,
    setRole,
    isCoordinator: () => coordinator,
    activeTurnId: () => turnId,
    currentTurn: async () =>
      turnId ? { turnId, nativeId, messageIds, principalId: "device" } : undefined,
  });
  return {
    bindings,
    setRole,
    manager,
    context: { principalId: "device", localOwner: false, assertCurrent() {} },
    start: () => {
      turnId = "turn";
    },
    next: () => {
      turnId = "other-turn";
    },
    messages: (ids: string[]) => {
      messageIds = ids;
    },
    native: (id: string) => {
      nativeId = id;
    },
    revoke: () => {
      principal = null;
    },
  };
}

describe("Manager actual turn admission", () => {
  it("binds configured scope and exact admitted message/native turn before tool authority", async () => {
    const test = setup();
    await test.bindings.prepare("chat", "message", true, test.context);
    expect(() => test.bindings.assertCallerCurrent("chat")).toThrow();
    test.start();
    const caller = await test.bindings.resolveCaller("chat", "tool");
    expect(caller.managerId).toBe("manager");
    expect(caller.authority.origin).toBe("coordinator");
    expect(caller.authority.durablePrincipal?.principalId).toBe("device");
    test.bindings.assertCallerCurrent("chat");
    test.next();
    expect(() => caller.authority.assertCurrent()).toThrow();
    await expect(test.bindings.resolveCaller("chat", "later-tool")).rejects.toThrow();
  });
  it("refuses a stale role registration used by another message or native thread", async () => {
    const test = setup();
    await test.bindings.prepare("chat", "message", true, test.context);
    test.start();
    test.messages(["unrelated"]);
    await expect(test.bindings.resolveCaller("chat", "tool")).rejects.toThrow();
    test.messages(["message"]);
    await test.bindings.resolveCaller("chat", "tool");
    test.native("replaced-native-thread");
    await expect(test.bindings.resolveCaller("chat", "other")).rejects.toThrow();
  });
  it("rechecks the actual issuer after the original request closes and denies revocation", async () => {
    const test = setup();
    let closed = false;
    const context = {
      ...test.context,
      assertCurrent() {
        if (closed) throw new Error("closed");
      },
    };
    await test.bindings.prepare("chat", "message", true, context);
    closed = true;
    test.start();
    const caller = await test.bindings.resolveCaller("chat", "tool");
    caller.authority.assertCurrent();
    test.revoke();
    expect(() => caller.authority.assertCurrent()).toThrow();
  });
  it("never replaces a busy turn and retires bindings on an admitted ordinary transition", async () => {
    const test = setup();
    test.start();
    await expect(test.bindings.prepare("chat", "message", true, test.context)).rejects.toThrow(
      "MANAGER_EXECUTION_UNCERTAIN",
    );
    expect(test.setRole).not.toHaveBeenCalled();
    const ordinary = setup();
    await ordinary.bindings.prepare("chat", "message", true, ordinary.context);
    await ordinary.bindings.prepare("chat", "ordinary", false, ordinary.context);
    ordinary.start();
    expect(() => ordinary.bindings.assertCallerCurrent("chat")).toThrow();
  });
});
