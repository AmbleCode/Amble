import { afterEach, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { CodexAppServerClient } from "./app-server-transport.js";
import {
  CodexAppServerAgentClient,
  CodexAppServerAgentSession,
} from "../codex-app-server-agent.js";
import { StartupCleanupOwner } from "../../startup-cleanup/index.js";
import { withRuntimePaseoMcpServer } from "../../runtime-mcp-config.js";
import { codexHomeKey } from "./continuation.js";
import { startCodexProcessCleanup } from "./process-cleanup.js";
import {
  createCodexAppServerChildProcess,
  createFakeCodexAppServer,
} from "./test-utils/fake-app-server.js";

// Use the host factory: a user server name or URL does not grant runtime provenance.
function internalMcpResumeOptions() {
  return withRuntimePaseoMcpServer({
    config: { provider: "codex", cwd: "/approved" },
    agentId: "agent",
    mcpBaseUrl: "http://127.0.0.1:1234/_internal/mcp/agents",
    mcpAuthToken: "dummy-scoped-run",
  });
}

const dispatch = vi.hoisted(() => vi.fn());
vi.mock("tree-kill", () => ({ default: dispatch }));

afterEach(() => {
  dispatch.mockReset();
  vi.useRealTimers();
});

test.each(["never", "late"])(
  "%s real-PID signal callbacks retain ownership after the bounded disposal wait",
  async (scenario) => {
    vi.useFakeTimers();
    const child = createCodexAppServerChildProcess();
    Object.assign(child, { pid: 424242 });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    const client = new CodexAppServerClient(child, createTestLogger());
    const initial = expect(client.dispose({ boundedRecovery: true })).rejects.toThrow(
      "cleanup is unconfirmed",
    );
    await vi.advanceTimersByTimeAsync(3_000);
    await initial;
    expect(dispatch.mock.calls.map(([pid, signal]) => [pid, signal])).toEqual([
      [424242, "SIGTERM"],
      [424242, "SIGKILL"],
    ]);
    await expect(client.request("turn/start", {})).rejects.toThrow("client is closed");
    // Root exit alone cannot clear an outstanding taskkill dispatch owner.
    child.exitCode = 0;
    child.emit("exit", 0, null);
    if (scenario === "never") {
      const retry = expect(client.dispose({ boundedRecovery: true })).rejects.toThrow(
        "cleanup is unconfirmed",
      );
      await vi.advanceTimersByTimeAsync(3_000);
      await retry;
    } else {
      let settled = false;
      const retry = client.dispose({ boundedRecovery: true }).then(() => {
        settled = true;
        return undefined;
      });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(settled).toBe(false);
      callbacks[1]!();
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe(false);
      callbacks[0]!();
      await retry;
    }
    callbacks.forEach((callback) => callback());
    await client.dispose();
    expect(dispatch).toHaveBeenCalledTimes(2);
    child.stdout.end();
    child.stderr.end();
  },
);

test.each(["throw", "reject", "on-force"])(
  "%s cannot skip force/exit ownership or poison a later confirmed close",
  async (failure) => {
    vi.useFakeTimers();
    const child = createCodexAppServerChildProcess();
    Object.assign(child, { pid: 424242 });
    const signal = vi.fn((_child, kind: NodeJS.Signals) => {
      if (kind === "SIGTERM" && failure === "throw") throw new Error("private-dispatch-token");
      if (kind === "SIGTERM" && failure === "reject")
        return Promise.reject(new Error("private-dispatch-token"));
      return Promise.resolve();
    });
    const onForce = vi.fn(() => {
      if (failure === "on-force") throw new Error("private-logger-token");
    });
    const cleanup = startCodexProcessCleanup(child, onForce, signal);
    const outcome = cleanup.wait().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(3_000);
    const error = await outcome;
    expect(error).toMatchObject({ message: expect.stringContaining("cleanup is unconfirmed") });
    expect(String(error)).not.toContain("private-");
    expect(signal.mock.calls.map(([, kind]) => kind)).toEqual(["SIGTERM", "SIGKILL"]);
    expect(onForce).toHaveBeenCalledOnce();
    child.exitCode = 0;
    child.emit("exit", 0, null);
    await cleanup.wait();
    child.stdout.end();
    child.stderr.end();
  },
);

test("ordinary disposal does not detach history/catalog/archive cleanup after three seconds", async () => {
  vi.useFakeTimers();
  const child = createCodexAppServerChildProcess();
  Object.assign(child, { pid: 424242 });
  let confirm!: () => void;
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    confirm = callback;
  });
  const client = new CodexAppServerClient(child, createTestLogger());
  let settled = false;
  const closing = client.dispose().then(() => {
    settled = true;
    return undefined;
  });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(settled).toBe(false);
  expect(dispatch).toHaveBeenCalledOnce();
  child.exitCode = 0;
  child.emit("exit", 0, null);
  confirm();
  await closing;
  child.stdout.end();
  child.stderr.end();
});

function diagnosticFields(value: unknown): unknown {
  if (value instanceof Error)
    return {
      ...Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, diagnosticFields(child)]),
      ),
      name: value.name,
      message: value.message,
      stack: value.stack,
      cause: diagnosticFields(value.cause),
    };
  if (Array.isArray(value)) return value.map(diagnosticFields);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, diagnosticFields(child)]),
    );
  return value;
}

