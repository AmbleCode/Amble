import { describe, expect, test, vi } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import { trackCodexRuntimeRequests } from "./codex/idle-runtime.js";

function fixture(provider = "codex") {
  const spawn = vi.fn(async () => {
    throw new Error("Must not start a runtime");
  });
  const session = new CodexAppServerAgentSession(
    { provider, cwd: "/tmp/codex-idle", modeId: "auto" },
    null,
    createTestLogger(),
    spawn,
    { codexHome: path.join(tmpdir(), "amble-codex-idle-fixture-nonexistent") },
  );
  const client = {
    request: vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
      if (method === "thread/loaded/list") return { data: ["root"], nextCursor: null };
      if (method === "thread/read")
        return {
          thread: { id: (params as { threadId: string }).threadId, status: { type: "idle" } },
        };
      if (method === "thread/goal/get") return { goal: null };
      if (method === "thread/backgroundTerminals/list") return { data: [], nextCursor: null };
      throw new Error(`Unexpected method: ${method}`);
    }),
    dispose: vi.fn(async () => {}),
  };
  const read = client.request;
  const tracker = trackCodexRuntimeRequests(client);
  Object.assign(session, {
    client,
    idleRuntimeRequests: tracker,
    currentThreadId: "root",
    connectionState: "connected",
  });
  return { session, client, tracker, spawn, read };
}

describe("Codex session idle release safety", () => {
  test.each([
    { initialResumePurpose: "history", connectionState: "history-ready", client: null },
    { initialResumePurpose: "history", connectionState: "disconnected", client: null },
    { initialResumePurpose: "history", connectionState: "connected" },
    { initialResumePurpose: "interactive", connectionState: "disconnected", client: null },
  ])("command metadata does not wake a runtime: %j", async (state) => {
    const { session, read, spawn } = fixture();
    const connect = vi.spyOn(session, "connect");
    Object.assign(session, {
      ...state,
      cachedSkills: [{ name: "retained", description: "Retained skill", path: "/retained" }],
    });
    expect(await session.listCommands()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "compact" }),
        expect.objectContaining({ name: "retained", kind: "skill" }),
      ]),
    );
    expect(connect).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
  test.each(["codex", "codex-account-named"])(
    "ordinary idle %s sessions expose safety on the actual session type",
    async (provider) => {
      const { session, spawn } = fixture(provider);
      expect(await session.getIdleRuntimeReleaseSafety()).toBe("safe");
      expect(spawn).not.toHaveBeenCalled();
    },
  );
  test.each([
    { currentTurnId: "turn" },
    { activeForegroundTurnId: "turn" },
    { pendingForegroundStart: {} },
    { pendingForegroundTurnIdentification: {} },
    { pendingManualCompactionStarts: 1 },
    { pendingAnonymousRootCompactions: 1 },
    { pendingRootCompactionItemIds: new Set(["item"]) },
    { pendingPermissions: new Map([["permission", {}]]) },
    { pendingPermissionHandlers: new Map([["permission", {}]]) },
    { mcpElicitationPermissionIds: new Map([[1, "permission"]]) },
    { historySubagentEvents: [] },
    { connectionPromise: Promise.resolve() },
    { pendingSubAgentNotificationsByThreadId: new Map([["child", []]]) },
  ])("retains local activity %j without provider reads", async (state) => {
    const { session, read } = fixture();
    Object.assign(session, state);
    expect(await session.getIdleRuntimeReleaseSafety()).toBe("busy");
    expect(read).not.toHaveBeenCalled();
  });
  test("retains outstanding asynchronous questions", async () => {
    const { session } = fixture();
    Object.assign(session, { asyncQuestions: { pending: () => [{}] } });
    expect(await session.getIdleRuntimeReleaseSafety()).toBe("busy");
  });
  test("retains an outstanding request before inspecting provider state", async () => {
    const { session, client, read } = fixture();
    let finish!: (value: unknown) => void;
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = client.request("thread/read", { threadId: "root" });
    expect(await session.getIdleRuntimeReleaseSafety()).toBe("busy");
    expect(read).toHaveBeenCalledTimes(1);
    finish({});
    await pending;
  });
  test("does not start a runtime for history-ready sessions", async () => {
    const { session, spawn, read } = fixture();
    Object.assign(session, { connectionState: "history-ready", client: null });
    expect(await session.getIdleRuntimeReleaseSafety()).toBe("unknown");
    expect(spawn).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
  test("a transient request during inspection invalidates the proof even after completing", async () => {
    const { session, tracker } = fixture();
    const original = tracker.read;
    tracker.read = async (...args) => {
      const response = await original(...args);
      tracker.activity();
      return response;
    };
    expect(await session.getIdleRuntimeReleaseSafety()).toBe("unknown");
  });
  test("a replaced transport cannot qualify the old transport for closure", async () => {
    const { session, tracker } = fixture();
    const original = tracker.read;
    tracker.read = async (...args) => {
      const response = await original(...args);
      Object.assign(session, { client: {} });
      return response;
    };
    expect(await session.getIdleRuntimeReleaseSafety()).toBe("unknown");
  });
  test("cleanup failure keeps the transport owned and retryable", async () => {
    const { session, client } = fixture();
    client.dispose.mockRejectedValueOnce(new Error("Cleanup failed"));
    await expect(session.close()).rejects.toThrow("Cleanup failed");
    expect(Reflect.get(session, "client")).toBe(client);
    await expect(session.close()).resolves.toBeUndefined();
    expect(client.dispose).toHaveBeenCalledTimes(2);
    expect(Reflect.get(session, "client")).toBeNull();
  });
});
