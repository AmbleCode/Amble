import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import { codexHomeKey } from "./codex/continuation.js";
import { createFakeCodexAppServer } from "./codex/test-utils/fake-app-server.js";

const sourceId = "12345678-1234-1234-1234-123456789abc";

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

function rootHistory() {
  return {
    thread: {
      turns: [
        {
          id: "root-turn",
          items: [
            {
              type: "userMessage",
              id: "root-human",
              content: [{ type: "text", text: "Retain my work" }],
            },
            {
              type: "collabAgentToolCall",
              id: "spawn",
              tool: "spawnAgent",
              status: "completed",
              receiverThreadIds: ["child"],
              agentsStates: {},
            },
          ],
        },
      ],
    },
  };
}

test.each([
  ["deadline", "initialize"],
  ["interrupt", "initialize"],
  ["deadline", "root"],
  ["interrupt", "root"],
  ["deadline", "child"],
  ["interrupt", "child"],
] as const)(
  "successful resume then %s during auxiliary %s never mutates restored history",
  async (cancel, stage) => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-recovery-owned-history-"));
    const origin = path.join(root, "original");
    const delayed = deferred();
    const childRead = deferred();
    const source = createFakeCodexAppServer({
      initialize: () => (stage === "initialize" ? delayed.promise : {}),
      "thread/read": (params) => {
        const id = (params as { threadId: string }).threadId;
        if (id === "child") childRead.resolve({});
        if ((stage === "root" && id === sourceId) || (stage === "child" && id === "child"))
          return delayed.promise;
        return id === sourceId ? rootHistory() : { thread: { turns: [] } };
      },
    });
    const target = createFakeCodexAppServer({
      "thread/resume": () => ({}),
      "thread/read": () => ({
        __jsonRpcError: { code: -32600, message: "Read the original history owner" },
      }),
    });
    const targetKill = vi.spyOn(target.child, "kill");
    const sourceKill = vi.spyOn(source.child, "kill");
    const handle = { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(origin) } };
    const session = new CodexAppServerAgentSession(
      { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
      handle,
      createTestLogger(),
      async (home) => (home === origin ? source.child : target.child),
      {
        codexHome: path.join(root, "selected"),
        resolveContinuation: async () => ({ home: origin, path: path.join(root, "rollout.jsonl") }),
      },
    );
    const state = session as unknown as {
      subAgentCallIdByChildThreadId: Map<string, string>;
      userMessageTurnIds: string[];
      historySubagentEvents: unknown[] | null;
      stagedHistory: unknown | null;
    };
    state.subAgentCallIdByChildThreadId.set("retained-child", "retained-call");
    state.userMessageTurnIds.push("retained-human");
    const events: unknown[] = [];
    session.subscribe((event) => events.push(event));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const outcome = session.connect().then(
        () => null,
        (error: unknown) => error,
      );
      await source.waitForRequest(stage === "initialize" ? "initialize" : "thread/read");
      if (stage === "child") {
        // The second source read follows the root's discovered child route.
        await childRead.promise;
      }
      if (cancel === "deadline") await vi.advanceTimersByTimeAsync(90_000);
      else await session.interrupt();
      expect(await outcome).toBeInstanceOf(Error);
      expect(targetKill).toHaveBeenCalled();
      expect(sourceKill).toHaveBeenCalled();
      const requestsAfterCancel = [target.requests().length, source.requests().length];
      delayed.resolve(stage === "initialize" ? {} : rootHistory());
      await vi.advanceTimersByTimeAsync(1);
      expect([target.requests().length, source.requests().length]).toEqual(requestsAfterCancel);
      expect(session.describePersistence()).toMatchObject(handle);
      expect(state.stagedHistory).toBeNull();
      expect(state.historySubagentEvents).toBeNull();
      expect([...state.subAgentCallIdByChildThreadId]).toEqual([
        ["retained-child", "retained-call"],
      ]);
      expect(state.userMessageTurnIds).toEqual(["retained-human"]);
      expect(events).toEqual([]);
      expect(
        target
          .requests()
          .some(({ method }) =>
            ["thread/fork", "thread/start", "turn/start"].includes(String(method)),
          ),
      ).toBe(false);
      source.assertNoErrors();
      target.assertNoErrors();
    } finally {
      delayed.resolve({ thread: { turns: [] } });
      await session.close();
      vi.useRealTimers();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("a late source spawn stays owned and blocks replacement until its child closes", async () => {
  const sourceSpawn = deferred();
  const source = createFakeCodexAppServer();
  const target = createFakeCodexAppServer({ "thread/resume": () => ({}) });
  const spawn = vi.fn(async (home?: string) => {
    if (home === "original") return (await sourceSpawn.promise) as typeof source.child;
    return target.child;
  });
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved", model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey("original") } },
    createTestLogger(),
    spawn,
    {
      codexHome: "selected",
      resolveContinuation: async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
    },
  );
  const killed = vi.spyOn(source.child, "kill");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    const outcome = session.connect().catch((error: unknown) => error);
    await target.waitForRequest("thread/resume");
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await outcome).toBeInstanceOf(Error);
    await expect(session.connect()).rejects.toThrow("CODEX_ACCOUNT_RESUME_FAILED");
    expect(spawn).toHaveBeenCalledTimes(2);
    sourceSpawn.resolve(source.child);
    await vi.advanceTimersByTimeAsync(1);
    expect(killed).toHaveBeenCalled();
    expect(source.requests()).toEqual([]);
    expect(session.describePersistence()?.sessionId).toBe(sourceId);
  } finally {
    sourceSpawn.resolve(source.child);
    await vi.advanceTimersByTimeAsync(1);
    await session.close();
    vi.useRealTimers();
  }
});
test("interrupt retains an unresolved source spawn within one cleanup budget until its late child closes", async () => {
  const sourceSpawn = deferred();
  const sourceSpawnEntered = deferred();
  const source = createFakeCodexAppServer();
  const target = createFakeCodexAppServer({ "thread/resume": () => ({}) });
  const sourceKill = vi.spyOn(source.child, "kill").mockReturnValue(true);
  let targetExited = false;
  const targetKill = vi.spyOn(target.child, "kill").mockImplementation((signal) => {
    // Spend part of the cancellation budget confirming the already-known child.
    setTimeout(() => {
      target.child.exitCode = 0;
      targetExited = true;
      target.child.emit("exit", 0, signal ?? null);
    }, 1_000);
    return true;
  });
  const spawn = vi.fn(async (home?: string) => {
    if (home === "original") {
      sourceSpawnEntered.resolve({});
      return (await sourceSpawn.promise) as typeof source.child;
    }
    return target.child;
  });
  const handle = { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey("original") } };
  const original = structuredClone(handle);
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved", model: "gpt-5.4", thinkingOptionId: "medium" },
    handle,
    createTestLogger(),
    spawn,
    {
      codexHome: "selected",
      resolveContinuation: async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
    },
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    const outcome = session.connect().catch((error: unknown) => error);
    await sourceSpawnEntered.promise;
    expect(spawn).toHaveBeenCalledTimes(2);
    const canceledAt = Date.now();
    let interruptionSettledAt: number | undefined;
    let interruptionResult: unknown;
    const interruption = session.interrupt().then(
      () => {
        interruptionSettledAt = Date.now();
        interruptionResult = null;
        return undefined;
      },
      (error: unknown) => {
        interruptionSettledAt = Date.now();
        interruptionResult = error;
        return undefined;
      },
    );
    await vi.advanceTimersByTimeAsync(999);
    expect(targetKill).toHaveBeenCalledOnce();
    expect(targetExited).toBe(false);
    expect(interruptionSettledAt).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(targetExited).toBe(true);
    // Disposal has consumed 1,000ms; the unresolved operation still owns the spawn.
    expect(interruptionSettledAt).toBeUndefined();
    expect(sourceKill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(interruptionSettledAt).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(interruptionSettledAt).toBe(canceledAt + 3_000);
    await interruption;
    expect(interruptionResult).toBeInstanceOf(Error);
    expect(interruptionResult).toMatchObject({
      message: expect.stringContaining("cleanup is unconfirmed"),
    });
    expect(await outcome).toBeInstanceOf(Error);
    await expect(session.connect()).rejects.toThrow("CODEX_ACCOUNT_RESUME_FAILED");
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(handle).toEqual(original);
    expect(session.describePersistence()).toMatchObject(original);
    expect(source.requests()).toEqual([]);

    sourceSpawn.resolve(source.child);
    await vi.advanceTimersByTimeAsync(0);
    expect(sourceKill).toHaveBeenCalledOnce();
    expect(source.child.exitCode).toBeNull();
    expect(source.requests()).toEqual([]);
    await expect(session.connect()).rejects.toThrow("CODEX_ACCOUNT_RESUME_FAILED");
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(session.describePersistence()).toMatchObject(original);

    let actuallyClosed = false;
    const closing = session.closeStartupConfirmed().then(() => {
      actuallyClosed = true;
      return undefined;
    });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(actuallyClosed).toBe(false);
    expect(sourceKill.mock.calls.map(([signal]) => signal)).toEqual(["SIGTERM", "SIGKILL"]);
    expect(source.requests()).toEqual([]);
    expect(
      target
        .requests()
        .some(({ method }) =>
          ["thread/fork", "thread/start", "turn/start"].includes(String(method)),
        ),
    ).toBe(false);
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    await closing;
    expect(actuallyClosed).toBe(true);
    expect(session.describePersistence()).toBeNull();
    expect(handle).toEqual(original);
    source.assertNoErrors();
    target.assertNoErrors();
  } finally {
    sourceSpawn.resolve(source.child);
    for (const { child } of [source, target]) {
      child.exitCode = 0;
      child.emit("exit", 0, null);
    }
    await vi.advanceTimersByTimeAsync(0);
    try {
      await session.closeStartupConfirmed();
    } finally {
      vi.useRealTimers();
      for (const { child } of [source, target]) {
        child.stdout.end();
        child.stderr.end();
      }
    }
  }
});