test("setup failure with unconfirmed cleanup redacts actual warning fields and returned diagnostics", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const callbacks: Array<() => void> = [];
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    callbacks.push(callback);
  });
  const runtime = createFakeCodexAppServer({
    initialize: () => ({
      __jsonRpcError: { code: -32600, message: "secret-setup-token /private/path" },
    }),
  });
  Object.assign(runtime.child, { pid: 424242 });
  const logger = createTestLogger();
  vi.spyOn(logger, "child").mockReturnValue(logger);
  const warn = vi.spyOn(logger, "warn");
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved", model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: "source-thread", metadata: { codexHomeKey: codexHomeKey("original") } },
    logger,
    async () => runtime.child,
    {
      codexHome: "selected",
      resolveContinuation: async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
    },
  );
  try {
    const outcome = session.connect().catch((error: unknown) => error);
    await runtime.waitForRequest("initialize");
    await vi.advanceTimersByTimeAsync(6_000);
    const error = await outcome;
    expect(error).toMatchObject({
      message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
    });
    expect(warn).toHaveBeenCalledWith(
      {
        cleanupError: expect.any(Object),
        connectError: { errorMessage: expect.any(String), rpcCode: -32600 },
      },
      "Failed to dispose Codex app-server client after connection failure",
    );
    const diagnostics = JSON.stringify(diagnosticFields({ error, warnings: warn.mock.calls }));
    expect(diagnostics).not.toContain("secret-setup-token");
    expect(diagnostics).not.toContain("/private/path");
  } finally {
    runtime.child.exitCode = 0;
    runtime.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    await session.close();
  }
});

test("actual provider factories and replacement clients share host quarantine until true closure and registration", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const callbacks: Array<() => void> = [];
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    callbacks.push(callback);
  });
  const pending: Promise<void>[] = [];
  const owner = new StartupCleanupOwner((operation) => {
    pending.push(operation);
  });
  const scope = {
    agentId: "agent",
    cwd: "/approved",
    owner: { kind: "device" as const, principalId: "owner" },
  };
  const handle = {
    sessionId: "source-thread",
    metadata: {
      codexHomeKey: codexHomeKey("original"),
      cwd: scope.cwd,
      model: "gpt-5.4",
      thinkingOptionId: "medium",
    },
  };
  const target = createFakeCodexAppServer({ "thread/resume": () => ({}) });
  const source = createFakeCodexAppServer({ initialize: () => new Promise(() => {}) });
  Object.assign(source.child, { pid: 424242 });
  const provider = (
    home: string,
    spawn: (env?: Record<string, string>) => Promise<typeof target.child>,
  ) => {
    const client = new CodexAppServerAgentClient(
      createTestLogger(),
      { env: { CODEX_HOME: home } },
      {
        resolveContinuation: async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
      },
    );
    const internals = client as unknown as {
      resolveGoalsEnabled(): Promise<boolean>;
      resolveAutoReviewEnabled(): Promise<boolean>;
      spawnAppServer: typeof spawn;
    };
    internals.resolveGoalsEnabled = async () => false;
    internals.resolveAutoReviewEnabled = async () => false;
    internals.spawnAppServer = spawn;
    return client;
  };
  const spawn = vi.fn(async (env?: Record<string, string>) =>
    env?.CODEX_HOME === "original" ? source.child : target.child,
  );
  const original = provider("selected", spawn);
  const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
  try {
    const outcome = original
      .resumeSession(handle, undefined, context())
      .catch((error: unknown) => error);
    await source.waitForRequest("initialize");
    await vi.advanceTimersByTimeAsync(93_000);
    expect(await outcome).toBeInstanceOf(Error);
    expect(spawn).toHaveBeenCalledTimes(2);
    await expect(original.resumeSession(handle, undefined, context())).rejects.toThrow(
      "still owned",
    );
    const replacementSpawn = vi.fn(async () => createFakeCodexAppServer().child);
    const replacement = provider("original", replacementSpawn);
    await expect(
      replacement.resumeSession(handle, undefined, context(), { purpose: "history" }),
    ).rejects.toThrow("still owned");
    expect(replacementSpawn).not.toHaveBeenCalled();
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    await Promise.all(pending);
    const freshContext = context();
    const session = await replacement.resumeSession(handle, undefined, freshContext);
    // A returned factory result still belongs to startup until host registration.
    await expect(replacement.resumeSession(handle, undefined, freshContext)).rejects.toThrow(
      "still owned",
    );
    owner.adopt(session, scope);
    await session.close();
  } finally {
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    owner.shutdown();
    await Promise.all(pending);
  }
});

