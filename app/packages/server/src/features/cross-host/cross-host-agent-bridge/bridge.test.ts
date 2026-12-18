import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { CrossHostAgentBridge } from "./bridge.js";
import { createCrossHostToolAccess } from "../cross-host-tools/index.js";

const request = (overrides: Record<string, unknown> = {}) => ({
  requestId: randomUUID(),
  operation: "inspect",
  serverId: "mac",
  projectId: "project",
  workspaceId: "approved",
  agentId: "agent-1",
  ...overrides,
});

describe("cross-host agent bridge", () => {
  const responseRequest = (overrides: Record<string, unknown> = {}) =>
    request({
      operation: "respond",
      permissionRequestId: "permission-1",
      response: { behavior: "deny", message: "Not now" },
      ...overrides,
    });
  const responseReceipt = (input: ReturnType<typeof request>) => ({
    requestId: input.requestId,
    serverId: "mac",
    projectId: "project",
    workspaceId: "approved",
    agentId: "agent-1",
    permissionRequestId: "permission-1",
    status: "ok",
  });
  it("binds an exact permission response receipt and replays it without dispatching twice", async () => {
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
    const token = "z".repeat(32);
    bridge.register(token);
    const caller = { agentId: "caller", workspaceId: "source" };
    try {
      const input = responseRequest();
      const pending = bridge.requestAgent(input, caller);
      expect(await bridge.poll(token)).toEqual(input);
      expect(await bridge.requestAgent(input, caller)).toMatchObject({
        status: "unknown_outcome",
        code: "CROSS_HOST_DUPLICATE_REQUEST",
      });
      expect(
        await bridge.requestAgent({ ...input, response: { behavior: "allow" } }, caller),
      ).toMatchObject({ status: "denied", code: "CROSS_HOST_REPLAY_MISMATCH" });
      expect(() =>
        bridge.respond(token, {
          ...responseReceipt(input),
          permissionRequestId: "another-permission",
        }),
      ).toThrow("CROSS_HOST_RESPONSE_MISMATCH");
      await bridge.respond(token, responseReceipt(input));
      expect(await pending).toEqual(responseReceipt(input));
      expect(await bridge.requestAgent(input, caller)).toEqual(responseReceipt(input));
      expect(
        await bridge.requestAgent(input, { ...caller, agentId: "other-caller" }),
      ).toMatchObject({ status: "denied", code: "CROSS_HOST_REPLAY_MISMATCH" });
      expect(await bridge.poll(token, 1)).toBeNull();
    } finally {
      bridge.close();
    }
  });
  it("requires an explicit respond grant instead of borrowing an existing inspect grant", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "r".repeat(32);
    bridge.register(token);
    const caller = { agentId: "caller", workspaceId: "source" };
    const grant = {
      callerAgentId: caller.agentId,
      sourceWorkspaceId: caller.workspaceId,
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      operations: ["inspect"],
      expiresAt: Date.now() + 60_000,
    };
    try {
      bridge.approve(grant);
      expect(await bridge.requestAgent(responseRequest(), caller)).toMatchObject({
        status: "denied",
        code: "CROSS_HOST_GRANT_DENIED",
      });
      bridge.approve({ ...grant, operations: ["respond"] });
      const input = responseRequest();
      const pending = bridge.requestAgent(input, caller);
      await bridge.poll(token);
      await bridge.respond(token, responseReceipt(input));
      expect(await pending).toMatchObject({ status: "ok" });
    } finally {
      bridge.close();
    }
  });
  it.each([false, true])(
    "retains the write outcome distinction on source revocation after dispatch=%s",
    async (dispatched) => {
      const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
      const token = "s".repeat(32);
      bridge.register(token);
      try {
        const input = responseRequest();
        const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
        await new Promise<void>((resolve) => setImmediate(resolve));
        if (dispatched) await bridge.poll(token);
        bridge.revoke("caller");
        expect(await pending).toMatchObject({
          status: dispatched ? "unknown_outcome" : "denied",
          code: "CROSS_HOST_GRANT_REVOKED",
          permissionRequestId: "permission-1",
        });
      } finally {
        bridge.close();
      }
    },
  );
  it("keeps a dispatched response uncertain if its trusted responder closes", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "t".repeat(32);
    bridge.register(token);
    const pending = bridge.requestOwner(responseRequest());
    await bridge.poll(token);
    bridge.unregister(token);
    expect(await pending).toMatchObject({
      status: "unknown_outcome",
      code: "CROSS_HOST_RESPONDER_CLOSED",
      permissionRequestId: "permission-1",
    });
    bridge.close();
  });
  it("reports unavailable for an older responder instead of fabricating an empty request list", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "p".repeat(32);
    bridge.register(token);
    try {
      const input = request({ includePendingRequests: true });
      const pending = bridge.requestOwner(input);
      await bridge.poll(token);
      await bridge.respond(token, {
        requestId: input.requestId,
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
        status: "ok",
      });
      expect(await pending).toMatchObject({
        status: "unavailable",
        code: "CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE",
      });
      const legacy = request();
      const legacyPending = bridge.requestOwner(legacy);
      await bridge.poll(token);
      await bridge.respond(token, { ...legacy, operation: undefined, status: "ok" });
      expect(await legacyPending).toMatchObject({ status: "ok" });
    } finally {
      bridge.close();
    }
  });
  it("retains private read tombstones for pending request details and rejects unsolicited details", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "q".repeat(32);
    bridge.register(token);
    const details = {
      pendingRequests: [],
      pendingRequestCount: 0,
      pendingRequestsTruncated: false,
    };
    try {
      const input = request({ includePendingRequests: true });
      const pending = bridge.requestOwner(input);
      await bridge.poll(token);
      await bridge.respond(token, {
        requestId: input.requestId,
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
        status: "ok",
        ...details,
      });
      expect(await pending).toMatchObject(details);
      expect(await bridge.requestOwner(input)).toMatchObject({
        code: "CROSS_HOST_READ_REFRESH_REQUIRED",
      });
      const legacy = request();
      const legacyPending = bridge.requestOwner(legacy);
      await bridge.poll(token);
      expect(() =>
        bridge.respond(token, { ...legacy, operation: undefined, status: "ok", ...details }),
      ).toThrow("CROSS_HOST_RESPONSE_MISMATCH");
      bridge.close();
      await legacyPending;
    } finally {
      bridge.close();
    }
  });
  it("links a created child to its creator and ignores a tool-supplied parent", async () => {
    const bridge = new CrossHostAgentBridge(
      undefined,
      async () => "owner",
      undefined,
      undefined,
      "srv_source",
    );
    const token = "d".repeat(32);
    bridge.register(token);
    const caller = { agentId: "parent", workspaceId: "source" };
    try {
      const forged = { serverId: "other", agentId: "someone" };
      const create = request({
        operation: "create",
        agentId: undefined,
        provider: "codex",
        prompt: "Work",
        parent: forged,
      });
      const creating = bridge.requestAgent(create, caller);
      expect(await bridge.poll(token)).toMatchObject({
        operation: "create",
        parent: { serverId: "srv_source", agentId: "parent" },
      });
      bridge.close();
      await creating;
      // Only a create may name a parent; any other operation is refused outright.
      await expect(bridge.requestAgent(request({ parent: forged }), caller)).rejects.toThrow(
        "parent requires create",
      );
    } finally {
      bridge.close();
    }
  });
  it("records only the initiating chat's successful creations and keeps replay idempotent", async () => {
    const remember = vi.fn(async () => {});
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner", undefined, remember);
    const token = "c".repeat(32);
    bridge.register(token);
    const caller = { agentId: "parent", workspaceId: "source" };
    try {
      for (const operation of ["create", "inspect", "send", "wait", "cancel"] as const) {
        const input = request({
          operation,
          ...(operation === "create"
            ? { agentId: undefined, provider: "codex", prompt: "Work" }
            : {}),
          ...(operation === "send" ? { prompt: "Continue" } : {}),
        });
        const pending = bridge.requestAgent(input, caller);
        await bridge.poll(token);
        const result = {
          requestId: input.requestId,
          serverId: "mac",
          projectId: "project",
          workspaceId: "approved",
          agentId: operation === "create" ? "child" : "agent-1",
          status: "ok",
        };
        await bridge.respond(token, result);
        await pending;
        if (operation === "create") {
          expect(remember).toHaveBeenCalledExactlyOnceWith("parent", result);
          await bridge.requestAgent(input, caller);
        }
      }
      expect(remember).toHaveBeenCalledTimes(1);
    } finally {
      bridge.close();
    }
  });

  it("does not record denied creations or owner actions without a source chat", async () => {
    const remember = vi.fn(async () => {});
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner", undefined, remember);
    const token = "d".repeat(32);
    bridge.register(token);
    try {
      for (const owner of [false, true]) {
        const input = request({
          operation: "create",
          agentId: undefined,
          provider: "codex",
          prompt: "Work",
        });
        const pending = owner
          ? bridge.requestOwner(input)
          : bridge.requestAgent(input, { agentId: "parent", workspaceId: "source" });
        await bridge.poll(token);
        await bridge.respond(token, {
          requestId: input.requestId,
          serverId: "mac",
          projectId: "project",
          workspaceId: "approved",
          agentId: "child",
          status: owner ? "ok" : "denied",
        });
        await pending;
      }
      expect(remember).not.toHaveBeenCalled();
    } finally {
      bridge.close();
    }
  });

  it("preserves a successful target receipt when source-link persistence fails", async () => {
    const bridge = new CrossHostAgentBridge(
      undefined,
      async () => "owner",
      undefined,
      async () => {
        throw new Error("disk unavailable");
      },
    );
    const token = "e".repeat(32);
    bridge.register(token);
    try {
      const input = request({
        operation: "create",
        agentId: undefined,
        provider: "codex",
        prompt: "Work",
      });
      const pending = bridge.requestAgent(input, { agentId: "parent", workspaceId: "source" });
      await bridge.poll(token);
      await bridge.respond(token, {
        requestId: input.requestId,
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "child",
        status: "ok",
      });
      expect(await pending).toMatchObject({ status: "ok", agentId: "child" });
    } finally {
      bridge.close();
    }
  });

  it("rechecks caller authority after persisting a creation link", async () => {
    let allowed = true;
    const bridge = new CrossHostAgentBridge(
      undefined,
      async () => (allowed ? "owner" : null),
      undefined,
      async () => {
        allowed = false;
      },
    );
    const token = "f".repeat(32);
    bridge.register(token);
    try {
      const input = request({
        operation: "create",
        agentId: undefined,
        provider: "codex",
        prompt: "Work",
      });
      const pending = bridge.requestAgent(input, { agentId: "parent", workspaceId: "source" });
      await bridge.poll(token);
      await bridge.respond(token, {
        requestId: input.requestId,
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "child",
        status: "ok",
      });
      expect(await pending).toMatchObject({
        status: "unknown_outcome",
        code: "CROSS_HOST_GRANT_REVOKED",
      });
    } finally {
      bridge.close();
    }
  });
  it("checks the initiating plan for both owner and managed-agent requests", async () => {
    const access = createCrossHostToolAccess(() => "free", true);
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner", access);
    bridge.register("p".repeat(32));
    try {
      expect(await bridge.requestOwner(request())).toMatchObject({
        status: "denied",
        code: "CROSS_HOST_PAID_REQUIRED",
      });
      expect(
        await bridge.requestAgent(request(), { agentId: "caller", workspaceId: "source" }),
      ).toMatchObject({ status: "denied", code: "CROSS_HOST_PAID_REQUIRED" });
      expect(await bridge.poll("p".repeat(32), 1)).toBeNull();
    } finally {
      bridge.close();
    }
  });

  it("does not require a paid target, and retires pending reads after the source lease ends", async () => {
    let tier = "premium";
    const bridge = new CrossHostAgentBridge(
      undefined,
      undefined,
      createCrossHostToolAccess(() => tier, true),
    );
    const token = "p".repeat(32);
    bridge.register(token);
    try {
      const first = request();
      const result = bridge.requestOwner(first);
      expect(await bridge.poll(token)).toEqual(first);
      tier = "free";
      await bridge.respond(token, {
        ...first,
        operation: undefined,
        status: "ok",
        finalText: "private",
      });
      expect(await result).toMatchObject({ status: "denied", code: "CROSS_HOST_PAID_REQUIRED" });
    } finally {
      bridge.close();
    }
  });

  it("keeps dispatched writes uncertain and prevents replay after paid access lapses", async () => {
    let tier = "premium";
    const bridge = new CrossHostAgentBridge(
      undefined,
      undefined,
      createCrossHostToolAccess(() => tier, true),
    );
    const token = "p".repeat(32);
    bridge.register(token);
    try {
      const input = request({ operation: "send", prompt: "Continue" });
      const result = bridge.requestOwner(input);
      await bridge.poll(token);
      tier = "free";
      bridge.reconcileToolAccess();
      expect(await result).toMatchObject({
        status: "unknown_outcome",
        code: "CROSS_HOST_PAID_REQUIRED",
      });
      expect(await bridge.requestOwner(input)).toMatchObject({
        status: "denied",
        code: "CROSS_HOST_PAID_REQUIRED",
      });
    } finally {
      bridge.close();
    }
  });

  it.each(["discover", "inspect", "wait"] as const)(
    "does not replay completed private %s data after source role narrowing",
    async (operation) => {
      let role: "owner" | "developer" = "owner";
      const bridge = new CrossHostAgentBridge(undefined, async () => role);
      const token = "n".repeat(32);
      bridge.register(token);
      const caller = { agentId: "caller", workspaceId: "source" };
      const input =
        operation === "discover" ? { requestId: randomUUID(), operation } : request({ operation });
      const result =
        operation === "discover"
          ? { requestId: input.requestId, operation, status: "ok", hosts: [], hasMoreHosts: false }
          : {
              requestId: input.requestId,
              serverId: "mac",
              projectId: "project",
              workspaceId: "approved",
              agentId: "agent-1",
              status: "ok",
              finalText: "Owner private task",
            };
      try {
        const first = bridge.requestAgent(input, caller);
        expect(await bridge.poll(token)).toEqual(input);
        await bridge.respond(token, result);
        expect(await first).toEqual(result);
        role = "developer";
        const replay = await bridge.requestAgent(input, caller);
        expect(replay).toMatchObject({
          requestId: input.requestId,
          status: "unavailable",
          code: "CROSS_HOST_READ_REFRESH_REQUIRED",
        });
        expect(replay.hosts).toBeUndefined();
        expect(replay.finalText).toBeUndefined();
        const fresh = { ...input, requestId: randomUUID() };
        const next = bridge.requestAgent(fresh, caller);
        expect(await bridge.poll(token)).toEqual(fresh);
        expect(() => bridge.respond(token, result)).toThrow("CROSS_HOST_RESPONSE_STALE");
        expect(await bridge.authorization(token, fresh.requestId)).toEqual({
          allowed: true,
          callerRole: "developer",
        });
        await bridge.respond(token, {
          ...result,
          requestId: fresh.requestId,
          status: "denied",
          code: "CROSS_HOST_TARGET_DENIED",
          finalText: undefined,
          hosts: undefined,
          hasMoreHosts: undefined,
        });
        expect(await next).toMatchObject({ status: "denied", code: "CROSS_HOST_TARGET_DENIED" });
      } finally {
        bridge.close();
      }
    },
  );

  it.each(["permission", "connection"] as const)(
    "requires a fresh target read after completed target %s revocation",
    async (change) => {
      const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
      const token = "t".repeat(32);
      bridge.register(token);
      const input = request();
      const caller = { agentId: "caller", workspaceId: "source" };
      const result = {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
        finalText: "Private before revocation",
      };
      try {
        const first = bridge.requestAgent(input, caller);
        await bridge.poll(token);
        await bridge.respond(token, result);
        expect(await first).toEqual(result);
        const replay = await bridge.requestAgent(input, caller);
        expect(replay).toMatchObject({
          status: "unavailable",
          code: "CROSS_HOST_READ_REFRESH_REQUIRED",
        });
        expect(replay.finalText).toBeUndefined();
        const fresh = { ...input, requestId: randomUUID() };
        const next = bridge.requestAgent(fresh, caller);
        expect(await bridge.poll(token)).toEqual(fresh);
        await bridge.respond(token, {
          ...result,
          requestId: fresh.requestId,
          finalText: undefined,
          status: change === "permission" ? "denied" : "unavailable",
          code: change === "permission" ? "CROSS_HOST_TARGET_DENIED" : "CROSS_HOST_TARGET_CHANGED",
        });
        expect((await next).finalText).toBeUndefined();
      } finally {
        bridge.close();
      }
    },
  );

  it("refuses an older pending Owner reply after the source becomes Developer", async () => {
    let role: "owner" | "developer" = "owner";
    const bridge = new CrossHostAgentBridge(undefined, async () => role);
    const token = "p".repeat(32);
    bridge.register(token);
    const input = request();
    try {
      const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
      await bridge.poll(token);
      role = "developer";
      expect(await bridge.authorization(token, input.requestId)).toEqual({ allowed: false });
      await bridge.respond(token, {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
        finalText: "Older Owner private task",
      });
      const result = await pending;
      expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
      expect(result.finalText).toBeUndefined();
    } finally {
      bridge.close();
    }
  });

  it.each(["send", "create", "create_workspace", "cancel"] as const)(
    "keeps completed %s retries at most once",
    async (operation) => {
      const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
      const token = "m".repeat(32);
      bridge.register(token);
      const caller = { agentId: "caller", workspaceId: "source" };
      const input = request({
        operation,
        ...(["send", "create"].includes(operation) ? { prompt: "One task" } : {}),
        ...(operation === "create" ? { provider: "codex", agentId: undefined } : {}),
        ...(operation === "create_workspace" ? { agentId: undefined } : {}),
      });
      const result = {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        ...(operation === "create_workspace"
          ? { createdWorkspaceId: "fresh" }
          : { agentId: "agent-1" }),
      };
      try {
        const first = bridge.requestAgent(input, caller);
        expect(await bridge.poll(token)).toEqual(input);
        await bridge.respond(token, result);
        expect(await first).toEqual(result);
        expect(await bridge.requestAgent(input, caller)).toEqual(result);
        expect(await bridge.poll(token, 1)).toBeNull();
      } finally {
        bridge.close();
      }
    },
  );
  it("brokers read-only discovery and denies retained results to a different caller", async () => {
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
    const token = "d".repeat(32);
    bridge.register(token);
    const input = { requestId: randomUUID(), operation: "discover" };
    const caller = { agentId: "caller", workspaceId: "source" };
    const pending = bridge.requestAgent(input, caller);
    expect(await bridge.poll(token)).toEqual(input);
    const result = {
      requestId: input.requestId,
      operation: "discover",
      status: "ok",
      hosts: [],
      hasMoreHosts: false,
    };
    await bridge.respond(token, result);
    expect(await pending).toEqual(result);
    expect(await bridge.requestAgent(input, { ...caller, agentId: "other" })).toMatchObject({
      status: "denied",
      code: "CROSS_HOST_REPLAY_MISMATCH",
    });
    bridge.revoke(caller.agentId);
    expect(await bridge.requestAgent(input, caller)).toMatchObject({ status: "denied" });
    bridge.close();
  });
  it("does not broaden a legacy exact-target grant to discovery", async () => {
    const bridge = new CrossHostAgentBridge();
    const result = await bridge.requestAgent(
      { requestId: randomUUID(), operation: "discover" },
      { agentId: "caller", workspaceId: "source" },
    );
    expect(result).toMatchObject({
      operation: "discover",
      status: "denied",
      code: "CROSS_HOST_GRANT_DENIED",
    });
    expect(result.hosts).toBeUndefined();
    bridge.close();
  });
  it("drops discovered data after source revocation and treats a dispatched read as denied", async () => {
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
    const token = "r".repeat(32);
    bridge.register(token);
    const input = { requestId: randomUUID(), operation: "discover" };
    const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
    await bridge.poll(token);
    bridge.revoke("caller");
    expect(await pending).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
    expect(() =>
      bridge.respond(token, {
        requestId: input.requestId,
        operation: "discover",
        status: "ok",
        hosts: [],
        hasMoreHosts: false,
      }),
    ).toThrow("CROSS_HOST_RESPONSE_STALE");
    bridge.close();
  });
  it.each(["agent", "workspace", "owner"] as const)(
    "denies another %s caller the pending request and retained result",
    async (kind) => {
      const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
      const token = "b".repeat(32);
      bridge.register(token);
      const input = request();
      const caller = { agentId: "caller", workspaceId: "source" };
      const replay = () =>
        kind === "owner"
          ? bridge.requestOwner(input)
          : bridge.requestAgent(input, {
              agentId: kind === "agent" ? "another" : caller.agentId,
              workspaceId: kind === "workspace" ? "another" : caller.workspaceId,
            });
      const pending = bridge.requestAgent(input, caller);
      expect(await bridge.poll(token)).toEqual(input);
      await expect(replay()).resolves.toMatchObject({
        status: "denied",
        code: "CROSS_HOST_REPLAY_MISMATCH",
      });
      const result = {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
        finalText: "private result",
      };
      await bridge.respond(token, result);
      await expect(pending).resolves.toEqual(result);
      const sameCallerReplay = await bridge.requestAgent(input, caller);
      expect(sameCallerReplay).toMatchObject({
        status: "unavailable",
        code: "CROSS_HOST_READ_REFRESH_REQUIRED",
      });
      expect(sameCallerReplay.finalText).toBeUndefined();
      const denied = await replay();
      expect(denied).toMatchObject({ status: "denied", code: "CROSS_HOST_REPLAY_MISMATCH" });
      expect(denied.finalText).toBeUndefined();
      bridge.revoke(caller.agentId);
      await expect(bridge.requestAgent(input, caller)).resolves.toMatchObject({
        status: "denied",
        code: "CROSS_HOST_GRANT_DENIED",
      });
      bridge.close();
    },
  );

  it("does not expose an owner's retained result to an authorized agent", async () => {
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
    const token = "o".repeat(32);
    bridge.register(token);
    const input = request();
    const pending = bridge.requestOwner(input);
    expect(await bridge.poll(token)).toEqual(input);
    await bridge.respond(token, {
      requestId: input.requestId,
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      agentId: "agent-1",
      finalText: "owner result",
    });
    await pending;
    const denied = await bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
    expect(denied).toMatchObject({ status: "denied", code: "CROSS_HOST_REPLAY_MISMATCH" });
    expect(denied.finalText).toBeUndefined();
    bridge.close();
  });

  it.each(["inspect", "wait"])("keeps duplicate %s requests read-only", async (operation) => {
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
    const token = "d".repeat(32);
    bridge.register(token);
    const input = request({ operation });
    const caller = { agentId: "caller", workspaceId: "source" };
    const pending = bridge.requestAgent(input, caller);
    expect(await bridge.poll(token)).toEqual(input);
    await expect(bridge.requestAgent(input, caller)).resolves.toMatchObject({
      status: "unavailable",
      code: "CROSS_HOST_DUPLICATE_REQUEST",
    });
    await expect(
      bridge.requestAgent({ ...input, agentId: "other" }, caller),
    ).resolves.toMatchObject({
      status: "denied",
      code: "CROSS_HOST_REPLAY_MISMATCH",
    });
    bridge.close();
    await expect(pending).resolves.toMatchObject({ status: "unavailable" });
  });

  it("creates a workspace once, retaining the approved anchor and rejecting changed replay options", async () => {
    const bridge = new CrossHostAgentBridge(undefined, async () => "owner");
    const token = "w".repeat(32);
    bridge.register(token);
    const input = request({
      operation: "create_workspace",
      agentId: undefined,
      workspaceOptions: { title: "Input check" },
    });
    const caller = { agentId: "caller", workspaceId: "source" };
    const pending = bridge.requestAgent(input, caller);
    expect(await bridge.poll(token)).toEqual(input);
    await expect(bridge.requestAgent(input, caller)).resolves.toMatchObject({
      status: "unknown_outcome",
      code: "CROSS_HOST_DUPLICATE_REQUEST",
    });
    const result = {
      requestId: input.requestId,
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      createdWorkspaceId: "fresh",
    };
    await bridge.respond(token, result);
    await expect(pending).resolves.toEqual(result);
    await expect(bridge.requestAgent(input, caller)).resolves.toEqual(result);
    await expect(
      bridge.requestAgent({ ...input, workspaceOptions: { title: "Changed" } }, caller),
    ).resolves.toMatchObject({ status: "denied", code: "CROSS_HOST_REPLAY_MISMATCH" });
    bridge.close();
  });

  it.each(["revoke", "disconnect"])(
    "reports an uncertain workspace write after %s",
    async (action) => {
      const bridge = new CrossHostAgentBridge(undefined, async () => "developer");
      const token = "v".repeat(32);
      bridge.register(token);
      const input = request({ operation: "create_workspace", agentId: undefined });
      const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
      expect(await bridge.poll(token)).toEqual(input);
      if (action === "revoke") bridge.revoke("caller");
      else bridge.unregister(token);
      await expect(pending).resolves.toMatchObject({ status: "unknown_outcome" });
      bridge.close();
    },
  );

  it("does not widen a legacy agent-create grant to workspace provisioning", async () => {
    const bridge = new CrossHostAgentBridge();
    bridge.approve({
      callerAgentId: "caller",
      sourceWorkspaceId: "source",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      operations: ["create"],
      expiresAt: Date.now() + 60_000,
    });
    await expect(
      bridge.requestAgent(request({ operation: "create_workspace", agentId: undefined }), {
        agentId: "caller",
        workspaceId: "source",
      }),
    ).resolves.toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_DENIED" });
    bridge.close();
  });

  it.each(["owner", "developer"] as const)(
    "dispatches a live %s caller without approve-agent",
    async (role) => {
      const authority = vi.fn(async () => role);
      const bridge = new CrossHostAgentBridge(undefined, authority);
      const token = "g".repeat(32);
      bridge.register(token);
      const input = request();
      const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
      await vi.waitFor(() => expect(authority).toHaveBeenCalled());
      expect(await bridge.poll(token)).toEqual(input);
      await expect(bridge.authorization(token, input.requestId)).resolves.toEqual({
        allowed: true,
        callerRole: role,
      });
      await bridge.respond(token, {
        requestId: input.requestId,
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
        status: "ok",
      });
      await expect(pending).resolves.toMatchObject({ status: "ok" });
      bridge.close();
    },
  );

  it("rechecks current authority before writes and refuses a late revoked read", async () => {
    let active = true;
    const bridge = new CrossHostAgentBridge(undefined, async () => (active ? "developer" : null));
    const token = "h".repeat(32);
    bridge.register(token);
    const input = request();
    const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
    expect(await bridge.poll(token)).toEqual(input);
    active = false;
    await expect(bridge.authorization(token, input.requestId)).resolves.toEqual({ allowed: false });
    await bridge.respond(token, {
      requestId: input.requestId,
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      agentId: "agent-1",
      status: "ok",
      finalText: "private result",
    });
    await expect(pending).resolves.toMatchObject({
      status: "denied",
      code: "CROSS_HOST_GRANT_REVOKED",
    });
    bridge.close();
  });

  it("records registration and request closure without tokens or request payloads", async () => {
    const info = vi.fn();
    const bridge = new CrossHostAgentBridge({ info } as never);
    const token = "s".repeat(32);
    bridge.register(token);
    const input = request({ operation: "send", prompt: "private prompt" });
    const pending = bridge.requestOwner(input);
    expect(await bridge.poll(token)).toEqual(input);
    bridge.unregister(token);
    await expect(pending).resolves.toMatchObject({
      status: "unknown_outcome",
      code: "CROSS_HOST_RESPONDER_CLOSED",
    });
    const recorded = JSON.stringify(info.mock.calls);
    expect(recorded).toContain("registration_created");
    expect(recorded).toContain("registration_unregistered");
    expect(recorded).toContain(input.requestId);
    expect(recorded).not.toContain(token);
    expect(recorded).not.toContain("private prompt");
    bridge.close();
  });

  it("records an idle expiry with its last poll age", async () => {
    vi.useFakeTimers();
    try {
      const info = vi.fn();
      const bridge = new CrossHostAgentBridge({ info } as never);
      const token = "t".repeat(32);
      bridge.register(token);
      const polled = bridge.poll(token, 1);
      await vi.advanceTimersByTimeAsync(1);
      await polled;
      await vi.advanceTimersByTimeAsync(30_000);
      await expect(bridge.poll(token)).rejects.toThrow("CROSS_HOST_REGISTRATION_DENIED");
      expect(
        info.mock.calls.some(
          ([fields]) =>
            fields.reason === "registration_idle_expired" && fields.lastPollAgeMs >= 30_000,
        ),
      ).toBe(true);
      bridge.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads one scoped agent through a registered responder", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "a".repeat(32);
    bridge.register(token);
    const input = request();
    const result = bridge.requestOwner(input);
    expect(await bridge.poll(token)).toEqual(input);
    bridge.respond(token, {
      requestId: input.requestId,
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      agentId: "agent-1",
      agentStatus: "idle",
    });
    await expect(result).resolves.toMatchObject({ status: "ok", agentStatus: "idle" });
    expect(() =>
      bridge.respond(token, {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
      }),
    ).toThrow("CROSS_HOST_RESPONSE_STALE");
    bridge.close();
  });

  it("denies agent requests without exact caller/workspace/host/operation grant", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "b".repeat(32);
    bridge.register(token);
    const input = request();
    await expect(
      bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" }),
    ).resolves.toMatchObject({ status: "denied" });
    bridge.approve({
      callerAgentId: "caller",
      sourceWorkspaceId: "source",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      operations: ["inspect"],
      expiresAt: Date.now() + 60_000,
    });
    await expect(
      bridge.requestAgent(request({ workspaceId: "other" }), {
        agentId: "caller",
        workspaceId: "source",
      }),
    ).resolves.toMatchObject({ status: "denied" });
    await expect(
      bridge.requestAgent(request({ projectId: "other" }), {
        agentId: "caller",
        workspaceId: "source",
      }),
    ).resolves.toMatchObject({ status: "denied" });
    await expect(
      bridge.requestAgent(request(), { agentId: "caller", workspaceId: "other" }),
    ).resolves.toMatchObject({ status: "denied" });
    const allowed = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
    expect(await bridge.poll(token)).toEqual(input);
    bridge.revoke("caller");
    await expect(allowed).resolves.toMatchObject({
      status: "denied",
      code: "CROSS_HOST_GRANT_REVOKED",
    });
    bridge.close();
  });

  it("rejects a prompt-supplied caller identity", async () => {
    const bridge = new CrossHostAgentBridge();
    await expect(
      bridge.requestAgent(
        { ...request(), callerAgentId: "owner" },
        { agentId: "caller", workspaceId: "source" },
      ),
    ).rejects.toThrow();
    bridge.close();
  });

  it("rejects wrong target responses and retires pending work on responder replacement", async () => {
    const bridge = new CrossHostAgentBridge();
    const first = "c".repeat(32);
    bridge.register(first);
    const input = request();
    const result = bridge.requestOwner(input);
    expect(await bridge.poll(first)).toEqual(input);
    expect(() =>
      bridge.respond(first, {
        requestId: input.requestId,
        status: "ok",
        serverId: "another",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
      }),
    ).toThrow("CROSS_HOST_RESPONSE_MISMATCH");
    bridge.register("d".repeat(32));
    await expect(result).resolves.toMatchObject({
      status: "unavailable",
      code: "CROSS_HOST_RESPONDER_CHANGED",
    });
    expect(() =>
      bridge.respond(first, {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
      }),
    ).toThrow("CROSS_HOST_REGISTRATION_DENIED");
    bridge.close();
  });

  it("does not dispatch a duplicate write request", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "e".repeat(32);
    bridge.register(token);
    const input = request({ operation: "send", prompt: "Follow up" });
    const first = bridge.requestOwner(input);
    await expect(bridge.requestOwner(input)).resolves.toMatchObject({ status: "unknown_outcome" });
    expect(await bridge.poll(token)).toEqual(input);
    bridge.respond(token, {
      requestId: input.requestId,
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      agentId: "agent-1",
    });
    await expect(first).resolves.toMatchObject({ status: "ok" });
    bridge.close();
  });

  it("reports unavailable without an app responder and rejects a changed replay target", async () => {
    const bridge = new CrossHostAgentBridge();
    const input = request();
    await expect(bridge.requestOwner(input)).resolves.toMatchObject({ status: "unavailable" });
    const token = "f".repeat(32);
    bridge.register(token);
    const first = bridge.requestOwner(input);
    expect(await bridge.poll(token)).toEqual(input);
    bridge.respond(token, {
      requestId: input.requestId,
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      agentId: "agent-1",
    });
    await first;
    await expect(bridge.requestOwner({ ...input, projectId: "another" })).resolves.toMatchObject({
      status: "denied",
      code: "CROSS_HOST_REPLAY_MISMATCH",
    });
    bridge.close();
  });

  it("rejects late responses after a local grant is revoked", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "1".repeat(32);
    bridge.register(token);
    bridge.approve({
      callerAgentId: "caller",
      sourceWorkspaceId: "source",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      operations: ["inspect"],
      expiresAt: Date.now() + 60_000,
    });
    const input = request();
    const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
    expect(await bridge.poll(token)).toEqual(input);
    bridge.revoke("caller");
    await expect(pending).resolves.toMatchObject({ status: "denied" });
    expect(() =>
      bridge.respond(token, {
        requestId: input.requestId,
        status: "ok",
        serverId: "mac",
        projectId: "project",
        workspaceId: "approved",
        agentId: "agent-1",
      }),
    ).toThrow("CROSS_HOST_RESPONSE_STALE");
    bridge.close();
  });

  it("marks a polled write as unknown outcome when its grant is revoked", async () => {
    const bridge = new CrossHostAgentBridge();
    const token = "2".repeat(32);
    bridge.register(token);
    bridge.approve({
      callerAgentId: "caller",
      sourceWorkspaceId: "source",
      serverId: "mac",
      projectId: "project",
      workspaceId: "approved",
      operations: ["send"],
      expiresAt: Date.now() + 60_000,
    });
    const input = request({ operation: "send", prompt: "Follow up" });
    const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
    expect(await bridge.poll(token)).toEqual(input);
    expect(await bridge.authorize(token, input.requestId)).toBe(true);
    bridge.revoke("caller");
    expect(await bridge.authorize(token, input.requestId)).toBe(false);
    await expect(pending).resolves.toMatchObject({
      status: "unknown_outcome",
      code: "CROSS_HOST_GRANT_REVOKED",
    });
    bridge.close();
  });
});
