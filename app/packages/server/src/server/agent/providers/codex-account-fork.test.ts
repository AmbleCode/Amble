import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import { codexHomeKey } from "./codex/continuation.js";
import { createFakeCodexAppServer } from "./codex/test-utils/fake-app-server.js";

const sourceId = "12345678-1234-1234-1234-123456789abc";

function diagnosticFields(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  return {
    ...Object.fromEntries(
      Object.entries(error).map(([key, value]) => [key, diagnosticFields(value)]),
    ),
    name: error.name,
    message: error.message,
    stack: error.stack,
    cause: diagnosticFields(error.cause),
  };
}

const retainedHistory = () => ({
  thread: {
    turns: [
      {
        id: "retained-turn",
        items: [
          {
            type: "userMessage",
            id: "retained-human",
            content: [{ type: "text", text: "Preserve the original requirement" }],
          },
        ],
      },
    ],
  },
});

test.each(["different-account", "resume-rejected", "archived-resume-rejected"])(
  "%s forks native history into the selected account before sending, then reopens that fork",
  async (scenario) => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-account-fork-"));
    const originHome = path.join(root, "a");
    const targetHome = path.join(root, "b");
    const rollout = path.join(root, "rollout.jsonl");
    await writeFile(rollout, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
    const runtime = createFakeCodexAppServer({
      "account/read": () => ({ account: { type: "chatgpt" } }),
      "account/rateLimits/read": () => ({ accountId: "target-account" }),
      "thread/resume": (params) =>
        (params as { threadId: string }).threadId !== sourceId
          ? {}
          : {
              __jsonRpcError: {
                code: -32600,
                message:
                  scenario === "archived-resume-rejected"
                    ? `session ${sourceId} is archived. Run \`codex unarchive ${sourceId}\` to unarchive it first.`
                    : "private native resume rejection /private/path token",
              },
            },
      "thread/unarchive": () => ({}),
      "thread/read": () => ({
        thread: {
          turns: [
            {
              id: "original-turn",
              items: [
                {
                  type: "userMessage",
                  id: "original-human",
                  content: [{ type: "text", text: "Keep my requirement" }],
                },
                {
                  type: "agentMessage",
                  id: "original-answer",
                  text: "Already performed the first action",
                },
              ],
            },
          ],
        },
      }),
    });
    const source = createFakeCodexAppServer({ "thread/unarchive": () => ({}) });
    const session = new CodexAppServerAgentSession(
      {
        provider: "codex",
        cwd: root,
        modeId: "read-only",
        model: "gpt-5.4",
        systemPrompt: "Current host authority",
      },
      { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } },
      createTestLogger(),
      async (home) => (home === originHome ? source.child : runtime.child),
      {
        codexHome: targetHome,
        resolveContinuation: async () => ({
          home: originHome,
          path: rollout,
          ...(scenario === "different-account" ? { creatorAccountId: "source-account" } : {}),
        }),
      },
    );
    try {
      await session.connect();
      if (scenario === "archived-resume-rejected")
        expect(source.requests().some(({ method }) => method === "thread/unarchive")).toBe(true);
      const fork = runtime.requests().find(({ method }) => method === "thread/fork");
      expect(fork?.params).toMatchObject({
        threadId: sourceId,
        path: rollout,
        cwd: root,
        sandbox: "read-only",
        modelProvider: "openai",
        excludeTurns: true,
      });
      expect(JSON.stringify(fork?.params)).toContain("Current host authority");
      expect(
        runtime
          .requests()
          .filter(({ method }) => method === "thread/start" || method === "turn/start"),
      ).toEqual([]);
      const handle = session.describePersistence()!;
      expect(handle).toMatchObject({
        sessionId: "forked-thread",
        metadata: { codexHomeKey: codexHomeKey(targetHome) },
      });
      expect(handle.metadata?.codexAccountHistory).toBeUndefined();
      const history = [];
      for await (const event of session.streamHistory()) history.push(event);
      expect(JSON.stringify(history)).toContain("Keep my requirement");
      expect(JSON.stringify(history)).toContain("Already performed the first action");
      await session.startTurn("Continue my pending request");
      expect(
        runtime.requests().find(({ method }) => method === "turn/start")?.params,
      ).toMatchObject({ threadId: "forked-thread" });
      await session.close();
      const reopened = createFakeCodexAppServer();
      const restored = new CodexAppServerAgentSession(
        { provider: "codex", cwd: root, model: "gpt-5.4" },
        handle,
        createTestLogger(),
        async () => reopened.child,
        { codexHome: targetHome },
      );
      try {
        await restored.connect();
        expect(
          reopened.requests().find(({ method }) => method === "thread/resume")?.params,
        ).toMatchObject({ threadId: "forked-thread" });
        expect(reopened.requests().some(({ method }) => method === "thread/fork")).toBe(false);
      } finally {
        await restored.close();
      }
      runtime.assertNoErrors();
      source.assertNoErrors();
    } finally {
      await session.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("an unapproved origin cannot reach resume, fork or history transfer", async () => {
  const runtime = createFakeCodexAppServer();
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved-project", model: "gpt-5.4" },
    { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey("account-a") } },
    createTestLogger(),
    async () => runtime.child,
    {
      codexHome: "account-b",
      resolveContinuation: async () => {
        throw new Error("CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE");
      },
    },
  );
  try {
    await expect(session.connect()).rejects.toThrow("CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE");
    expect(
      runtime
        .requests()
        .some(
          ({ method }) =>
            typeof method === "string" &&
            ["thread/resume", "thread/fork", "thread/start", "turn/start"].includes(method),
        ),
    ).toBe(false);
    expect(session.describePersistence()?.sessionId).toBe(sourceId);
  } finally {
    await session.close();
  }
});