test("a standalone factory exposes no failed result while cleanup lacks a retaining host", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const callbacks: Array<() => void> = [];
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    callbacks.push(callback);
  });
  const target = createFakeCodexAppServer({ "thread/resume": () => ({}) });
  const source = createFakeCodexAppServer({ initialize: () => new Promise(() => {}) });
  Object.assign(source.child, { pid: 424242 });
  const provider = new CodexAppServerAgentClient(
    createTestLogger(),
    { env: { CODEX_HOME: "selected" } },
    {
      resolveContinuation: async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
    },
  );
  const internals = provider as unknown as {
    resolveGoalsEnabled(): Promise<boolean>;
    resolveAutoReviewEnabled(): Promise<boolean>;
    spawnAppServer(env?: Record<string, string>): Promise<typeof target.child>;
  };
  internals.resolveGoalsEnabled = async () => false;
  internals.resolveAutoReviewEnabled = async () => false;
  internals.spawnAppServer = async (env) =>
    env?.CODEX_HOME === "original" ? source.child : target.child;
  let settled = false;
  const outcome = provider
    .resumeSession({
      sessionId: "source-thread",
      metadata: {
        cwd: "/approved",
        model: "gpt-5.4",
        thinkingOptionId: "medium",
        codexHomeKey: codexHomeKey("original"),
      },
    })
    .then(
      () => {
        settled = true;
        return null;
      },
      (error: unknown) => {
        settled = true;
        return error;
      },
    );
  try {
    await source.waitForRequest("initialize");
    await vi.advanceTimersByTimeAsync(100_000);
    expect(settled).toBe(false);
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    expect(await outcome).toBeInstanceOf(Error);
  } finally {
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    await outcome;
  }
});

test("unconfirmed auxiliary process cleanup rejects Stop and prevents a replacement writer", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const callbacks: Array<() => void> = [];
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    callbacks.push(callback);
  });
  const target = createFakeCodexAppServer({ "thread/resume": () => ({}) });
  const source = createFakeCodexAppServer({ initialize: () => new Promise(() => {}) });
  Object.assign(source.child, { pid: 424242 });
  const spawn = vi.fn(async (home?: string) => (home === "original" ? source.child : target.child));
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved", model: "gpt-5.4", thinkingOptionId: "medium" },
    { sessionId: "source-thread", metadata: { codexHomeKey: codexHomeKey("original") } },
    createTestLogger(),
    spawn,
    {
      codexHome: "selected",
      resolveContinuation: async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
    },
  );
  try {
    const outcome = session.connect().catch((error: unknown) => error);
    await source.waitForRequest("initialize");
    const stopped = expect(session.interrupt()).rejects.toThrow("cleanup is unconfirmed");
    await vi.advanceTimersByTimeAsync(3_000);
    await stopped;
    expect(await outcome).toBeInstanceOf(Error);
    await expect(session.connect()).rejects.toThrow("CODEX_ACCOUNT_RESUME_FAILED");
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(source.requests().some(({ method }) => method === "thread/read")).toBe(false);
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    await session.close();
    expect(dispatch).toHaveBeenCalledTimes(2);
  } finally {
    source.child.exitCode = 0;
    source.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    await session.close();
  }
});

function factoryProvider(
  home: string,
  spawn: (
    env?: Record<string, string>,
  ) => Promise<ReturnType<typeof createFakeCodexAppServer>["child"]>,
  logger = createTestLogger(),
  resolveContinuation = async () => ({ home: "original", path: "/approved/rollout.jsonl" }),
) {
  const provider = new CodexAppServerAgentClient(
    logger,
    { env: { CODEX_HOME: home } },
    { resolveContinuation },
  );
  const internals = provider as unknown as {
    resolveGoalsEnabled(): Promise<boolean>;
    resolveAutoReviewEnabled(): Promise<boolean>;
    spawnAppServer: typeof spawn;
  };
  internals.resolveGoalsEnabled = async () => false;
  internals.resolveAutoReviewEnabled = async () => false;
  internals.spawnAppServer = spawn;
  return provider;
}

const startupCases = [
  { purpose: "history", home: "selected", phase: "initialize" },
  { purpose: "history", home: "selected", phase: "thread/read" },
  { purpose: "history", home: "selected", phase: "pending-spawn" },
  { purpose: "interactive", home: "original", phase: "pending-spawn" },
] as const;

test.each(startupCases)(
  "$purpose $home $phase cancellation retains the real factory obligation",
  async ({ purpose, home, phase }) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    let releaseRequest!: (value: unknown) => void;
    const heldRequest = new Promise((resolve) => {
      releaseRequest = resolve;
    });
    const runtime = createFakeCodexAppServer(
      phase === "pending-spawn" ? {} : { [phase]: () => heldRequest },
    );
    Object.assign(runtime.child, { pid: 424242 });
    let releaseSpawn!: (child: typeof runtime.child) => void;
    let enteredSpawn!: () => void;
    const spawnEntered = new Promise<void>((resolve) => {
      enteredSpawn = resolve;
    });
    const delayedChild = new Promise<typeof runtime.child>((resolve) => {
      releaseSpawn = resolve;
    });
    const spawn = vi.fn(async () => {
      enteredSpawn();
      return phase === "pending-spawn" ? delayedChild : runtime.child;
    });
    const provider = factoryProvider(home, spawn);
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = {
      agentId: "agent",
      cwd: "/approved",
      owner: { kind: "device" as const, principalId: "owner" },
    };
    const handle = {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    };
    const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
    const outcome = provider
      .resumeSession(handle, undefined, context(), { purpose })
      .catch((error: unknown) => error);
    try {
      await spawnEntered;
      if (phase !== "pending-spawn") await runtime.waitForRequest(phase);
      owner.cancel(scope.agentId);
      await vi.advanceTimersByTimeAsync(10_000);
      // Neither purpose=history nor a new provider instance can bypass the lease.
      const replacementSpawn = vi.fn(async () => createFakeCodexAppServer().child);
      const replacement = factoryProvider("original", replacementSpawn);
      await expect(
        replacement.resumeSession(handle, undefined, context(), { purpose: "history" }),
      ).rejects.toThrow("still owned");
      expect(replacementSpawn).not.toHaveBeenCalled();
      expect(spawn).toHaveBeenCalledOnce();
      if (phase === "pending-spawn") {
        expect(dispatch).not.toHaveBeenCalled();
        releaseSpawn(runtime.child);
        await vi.advanceTimersByTimeAsync(1);
        expect(runtime.requests()).toEqual([]);
        await expect(replacement.resumeSession(handle, undefined, context())).rejects.toThrow(
          "still owned",
        );
      }
      expect(dispatch).toHaveBeenCalled();
      // Even a late read response cannot restore a canceled setup or start a turn.
      releaseRequest(phase === "initialize" ? {} : { thread: { turns: [] } });
      await vi.advanceTimersByTimeAsync(1);
      expect(runtime.requests().some(({ method }) => method === "turn/start")).toBe(false);
      runtime.child.exitCode = 0;
      runtime.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      expect(await outcome).toBeInstanceOf(Error);
      await Promise.all(pending);
      const next = await replacement.resumeSession(handle, undefined, context(), {
        purpose: "history",
      });
      owner.adopt(next, scope);
      await next.close();
      expect(replacementSpawn).toHaveBeenCalledOnce();
    } finally {
      releaseSpawn(runtime.child);
      releaseRequest({ thread: { turns: [] } });
      runtime.child.exitCode = 0;
      runtime.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      await outcome;
      await Promise.all(pending);
      runtime.child.stdout.end();
      runtime.child.stderr.end();
    }
  },
);

function privateSetupError(): Error {
  const cause = new Error("private-cause-token /private/cause");
  cause.stack = "private-cause-stack-token";
  const error = new Error("private-message-token /private/setup", { cause });
  error.stack = "private-stack-token";
  return error;
}

function expectPrivateDiagnosticsRedacted(value: unknown): void {
  const diagnostics = JSON.stringify(diagnosticFields(value));
  for (const marker of [
    "private-message-token",
    "private-cause-token",
    "private-stack-token",
    "private-cause-stack-token",
    "/private/",
  ])
    expect(diagnostics).not.toContain(marker);
}

test.each(["exit", "pipe", "spawn"])(
  "cross-home %s setup failures redact returned message, stack, cause and actual logger arguments",
  async (failure) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    const runtime = createFakeCodexAppServer({ initialize: () => new Promise(() => {}) });
    Object.assign(runtime.child, { pid: 424242 });
    const logger = createTestLogger();
    vi.spyOn(logger, "child").mockReturnValue(logger);
    const warn = vi.spyOn(logger, "warn");
    const logError = vi.spyOn(logger, "error");
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const provider = factoryProvider(
      "selected",
      async () => {
        if (failure === "spawn") throw privateSetupError();
        return runtime.child;
      },
      logger,
    );
    const outcome = provider
      .resumeSession(
        {
          sessionId: "source-thread",
          metadata: {
            cwd: scope.cwd,
            codexHomeKey: codexHomeKey("original"),
            model: "gpt-5.4",
            thinkingOptionId: "medium",
          },
        },
        undefined,
        { agentId: scope.agentId, startupCleanup: owner.launch(scope) },
      )
      .catch((error: unknown) => error);
    try {
      if (failure !== "spawn") {
        await runtime.waitForRequest("initialize");
        if (failure === "exit") {
          runtime.child.stderr.write("private-message-token /private/setup\n");
          runtime.child.exitCode = 1;
          runtime.child.emit("exit", 1, null);
        } else runtime.child.stdin.emit("error", privateSetupError());
      }
      await vi.advanceTimersByTimeAsync(6_000);
      const error = await outcome;
      expect(error).toMatchObject({
        message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
      });
      if (failure === "pipe") {
        expect(logError).toHaveBeenCalled();
        expect(warn).toHaveBeenCalled();
      }
      expectPrivateDiagnosticsRedacted({
        error,
        warnings: warn.mock.calls,
        errors: logError.mock.calls,
      });
    } finally {
      runtime.child.exitCode = 0;
      runtime.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      await outcome;
      await Promise.all(pending);
      runtime.child.stdout.end();
      runtime.child.stderr.end();
    }
  },
);

test.each([true, false])(
  "cross-home resolver failures are redacted with host ownership=%s before any spawn",
  async (hostOwned) => {
    const logger = createTestLogger();
    const warn = vi.spyOn(logger, "warn");
    const spawn = vi.fn(async () => createFakeCodexAppServer().child);
    const provider = factoryProvider("selected", spawn, logger, async () => {
      throw privateSetupError();
    });
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const error = await provider
      .resumeSession(
        {
          sessionId: "source-thread",
          metadata: {
            cwd: scope.cwd,
            codexHomeKey: codexHomeKey("original"),
            model: "gpt-5.4",
            thinkingOptionId: "medium",
          },
        },
        undefined,
        hostOwned ? { agentId: scope.agentId, startupCleanup: owner.launch(scope) } : undefined,
        { purpose: "history" },
      )
      .catch((failure: unknown) => failure);
    expect(error).toMatchObject({
      message: expect.stringContaining("CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE"),
    });
    expect(spawn).not.toHaveBeenCalled();
    expectPrivateDiagnosticsRedacted({ error, warnings: warn.mock.calls });
    owner.shutdown();
    await Promise.all(pending);
  },
);