test("failed resume, fork and source history keep the original handle with a redacted error", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-account-fork-denied-"));
  const originHome = path.join(root, "a");
  const rollout = path.join(root, "rollout.jsonl");
  await writeFile(rollout, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
  const rejected = () => ({
    __jsonRpcError: { code: -32600, message: "private native path and secret token" },
  });
  const target = createFakeCodexAppServer({ "thread/resume": rejected, "thread/fork": rejected });
  const source = createFakeCodexAppServer({ "thread/resume": rejected });
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved-project", model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } },
    createTestLogger(),
    async (home) => (home === originHome ? source.child : target.child),
    {
      codexHome: path.resolve("account-b"),
      resolveContinuation: async () => ({ home: originHome, path: rollout }),
    },
  );
  try {
    await expect(session.connect()).rejects.toMatchObject({
      message:
        "CODEX_ACCOUNT_RESUME_FAILED: Codex could not reopen this conversation with the selected account. Restore the original account and retry.",
    });
    expect(source.requests().some(({ method }) => method === "thread/resume")).toBe(true);
    expect(session.describePersistence()).toMatchObject({
      sessionId: sourceId,
      metadata: { codexHomeKey: codexHomeKey(originHome) },
    });
    for (const runtime of [source, target]) {
      expect(
        runtime
          .requests()
          .some(({ method }) => method === "thread/start" || method === "turn/start"),
      ).toBe(false);
      runtime.assertNoErrors();
    }
  } finally {
    await session.close();
    await rm(root, { recursive: true, force: true });
  }
});