test("startup-confirmed close retains a child after ordinary dispatch throws", async () => {
  vi.useFakeTimers();
  const child = createCodexAppServerChildProcess();
  Object.assign(child, { pid: 424242 });
  const callbacks: Array<() => void> = [];
  dispatch.mockImplementationOnce(() => {
    throw privateSetupError();
  });
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    callbacks.push(callback);
  });
  const client = new CodexAppServerClient(child, createTestLogger());
  let settled = false;
  const closing = client.disposeStartupConfirmed().then(() => {
    settled = true;
    return undefined;
  });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(settled).toBe(false);
  expect(dispatch.mock.calls.map(([, signal]) => signal)).toEqual([
    "SIGTERM",
    "SIGTERM",
    "SIGKILL",
  ]);
  child.exitCode = 0;
  child.emit("exit", 0, null);
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toBe(false);
  callbacks.forEach((callback) => callback());
  await closing;
  child.stdout.end();
  child.stderr.end();
});

test.each(["exit-first", "callbacks-first"])(
  "early cross-home factory cancellation remains bounded and owns %s cleanup",
  async (order) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    let finishInitialize!: (value: unknown) => void;
    const runtime = createFakeCodexAppServer({
      initialize: () =>
        new Promise((resolve) => {
          finishInitialize = resolve;
        }),
    });
    Object.assign(runtime.child, { pid: 424242 });
    const spawn = vi.fn(async () => runtime.child);
    const provider = factoryProvider("selected", spawn);
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const handle = {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    };
    const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
    let finishedAt: number | null = null;
    const outcome = provider.resumeSession(handle, undefined, context()).catch((error: unknown) => {
      finishedAt = Date.now();
      return error;
    });
    try {
      await runtime.waitForRequest("initialize");
      const canceledAt = Date.now();
      owner.cancel(scope.agentId);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(await outcome).toMatchObject({
        message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
      });
      expect(finishedAt! - canceledAt).toBeLessThanOrEqual(3_000);
      expect(dispatch.mock.calls.map(([, signal]) => signal)).toEqual(["SIGTERM", "SIGKILL"]);
      const replacementSpawn = vi.fn(async () => createFakeCodexAppServer().child);
      const replacement = factoryProvider("original", replacementSpawn);
      await expect(
        replacement.resumeSession(handle, undefined, context(), { purpose: "history" }),
      ).rejects.toThrow("still owned");
      if (order === "exit-first") {
        runtime.child.exitCode = 0;
        runtime.child.emit("exit", 0, null);
      } else callbacks.forEach((callback) => callback());
      await vi.advanceTimersByTimeAsync(1);
      await expect(replacement.resumeSession(handle, undefined, context())).rejects.toThrow(
        "still owned",
      );
      expect(replacementSpawn).not.toHaveBeenCalled();
      finishInitialize({});
      if (order === "exit-first") callbacks.forEach((callback) => callback());
      else {
        runtime.child.exitCode = 0;
        runtime.child.emit("exit", 0, null);
      }
      await Promise.all(pending);
      expect(runtime.requests().map(({ method }) => method)).toEqual(["initialize"]);
      const next = await replacement.resumeSession(handle, undefined, context(), {
        purpose: "history",
      });
      owner.adopt(next, scope);
      await next.close();
      expect(spawn).toHaveBeenCalledOnce();
    } finally {
      finishInitialize({});
      runtime.child.exitCode = 0;
      runtime.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      await outcome;
      await Promise.all(pending);
      runtime.child.stdout.end();
      runtime.child.stderr.end();
    }
  },
);

test.each(["pipe", "child"])(
  "deferred internal Amble MCP activation redacts %s errors until admission settles",
  async (failure) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    const target = createFakeCodexAppServer({ "thread/resume": () => new Promise(() => {}) });
    const source = createFakeCodexAppServer();
    Object.assign(target.child, { pid: 424242 });
    const logger = createTestLogger();
    vi.spyOn(logger, "child").mockReturnValue(logger);
    const warn = vi.spyOn(logger, "warn");
    const logError = vi.spyOn(logger, "error");
    const provider = factoryProvider(
      "selected",
      async (env) => (env?.CODEX_HOME === "original" ? source.child : target.child),
      logger,
    );
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const handle = {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    };
    const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
    const session = await provider.resumeSession(handle, internalMcpResumeOptions(), context());
    let activation: Promise<unknown> | null = null;
    try {
      // Returning a factory session has not activated its scoped native thread.
      expect(
        target
          .requests()
          .some(({ method }) =>
            ["thread/resume", "thread/fork", "turn/start", "goal/set"].includes(String(method)),
          ),
      ).toBe(false);
      activation = (session as CodexAppServerAgentSession)
        .activateAfterRegistration()
        .catch((error: unknown) => error);
      await target.waitForRequest("thread/resume");
      if (failure === "pipe") target.child.stdin.emit("error", privateSetupError());
      else target.child.emit("error", privateSetupError());
      // Match the host's unregistered-session quarantine; it still owns admission.
      owner.quarantine(session);
      await vi.advanceTimersByTimeAsync(3_000);
      const error = await activation;
      expect(error).toMatchObject({
        message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
      });
      expect(logError).toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
      expectPrivateDiagnosticsRedacted({
        error,
        warnings: warn.mock.calls,
        errors: logError.mock.calls,
      });
      expect(
        target
          .requests()
          .some(({ method }) => ["thread/fork", "turn/start", "goal/set"].includes(String(method))),
      ).toBe(false);
      await expect(provider.resumeSession(handle, undefined, context())).rejects.toThrow(
        "still owned",
      );
      target.child.exitCode = 0;
      target.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      await Promise.all(pending);
    } finally {
      target.child.exitCode = 0;
      target.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      if (activation) await activation;
      await Promise.all(pending);
      target.child.stdout.end();
      target.child.stderr.end();
    }
  },
);

test.each(["pipe", "child"])(
  "cross-home %s failure in the factory-to-activation gap keeps bounded cleanup and private diagnostics",
  async (failure) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    const target = createFakeCodexAppServer();
    const source = createFakeCodexAppServer();
    Object.assign(target.child, { pid: 424242 });
    const logger = createTestLogger();
    vi.spyOn(logger, "child").mockReturnValue(logger);
    let reportResumeFailure!: () => void;
    const resumeFailure = new Promise<void>((resolve) => {
      reportResumeFailure = resolve;
    });
    const warn = vi.spyOn(logger, "warn").mockImplementation((...args: unknown[]) => {
      if (args[1] === "Failed to resume persisted Codex thread") reportResumeFailure();
    });
    const logError = vi.spyOn(logger, "error");
    const provider = factoryProvider(
      "selected",
      async (env) => (env?.CODEX_HOME === "original" ? source.child : target.child),
      logger,
    );
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const handle = {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    };
    const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
    const session = await provider.resumeSession(handle, internalMcpResumeOptions(), context());
    let activation: Promise<unknown> | null = null;
    try {
      expect(target.requests().some(({ method }) => method === "thread/resume")).toBe(false);
      // This error precedes activateAfterRegistration: no new recovery can have
      // reinstalled protection yet. Pipe failure immediately selects disposal.
      if (failure === "pipe") target.child.stdin.emit("error", privateSetupError());
      else target.child.emit("error", privateSetupError());
      await vi.advanceTimersByTimeAsync(3_000);
      const activationStarted = Date.now();
      let finishedAt: number | null = null;
      activation = (session as CodexAppServerAgentSession)
        .activateAfterRegistration()
        .catch((error: unknown) => {
          finishedAt = Date.now();
          return error;
        });
      // Real filesystem fallback failure settles before advancing the fake
      // cleanup clock; no timing poll or private session mutation is needed.
      await resumeFailure;
      await vi.advanceTimersByTimeAsync(3_000);
      const error = await activation;
      expect(error).toMatchObject({
        message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
      });
      expect(finishedAt! - activationStarted).toBeLessThanOrEqual(3_000);
      expect(logError).toHaveBeenCalled();
      expectPrivateDiagnosticsRedacted({
        error,
        warnings: warn.mock.calls,
        errors: logError.mock.calls,
      });
      owner.quarantine(session);
      await expect(provider.resumeSession(handle, undefined, context())).rejects.toThrow(
        "still owned",
      );
      expect(
        target
          .requests()
          .some(({ method }) => ["thread/fork", "turn/start", "goal/set"].includes(String(method))),
      ).toBe(false);
      target.child.exitCode = 0;
      target.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      await Promise.all(pending);
    } finally {
      target.child.exitCode = 0;
      target.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      if (activation) await activation;
      await Promise.all(pending);
      target.child.stdout.end();
      target.child.stderr.end();
    }
  },
);

const diagnosticCases = (["collaborationMode/list", "skills/list", "child-read"] as const).flatMap(
  (method) => [
    { method, crossHome: true },
    { method, crossHome: false },
  ],
);