test.each([false, true])(
  "unarchive refreshes the rollout for fork and history recovery (fork rejected: %s)",
  async (forkRejected) => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-account-moved-"));
    const originHome = path.join(root, "a");
    const archived = path.join(root, "archived.jsonl");
    const moved = path.join(root, "active.jsonl");
    await writeFile(archived, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
    let rollout = archived;
    let resumes = 0;
    const rejected = () => ({ __jsonRpcError: { code: -32600, message: "Resume unavailable" } });
    const target = createFakeCodexAppServer({
      "thread/resume": () =>
        ++resumes === 1
          ? {
              __jsonRpcError: {
                code: -32600,
                message: `session ${sourceId} is archived. Run \`codex unarchive ${sourceId}\` to unarchive it first.`,
              },
            }
          : rejected(),
      ...(forkRejected ? { "thread/fork": rejected } : {}),
      "thread/read": retainedHistory,
    });
    const sources: ReturnType<typeof createFakeCodexAppServer>[] = [];
    const session = new CodexAppServerAgentSession(
      {
        provider: "codex",
        cwd: root,
        model: "gpt-5.4",
        thinkingOptionId: "medium",
        modeId: "read-only",
      },
      { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } },
      createTestLogger(),
      async (home) => {
        if (home !== originHome) return target.child;
        const source = createFakeCodexAppServer({
          "thread/unarchive": async () => {
            await rename(archived, moved);
            rollout = moved;
            return {};
          },
          "thread/read": retainedHistory,
        });
        sources.push(source);
        return source.child;
      },
      {
        codexHome: path.join(root, "b"),
        resolveContinuation: async () => ({ home: originHome, path: rollout }),
      },
    );
    try {
      await session.connect();
      expect(
        target.requests().filter(({ method }) => method === "thread/resume")[1]?.params,
      ).toMatchObject({ path: moved });
      expect(
        target.requests().find(({ method }) => method === "thread/fork")?.params,
      ).toMatchObject({ path: moved, sandbox: "read-only" });
      if (forkRejected) {
        expect(
          sources
            .flatMap((source) => source.requests())
            .find(({ method }) => method === "thread/resume")?.params,
        ).toMatchObject({ path: moved, modelProvider: "openai" });
        // The replacement thread is not on disk before its first turn, so it is not
        // reported yet and the original handle stays authoritative. The verified
        // history is retained and joins the handle once the thread is saved.
        expect(session.describePersistence()).toBeNull();
        expect(
          (session as unknown as { accountHistory: unknown[] }).accountHistory.length,
        ).toBeGreaterThan(0);
      } else expect(session.describePersistence()?.sessionId).toBe("forked-thread");
      expect(target.requests().some(({ method }) => method === "turn/start")).toBe(false);
      for (const runtime of [target, ...sources]) runtime.assertNoErrors();
    } finally {
      await session.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("fork hydration keeps the original handle until successful and redacts failure", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-fork-hydration-"));
  const originHome = path.join(root, "a");
  const rollout = path.join(root, "rollout.jsonl");
  await writeFile(rollout, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
  let rejectHydration!: (error: Error) => void;
  const hydration = new Promise<never>((_resolve, reject) => {
    rejectHydration = reject;
  });
  const rejected = () => ({
    __jsonRpcError: { code: -32600, message: "private native path and secret token" },
  });
  const target = createFakeCodexAppServer({
    "thread/resume": rejected,
    "thread/read": () => hydration,
  });
  const source = createFakeCodexAppServer({ "thread/resume": rejected });
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } },
    createTestLogger(),
    async (home) => (home === originHome ? source.child : target.child),
    {
      codexHome: path.join(root, "b"),
      resolveContinuation: async () => ({ home: originHome, path: rollout }),
    },
  );
  try {
    const outcome = session.connect().then(
      () => null,
      (error: unknown) => error,
    );
    await target.waitForRequest("thread/read");
    expect(session.describePersistence()).toMatchObject({
      sessionId: sourceId,
      metadata: { codexHomeKey: codexHomeKey(originHome) },
    });
    rejectHydration(new Error("private native path and secret token"));
    const error = await outcome;
    expect(error).toMatchObject({
      message:
        "CODEX_ACCOUNT_RESUME_FAILED: Codex could not reopen this conversation with the selected account. Restore the original account and retry.",
    });
    expect(JSON.stringify(diagnosticFields(error))).not.toContain("secret token");
    expect(JSON.stringify(error)).not.toContain("private native path");
    expect(session.describePersistence()).toMatchObject({
      sessionId: sourceId,
      metadata: { codexHomeKey: codexHomeKey(originHome) },
    });
    expect(target.requests().some(({ method }) => method === "turn/start")).toBe(false);
    for (const runtime of [target, source]) runtime.assertNoErrors();
  } finally {
    await session.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("fork and a stalled history fallback share one recovery startup deadline", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-fork-deadline-"));
  const originHome = path.join(root, "a");
  const rollout = path.join(root, "rollout.jsonl");
  await writeFile(rollout, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
  const rejected = () => ({ __jsonRpcError: { code: -32600, message: "Fork unavailable" } });
  let finishFork!: (value: ReturnType<typeof rejected>) => void;
  const fork = new Promise<ReturnType<typeof rejected>>((resolve) => {
    finishFork = resolve;
  });
  const target = createFakeCodexAppServer({
    "thread/resume": rejected,
    "thread/fork": () => fork,
    "thread/start": () => new Promise(() => {}),
  });
  const source = createFakeCodexAppServer({ "thread/read": retainedHistory });
  const targetKill = vi.spyOn(target.child, "kill");
  const sourceKill = vi.spyOn(source.child, "kill");
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } },
    createTestLogger(),
    async (home) => (home === originHome ? source.child : target.child),
    {
      codexHome: path.join(root, "b"),
      resolveContinuation: async () => ({ home: originHome, path: rollout }),
    },
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    let settled = false;
    const outcome = session.connect().then(
      () => {
        settled = true;
        return null;
      },
      (error: unknown) => {
        settled = true;
        return error;
      },
    );
    await target.waitForRequest("thread/fork");
    await vi.advanceTimersByTimeAsync(60_000);
    finishFork(rejected());
    await target.waitForRequest("thread/start");
    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(3_001);
    expect(settled).toBe(true);
    expect(await outcome).toMatchObject({
      message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
    });
    expect(session.describePersistence()).toMatchObject({
      sessionId: sourceId,
      metadata: { codexHomeKey: codexHomeKey(originHome) },
    });
    expect(session.describePersistence()?.metadata?.codexAccountHistory).toBeUndefined();
    expect(targetKill).toHaveBeenCalledTimes(1);
    expect(sourceKill).toHaveBeenCalledTimes(1);
    expect(target.requests().some(({ method }) => method === "turn/start")).toBe(false);
    for (const runtime of [target, source]) runtime.assertNoErrors();
  } finally {
    await session.close();
    vi.useRealTimers();
    await rm(root, { recursive: true, force: true });
  }
});