test.each(diagnosticCases)(
  "swallowed $method trace keeps captured cross-home policy=$crossHome and existing fallback",
  async ({ method, crossHome }) => {
    const rejected = () => ({
      __jsonRpcError: {
        code: -32600,
        message: "private-message-token /private/setup",
        data: { nested: { token: "private-cause-token" } },
      },
    });
    const rootHistory = {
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
    const target = createFakeCodexAppServer(
      method === "child-read"
        ? {
            "thread/read": (params) =>
              (params as { threadId: string }).threadId === "child" ? rejected() : rootHistory,
          }
        : { [method]: rejected },
    );
    const source = createFakeCodexAppServer({ "thread/read": rejected });
    const logger = createTestLogger();
    vi.spyOn(logger, "child").mockReturnValue(logger);
    const trace = vi.spyOn(logger, "trace");
    const provider = factoryProvider(
      crossHome ? "selected" : "original",
      async (env) => (env?.CODEX_HOME === "original" && crossHome ? source.child : target.child),
      logger,
    );
    const session = await provider.resumeSession({
      sessionId: "source-thread",
      metadata: {
        cwd: "/approved",
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    });
    try {
      // Same-home history is read when it is replayed; continued-account history at connect.
      if (method === "child-read") for await (const _event of session.streamHistory());
      const message = (() => {
        if (method === "child-read") return "Failed to load persisted Codex child history";
        if (method === "skills/list") return "provider.codex.metadata.skills_failed";
        return "provider.codex.metadata.collaboration_modes_failed";
      })();
      const failed = trace.mock.calls.filter((args) => args[1] === message);
      expect(failed.length).toBeGreaterThan(0);
      if (crossHome) {
        expectPrivateDiagnosticsRedacted({ traces: trace.mock.calls });
        const fields = failed[0]![0] as Record<string, unknown>;
        expect(fields[method === "child-read" ? "err" : "error"]).toMatchObject({
          rpcCode: -32600,
        });
      } else {
        const diagnostics = JSON.stringify(diagnosticFields(failed));
        expect(diagnostics).toContain("private-message-token");
        expect(diagnostics).toContain("private-cause-token");
      }
      expect(session.describePersistence()?.sessionId).toBe("source-thread");
      expect(
        target
          .requests()
          .some(({ method: request }) =>
            ["turn/start", "thread/fork", "goal/set"].includes(String(request)),
          ),
      ).toBe(false);
      target.assertNoErrors();
      source.assertNoErrors();
    } finally {
      await session.close();
      target.child.stdout.end();
      target.child.stderr.end();
    }
  },
);

test("successful deferred admission restores ordinary cleanup and diagnostics together", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const callbacks: Array<() => void> = [];
  dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
    callbacks.push(callback);
  });
  const target = createFakeCodexAppServer();
  const source = createFakeCodexAppServer();
  Object.assign(target.child, { pid: 424242 });
  const logger = createTestLogger();
  vi.spyOn(logger, "child").mockReturnValue(logger);
  const logError = vi.spyOn(logger, "error");
  const provider = factoryProvider(
    "selected",
    async (env) => (env?.CODEX_HOME === "original" ? source.child : target.child),
    logger,
  );
  const pending: Promise<void>[] = [];
  const owner = new StartupCleanupOwner((operation) => {
    pending.push(operation);
  });
  const scope = { agentId: "agent", cwd: "/approved" };
  const session = await provider.resumeSession(
    {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    },
    internalMcpResumeOptions(),
    { agentId: scope.agentId, startupCleanup: owner.launch(scope) },
  );
  try {
    await (session as CodexAppServerAgentSession).activateAfterRegistration();
    owner.adopt(session, scope);
    target.child.stdin.emit("error", privateSetupError());
    let closed = false;
    const closing = session.close().then(() => {
      closed = true;
      return undefined;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(closed).toBe(false);
    expect(dispatch.mock.calls.map(([, signal]) => signal)).toEqual(["SIGTERM"]);
    expect(JSON.stringify(diagnosticFields(logError.mock.calls))).toContain(
      "private-message-token",
    );
    target.child.exitCode = 0;
    target.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    await closing;
  } finally {
    target.child.exitCode = 0;
    target.child.emit("exit", 0, null);
    callbacks.forEach((callback) => callback());
    owner.shutdown();
    await session.close();
    await Promise.all(pending);
    target.child.stdout.end();
    target.child.stderr.end();
  }
});

test.each(["owner-cancel", "foreground-close"])(
  "direct %s before deferred activation is bounded without a prior native error",
  async (mode) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    const target = createFakeCodexAppServer();
    const source = createFakeCodexAppServer();
    Object.assign(target.child, { pid: 424242 });
    const provider = factoryProvider("selected", async (env) =>
      env?.CODEX_HOME === "original" ? source.child : target.child,
    );
    const pending: Promise<void>[] = [];
    let hostCloseSettled = false;
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
      void operation.then(() => {
        hostCloseSettled = true;
        return undefined;
      });
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const handle = {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
      },
    };
    const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
    const session = await provider.resumeSession(handle, internalMcpResumeOptions(), context());
    try {
      expect(target.requests().some(({ method }) => method === "thread/resume")).toBe(false);
      expect(dispatch).not.toHaveBeenCalled();
      const started = Date.now();
      if (mode === "owner-cancel") owner.cancel(scope.agentId);
      // Public foreground close must also select protection without a host callback first.
      let finishedAt: number | null = null;
      const closing = session.close().catch((error: unknown) => {
        finishedAt = Date.now();
        return error;
      });
      await vi.advanceTimersByTimeAsync(3_000);
      const error = await closing;
      expect(error).toMatchObject({ message: expect.stringContaining("cleanup is unconfirmed") });
      expect(finishedAt! - started).toBeLessThanOrEqual(3_000);
      owner.quarantine(session);
      expect(hostCloseSettled).toBe(false);
      expect(dispatch.mock.calls.map(([, signal]) => signal)).toEqual(["SIGTERM", "SIGKILL"]);
      await expect(provider.resumeSession(handle, undefined, context())).rejects.toThrow(
        "still owned",
      );
      if (mode === "owner-cancel") {
        target.child.exitCode = 0;
        target.child.emit("exit", 0, null);
      } else callbacks.forEach((callback) => callback());
      await vi.advanceTimersByTimeAsync(1);
      expect(hostCloseSettled).toBe(false);
      await expect(
        provider.resumeSession(handle, undefined, context(), { purpose: "history" }),
      ).rejects.toThrow("still owned");
      target.child.exitCode = 0;
      target.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      await Promise.all(pending);
      expect(hostCloseSettled).toBe(true);
      expect(
        target
          .requests()
          .some(({ method }) =>
            ["thread/resume", "thread/fork", "turn/start", "goal/set"].includes(String(method)),
          ),
      ).toBe(false);
    } finally {
      target.child.exitCode = 0;
      target.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      await Promise.all(pending);
      await session.close();
      target.child.stdout.end();
      target.child.stderr.end();
    }
  },
);