test("failed origin revalidation after unarchive denies all recovery on the old rollout", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-fork-revalidation-"));
  const originHome = path.join(root, "a");
  const rollout = path.join(root, "rollout.jsonl");
  await writeFile(rollout, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
  const target = createFakeCodexAppServer({
    "thread/resume": () => ({
      __jsonRpcError: {
        code: -32600,
        message: `session ${sourceId} is archived. Run \`codex unarchive ${sourceId}\` to unarchive it first.`,
      },
    }),
    "thread/read": retainedHistory,
  });
  const source = createFakeCodexAppServer({ "thread/unarchive": () => ({}) });
  let resolutions = 0;
  const spawn = vi.fn(async (home?: string) => (home === originHome ? source.child : target.child));
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } },
    createTestLogger(),
    spawn,
    {
      codexHome: path.join(root, "b"),
      resolveContinuation: async () => {
        if (++resolutions > 1)
          throw new Error("Revoked original access /private/path secret-token");
        return { home: originHome, path: rollout };
      },
    },
  );
  try {
    const error = await session.connect().then(
      () => null,
      (connectError: unknown) => connectError,
    );
    expect(error).toMatchObject({
      message: expect.stringContaining("CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE"),
    });
    expect(JSON.stringify(diagnosticFields(error))).not.toContain("secret-token");
    expect(JSON.stringify(error)).not.toContain("/private/path");
    expect(resolutions).toBe(2);
    expect(spawn.mock.calls.map(([home]) => home)).toEqual([undefined, originHome]);
    expect(target.requests().filter(({ method }) => method === "thread/resume")).toHaveLength(1);
    expect(
      target
        .requests()
        .some(({ method }) =>
          ["thread/fork", "thread/start", "turn/start"].includes(String(method)),
        ),
    ).toBe(false);
    expect(
      source
        .requests()
        .some(({ method }) =>
          ["thread/resume", "thread/read", "turn/start"].includes(String(method)),
        ),
    ).toBe(false);
    expect(session.describePersistence()).toMatchObject({
      sessionId: sourceId,
      metadata: { codexHomeKey: codexHomeKey(originHome) },
    });
    for (const runtime of [target, source]) runtime.assertNoErrors();
  } finally {
    await session.close();
    await rm(root, { recursive: true, force: true });
  }
});

test.each(["interrupt", "close", "new-turn", "steer"] as const)(
  "%s cancels a stalled source-resume recovery without waiting for its deadline",
  async (action) => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-fork-canceled-"));
    const originHome = path.join(root, "a");
    const rollout = path.join(root, "rollout.jsonl");
    await writeFile(rollout, JSON.stringify({ type: "session_meta", payload: { id: sourceId } }));
    const rejected = () => ({
      __jsonRpcError: { code: -32600, message: "Native recovery unavailable" },
    });
    const target = createFakeCodexAppServer({ "thread/resume": rejected, "thread/fork": rejected });
    const source = createFakeCodexAppServer({ "thread/resume": () => new Promise(() => {}) });
    const targetKill = vi.spyOn(target.child, "kill");
    const sourceKill = vi.spyOn(source.child, "kill");
    const handle = { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } };
    const original = structuredClone(handle);
    const session = new CodexAppServerAgentSession(
      { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
      handle,
      createTestLogger(),
      async (home) => (home === originHome ? source.child : target.child),
      {
        codexHome: path.join(root, "b"),
        resolveContinuation: async () => ({ home: originHome, path: rollout }),
      },
    );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      let settled = false;
      const outcome = session.connect().then(
        () => {
          settled = true;
          return null;
        },
        (error: unknown) => {
          settled = true;
          return error;
        },
      );
      await source.waitForRequest("thread/resume");
      const before = Date.now();
      const control = (() => {
        if (action === "close") return session.close();
        if (action === "interrupt") return session.interrupt();
        if (action === "steer")
          return session.steerActiveTurn("New direction", { expectedTurnId: "old-turn" });
        return session.startTurn("New request").catch((error: unknown) => error);
      })();
      await vi.advanceTimersByTimeAsync(3_001);
      expect(settled).toBe(true);
      expect(await outcome).toBeInstanceOf(Error);
      const result = await control;
      if (action === "new-turn")
        expect(result).toMatchObject({
          message: expect.stringContaining("canceled by a new prompt"),
        });
      if (action === "steer") expect(result).toEqual({ status: "unavailable" });
      expect(Date.now() - before).toBeLessThan(90_000);
      expect(handle).toEqual(original);
      if (action === "close") expect(session.describePersistence()).toBeNull();
      else expect(session.describePersistence()).toMatchObject(original);
      expect(targetKill).toHaveBeenCalledTimes(1);
      expect(sourceKill).toHaveBeenCalledTimes(1);
      for (const runtime of [target, source]) {
        expect(
          runtime
            .requests()
            .some(({ method }) => method === "thread/start" || method === "turn/start"),
        ).toBe(false);
        runtime.assertNoErrors();
      }
    } finally {
      await session.close();
      vi.useRealTimers();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each([false, true])(
  "fork explicitly uses selected account authority and instructions (named profile: %s)",
  async (namedProfile) => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-fork-authority-"));
    const originHome = path.join(root, "a");
    const selectedPermissions = { "selected-profile": { filesystem: { writable_roots: [root] } } };
    const target = createFakeCodexAppServer({
      "config/read": () => ({
        config: {
          approval_policy: "untrusted",
          approvals_reviewer: "user",
          sandbox_mode: "read-only",
          sandbox_workspace_write: { network_access: false, writable_roots: [root] },
          instructions: "Selected account base instructions",
          developer_instructions: "Selected account developer instructions",
          ...(namedProfile
            ? { default_permissions: "selected-profile", permissions: selectedPermissions }
            : {}),
        },
      }),
      "thread/resume": () => ({ __jsonRpcError: { code: -32600, message: "Resume unavailable" } }),
      "thread/read": retainedHistory,
    });
    const session = new CodexAppServerAgentSession(
      { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
      {
        sessionId: sourceId,
        metadata: {
          codexHomeKey: codexHomeKey(originHome),
          model: "SOURCE-model",
          modeId: "full-access",
          systemPrompt: "SOURCE unrestricted instructions",
          providerOptions: { sandbox_mode: "danger-full-access", approval_policy: "never" },
        },
      },
      createTestLogger(),
      async () => target.child,
      {
        codexHome: path.join(root, "b"),
        resolveContinuation: async () => ({
          home: originHome,
          path: path.join(root, "admitted-rollout.jsonl"),
        }),
      },
    );
    try {
      await session.connect();
      const fork = target.requests().find(({ method }) => method === "thread/fork");
      expect(fork?.params).toMatchObject({
        model: "gpt-5.4",
        modelProvider: "openai",
        cwd: root,
        approvalPolicy: "untrusted",
        approvalsReviewer: "user",
        baseInstructions: "Selected account base instructions",
        developerInstructions: "Selected account developer instructions",
        runtimeWorkspaceRoots: [root],
        config: {
          approval_policy: "untrusted",
          approvals_reviewer: "user",
          sandbox_workspace_write: { network_access: false, writable_roots: [root] },
          model_reasoning_effort: "medium",
        },
      });
      if (namedProfile) {
        expect(fork?.params).toMatchObject({
          permissions: "selected-profile",
          config: { default_permissions: "selected-profile", permissions: selectedPermissions },
        });
        expect(fork?.params).not.toHaveProperty("sandbox");
      } else {
        expect(fork?.params).toMatchObject({
          sandbox: "read-only",
          config: { sandbox_mode: "read-only" },
        });
        expect(fork?.params).not.toHaveProperty("permissions");
      }
      expect(JSON.stringify(fork?.params)).not.toContain("SOURCE");
      expect(JSON.stringify(fork?.params)).not.toContain("danger-full-access");
      expect(session.describePersistence()?.sessionId).toBe("forked-thread");
      expect(target.requests().some(({ method }) => method === "turn/start")).toBe(false);
      target.assertNoErrors();
    } finally {
      await session.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(["rejected", "missing"] as const)(
  "%s selected-account configuration denies recovery instead of falling back to workspace-write",
  async (failure) => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-fork-config-denied-"));
    const originHome = path.join(root, "a");
    const selectedConfig = { sandbox_mode: "read-only" };
    const logger = createTestLogger();
    vi.spyOn(logger, "child").mockReturnValue(logger);
    const debug = vi.spyOn(logger, "debug");
    const target = createFakeCodexAppServer({
      "config/read": () => {
        if (failure === "missing") return {};
        return {
          __jsonRpcError: {
            code: -32600,
            message: `Cannot read selected config ${JSON.stringify(selectedConfig)} secret-token`,
          },
        };
      },
      "thread/resume": () => ({ __jsonRpcError: { code: -32600, message: "Resume unavailable" } }),
    });
    const handle = { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } };
    const session = new CodexAppServerAgentSession(
      { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
      handle,
      logger,
      async () => target.child,
      {
        codexHome: path.join(root, "b"),
        resolveContinuation: async () => ({
          home: originHome,
          path: path.join(root, "rollout.jsonl"),
        }),
      },
    );
    try {
      const error = await session.connect().then(
        () => null,
        (connectError: unknown) => connectError,
      );
      expect(error).toMatchObject({
        message: expect.stringContaining("selected account configuration is unavailable"),
      });
      expect(
        JSON.stringify({ error: diagnosticFields(error), logs: debug.mock.calls }),
      ).not.toContain("secret-token");
      expect(debug).toHaveBeenCalled();
      expect(session.describePersistence()).toMatchObject(handle);
      expect(
        target
          .requests()
          .some(({ method }) =>
            ["thread/resume", "thread/fork", "thread/start", "turn/start"].includes(String(method)),
          ),
      ).toBe(false);
      target.assertNoErrors();
    } finally {
      await session.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("initial resume and a stalled fork share one connection budget including cleanup", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-resume-fork-budget-"));
  const originHome = path.join(root, "a");
  let finishResume!: (value: unknown) => void;
  const resume = new Promise((resolve) => {
    finishResume = resolve;
  });
  const target = createFakeCodexAppServer({
    "thread/resume": () => resume,
    "thread/fork": () => new Promise(() => {}),
  });
  const kill = vi.spyOn(target.child, "kill").mockImplementation((signal) => {
    if (signal === "SIGKILL") queueMicrotask(() => target.child.emit("exit", null, signal));
    return true;
  });
  const handle = { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } };
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
    handle,
    createTestLogger(),
    async () => target.child,
    {
      codexHome: path.join(root, "b"),
      resolveContinuation: async () => ({
        home: originHome,
        path: path.join(root, "rollout.jsonl"),
      }),
    },
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    const startedAt = Date.now();
    let settled = false;
    const outcome = session.connect().then(
      () => {
        settled = true;
        return null;
      },
      (error: unknown) => {
        settled = true;
        return error;
      },
    );
    await target.waitForRequest("thread/resume");
    await vi.advanceTimersByTimeAsync(60_000);
    finishResume({ __jsonRpcError: { code: -32600, message: "Resume unavailable" } });
    await target.waitForRequest("thread/fork");
    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(3_001);
    expect(settled).toBe(true);
    expect(await outcome).toMatchObject({
      message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
    });
    expect(Date.now() - startedAt).toBeLessThanOrEqual(93_000);
    expect(kill.mock.calls.map(([signal]) => signal)).toEqual(["SIGTERM", "SIGKILL"]);
    expect(session.describePersistence()).toMatchObject(handle);
    expect(target.requests().filter(({ method }) => method === "thread/resume")).toHaveLength(1);
    expect(target.requests().filter(({ method }) => method === "thread/fork")).toHaveLength(1);
    expect(
      target.requests().some(({ method }) => method === "thread/start" || method === "turn/start"),
    ).toBe(false);
    target.assertNoErrors();
  } finally {
    await session.close();
    vi.useRealTimers();
    await rm(root, { recursive: true, force: true });
  }
});

test("fork defers an inherited native goal until adoption and an admitted explicit turn", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-fork-goal-deferred-"));
  const originHome = path.join(root, "a");
  let finishHydration!: (value: ReturnType<typeof retainedHistory>) => void;
  const hydration = new Promise<ReturnType<typeof retainedHistory>>((resolve) => {
    finishHydration = resolve;
  });
  const target = createFakeCodexAppServer({
    "thread/loaded/list": () => ({ data: ["forked-thread"] }),
    "thread/resume": () => ({ __jsonRpcError: { code: -32600, message: "Resume unavailable" } }),
    "thread/read": () => hydration,
  });
  let nativeGoalStarts = 0;
  let unadmittedTurns = 0;
  let admitted = false;
  const observeNativeGoal = (chunk: Buffer) => {
    for (const line of chunk.toString().trim().split("\n")) {
      const message = JSON.parse(line) as {
        method?: string;
        params?: { deferGoalContinuation?: boolean };
      };
      // Model the installed native contract: a fork without deferral may
      // immediately start the source thread's inherited active goal.
      if (message.method === "thread/fork" && message.params?.deferGoalContinuation !== true)
        nativeGoalStarts++;
      if (message.method === "turn/start" && !admitted) unadmittedTurns++;
    }
  };
  target.child.stdin.on("data", observeNativeGoal);
  const handle = { sessionId: sourceId, metadata: { codexHomeKey: codexHomeKey(originHome) } };
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: root, model: "gpt-5.4", thinkingOptionId: "medium" },
    handle,
    createTestLogger(),
    async () => target.child,
    {
      codexHome: path.join(root, "b"),
      resolveContinuation: async () => ({
        home: originHome,
        path: path.join(root, "rollout.jsonl"),
      }),
    },
  );
  try {
    const connection = session.connect();
    await target.waitForRequest("thread/read");
    expect(target.requests().find(({ method }) => method === "thread/fork")?.params).toMatchObject({
      deferGoalContinuation: true,
    });
    expect(nativeGoalStarts).toBe(0);
    expect(session.describePersistence()).toMatchObject(handle);
    expect(target.requests().some(({ method }) => method === "turn/start")).toBe(false);
    finishHydration(retainedHistory());
    await connection;
    expect(session.describePersistence()?.sessionId).toBe("forked-thread");
    expect(nativeGoalStarts).toBe(0);
    expect(target.requests().some(({ method }) => method === "turn/start")).toBe(false);
    await session.startTurn("Continue after replacement admission", {
      assertCanRun: () => {
        admitted = true;
      },
    });
    expect(admitted).toBe(true);
    expect(unadmittedTurns).toBe(0);
    expect(target.requests().filter(({ method }) => method === "turn/start")).toHaveLength(1);
    target.assertNoErrors();
  } finally {
    target.child.stdin.off("data", observeNativeGoal);
    await session.close();
    await rm(root, { recursive: true, force: true });
  }
});