test.each(["deadline", "rpc", "cancel"])(
  "cross-home deferred fresh start keeps its remaining budget and safe %s failure",
  async (failure) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const callbacks: Array<() => void> = [];
    dispatch.mockImplementation((_pid, _signal, callback: () => void) => {
      callbacks.push(callback);
    });
    let finishInitialize!: (value: unknown) => void;
    let finishStart!: (value: unknown) => void;
    const initialize = new Promise((resolve) => {
      finishInitialize = resolve;
    });
    const start = new Promise((resolve) => {
      finishStart = resolve;
    });
    const runtime = createFakeCodexAppServer({
      initialize: () => initialize,
      "thread/start": () =>
        failure === "rpc"
          ? {
              __jsonRpcError: {
                code: -32600,
                message: "private-message-token /private/setup",
                data: { token: "private-cause-token" },
              },
            }
          : start,
    });
    Object.assign(runtime.child, { pid: 424242 });
    const logger = createTestLogger();
    vi.spyOn(logger, "child").mockReturnValue(logger);
    const warn = vi.spyOn(logger, "warn");
    const logError = vi.spyOn(logger, "error");
    const trace = vi.spyOn(logger, "trace");
    const spawn = vi.fn(async () => runtime.child);
    const provider = factoryProvider("selected", spawn, logger);
    const pending: Promise<void>[] = [];
    const owner = new StartupCleanupOwner((operation) => {
      pending.push(operation);
    });
    const scope = { agentId: "agent", cwd: "/approved" };
    const handle = {
      sessionId: "source-thread",
      metadata: {
        cwd: scope.cwd,
        codexHomeKey: codexHomeKey("original"),
        model: "gpt-5.4",
        thinkingOptionId: "medium",
        codexAccountContextPending: true,
        codexAccountHistory: [
          { item: { type: "user_message", text: "Keep the existing conversation." } },
        ],
      },
    };
    const original = structuredClone(handle);
    const context = () => ({ agentId: scope.agentId, startupCleanup: owner.launch(scope) });
    const started = Date.now();
    const factory = provider.resumeSession(handle, internalMcpResumeOptions(), context());
    let session: Awaited<typeof factory> | null = null;
    let activation: Promise<unknown> | null = null;
    try {
      await runtime.waitForRequest("initialize");
      await vi.advanceTimersByTimeAsync(60_000);
      finishInitialize({});
      session = await factory;
      expect(runtime.requests().some(({ method }) => method === "thread/start")).toBe(false);
      const activationStarted = Date.now();
      let settled = false;
      activation = (session as CodexAppServerAgentSession)
        .activateAfterRegistration()
        .catch((error: unknown) => {
          settled = true;
          return error;
        });
      await runtime.waitForRequest("thread/start");
      if (failure === "deadline") {
        await vi.advanceTimersByTimeAsync(29_999);
        expect(settled).toBe(false);
        await vi.advanceTimersByTimeAsync(3_001);
        expect(Date.now() - started).toBeLessThanOrEqual(93_000);
      } else {
        if (failure === "cancel") owner.cancel(scope.agentId);
        await vi.advanceTimersByTimeAsync(3_000);
        expect(Date.now() - activationStarted).toBeLessThanOrEqual(3_000);
      }
      const error = await activation;
      expect(error).toMatchObject({
        message: expect.stringContaining("CODEX_ACCOUNT_RESUME_FAILED"),
      });
      expectPrivateDiagnosticsRedacted({
        error,
        warnings: warn.mock.calls,
        errors: logError.mock.calls,
        traces: trace.mock.calls,
      });
      owner.quarantine(session);
      await expect(provider.resumeSession(handle, undefined, context())).rejects.toThrow(
        "still owned",
      );
      finishStart({ thread: { id: "late-unadmitted-thread" } });
      await vi.advanceTimersByTimeAsync(1);
      expect(session.describePersistence()?.sessionId).not.toBe("late-unadmitted-thread");
      expect(() => owner.adopt(session!, scope)).toThrow("still owned");
      expect(handle).toEqual(original);
      expect(runtime.requests().filter(({ method }) => method === "thread/start")).toHaveLength(1);
      expect(
        runtime
          .requests()
          .some(({ method }) => ["turn/start", "thread/fork", "goal/set"].includes(String(method))),
      ).toBe(false);
      runtime.child.exitCode = 0;
      runtime.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      await Promise.all(pending);
      expect(spawn).toHaveBeenCalledOnce();
    } finally {
      finishInitialize({});
      finishStart({ thread: { id: "late-unadmitted-thread" } });
      runtime.child.exitCode = 0;
      runtime.child.emit("exit", 0, null);
      callbacks.forEach((callback) => callback());
      owner.shutdown();
      if (activation) await activation;
      if (session) await session.close();
      await Promise.all(pending);
      runtime.child.stdout.end();
      runtime.child.stderr.end();
    }
  },
);
