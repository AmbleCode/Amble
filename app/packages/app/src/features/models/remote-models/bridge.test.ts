import { describe, expect, test, vi } from "vitest";
import { mountRemoteModelBridge } from "./bridge";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";

interface Observer {
  update(message: SessionOutboundMessage): void;
}
type StatusListener = (state: { status: string }) => void;

function observation() {
  const observers = new Set<Observer>();
  return {
    ready: Promise.resolve({ subscriptionId: "sub" }),
    subscribe: (observer: Observer) => {
      observers.add(observer);
      return () => observers.delete(observer);
    },
    update: (message: SessionOutboundMessage) => {
      for (const observer of observers) observer.update(message);
    },
    release: vi.fn(async () => {}),
  };
}
function setup(
  supported = true,
  initialCanHostRoutes = true,
  saved = [{ sourceServerId: "source", provider: "opencode", model: "deepseek" }],
  initialSources = ["opencode"],
) {
  const route = observation(),
    job = observation();
  const sourceListeners = new Set<StatusListener>(),
    targetListeners = new Set<StatusListener>();
  let sourceStatus = "connected";
  let canHostRoutes = initialCanHostRoutes;
  let sourceProviders = initialSources;
  const sourceChanges = new Set<(message: { payload: { status: string } }) => void>();
  const bridgeListeners = new Set<() => void>();
  let sourceSignal: AbortSignal | undefined;
  let routeSignal: AbortSignal | undefined;
  const failures = vi.fn();
  const source = {
    on: vi.fn((_type: string, handler: (message: { payload: { status: string } }) => void) => {
      sourceChanges.add(handler);
      return () => sourceChanges.delete(handler);
    }),
    getConnectionState: () => ({ status: sourceStatus }),
    subscribeConnectionStatus: (fn: StatusListener) => {
      sourceListeners.add(fn);
      return () => sourceListeners.delete(fn);
    },
    remoteModels: {
      getSelections: vi.fn(async () => ({ selections: [], sourceProviders })),
      complete: vi.fn((_input, options) => {
        sourceSignal = options.signal;
        return job;
      }),
    },
  };
  const target = {
    getConnectionState: () => ({ status: "connected" }),
    subscribeConnectionStatus: (fn: StatusListener) => {
      targetListeners.add(fn);
      return () => targetListeners.delete(fn);
    },
    on: vi.fn(
      (_type: string, _handler: (message: { payload: { status: string } }) => void) => () => {},
    ),
    remoteModels: {
      getSelections: vi.fn(async () => ({
        selections: saved,
      })),
      register: vi.fn((_input, options) => {
        routeSignal = options.signal;
        return route;
      }),
      reply: vi.fn(),
    },
  };
  const dispose = mountRemoteModelBridge({
    serverId: "target",
    client: target as never,
    supported: () => supported,
    canHostRoutes: () => canHostRoutes,
    onSourceFailure: failures,
    getClient: () => source as never,
    subscribe: (listener) => {
      bridgeListeners.add(listener);
      return () => bridgeListeners.delete(listener);
    },
  });
  const execute = (provider = "opencode") =>
    route.update({
      type: "remote.models.execute",
      payload: {
        subscriptionId: "sub",
        completionId: "work",
        model: { sourceServerId: "source", provider, model: "deepseek" },
        input: { messages: [{ role: "user", content: "change code" }] },
      },
    });
  return {
    target,
    source,
    route,
    job,
    dispose,
    execute,
    sourceSignal: () => sourceSignal,
    routeSignal: () => routeSignal,
    failures,
    sourceConfig: (next: string[], status = "daemon_config_changed") => {
      sourceProviders = next;
      // oxlint-disable-next-line unicorn/no-useless-spread -- Callbacks can subscribe during this event; dispatch a snapshot.
      for (const handler of [...sourceChanges]) handler({ payload: { status } });
    },
    setCanHostRoutes: (allowed: boolean) => {
      canHostRoutes = allowed;
      for (const listener of bridgeListeners) listener();
    },
    disconnect: () => {
      sourceStatus = "disconnected";
      for (const fn of sourceListeners) fn({ status: sourceStatus });
    },
  };
}
const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test("source permission narrowing refreshes live routes without interrupting unchanged admitted work", async () => {
  const saved = [
    { sourceServerId: "source", provider: "personal", model: "deepseek" },
    { sourceServerId: "source", provider: "opencode", model: "deepseek" },
  ];
  const f = setup(true, true, saved, ["personal", "opencode"]);
  try {
    await tick();
    const originalSignal = f.routeSignal();
    f.execute();
    const pendingSignal = f.sourceSignal();
    f.sourceConfig(["personal", "opencode"], "server_info");
    await tick();
    expect(f.target.remoteModels.register).toHaveBeenCalledOnce();
    expect(originalSignal?.aborted).toBe(false);
    expect(pendingSignal?.aborted).toBe(false);
    f.sourceConfig(["opencode"], "server_info");
    await vi.waitFor(() => expect(f.target.remoteModels.register).toHaveBeenCalledTimes(2));
    expect(originalSignal?.aborted).toBe(true);
    expect(pendingSignal?.aborted).toBe(true);
    expect(f.target.remoteModels.register.mock.calls.at(-1)?.[0]).toEqual({
      sourceServerId: "source",
      models: [{ provider: "opencode", model: "deepseek" }],
    });
    expect(saved.map((ref) => ref.provider)).toEqual(["personal", "opencode"]);
  } finally {
    f.dispose();
  }
});

describe("paired-client remote inference bridge", () => {
  test("mixed saved selections register only source-authorized providers without deleting saved choices", async () => {
    const saved = [
      { sourceServerId: "source", provider: "opaque-code-plan", model: "private-model" },
      { sourceServerId: "source", provider: "opencode", model: "deepseek" },
    ];
    const before = JSON.stringify(saved);
    const s = setup(true, true, saved);
    await tick();
    expect(s.source.remoteModels.getSelections).toHaveBeenCalledOnce();
    expect(s.target.remoteModels.register).toHaveBeenCalledWith(
      { sourceServerId: "source", models: [{ provider: "opencode", model: "deepseek" }] },
      expect.anything(),
    );
    expect(JSON.stringify(saved)).toBe(before);
    s.dispose();
  });
  test("denied source catalogs never create a route, even with a saved selection", async () => {
    const s = setup(true, true, undefined, []);
    await tick();
    expect(s.target.remoteModels.register).not.toHaveBeenCalled();
    expect(s.source.remoteModels.complete).not.toHaveBeenCalled();
    s.dispose();
  });
  test("source configuration refresh retires old admissions and preserves only currently shared models", async () => {
    const saved = [
      { sourceServerId: "source", provider: "retired-account", model: "private" },
      { sourceServerId: "source", provider: "opencode", model: "deepseek" },
    ];
    const s = setup(true, true, saved, ["retired-account", "opencode"]);
    await tick();
    const previous = s.routeSignal();
    s.sourceConfig(["opencode"]);
    await vi.waitFor(() => expect(previous?.aborted).toBe(true));
    await tick();
    expect(s.target.remoteModels.register).toHaveBeenLastCalledWith(
      { sourceServerId: "source", models: [{ provider: "opencode", model: "deepseek" }] },
      expect.anything(),
    );
    s.sourceConfig([]);
    await vi.waitFor(() => expect(s.routeSignal()?.aborted).toBe(true));
    expect(s.target.remoteModels.register).toHaveBeenCalledTimes(2);
    s.dispose();
  });
  test("late source authority cannot register after disconnection", async () => {
    const s = setup();
    let finish!: (value: { selections: never[]; sourceProviders: string[] }) => void;
    s.source.remoteModels.getSelections.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await tick();
    s.disconnect();
    finish({ selections: [], sourceProviders: ["opencode"] });
    await tick();
    expect(s.target.remoteModels.register).not.toHaveBeenCalled();
    s.dispose();
  });
  test("configuration pushes reload saved selections and keep routes whose models are unchanged", async () => {
    const s = setup();
    await tick();
    const previousSignal = s.routeSignal();
    const [type, handler] = s.target.on.mock.calls[0] as unknown as [
      string,
      (message: { payload: { status: string } }) => void,
    ];
    expect(type).toBe("status");
    handler({ payload: { status: "other" } });
    expect(previousSignal?.aborted).toBe(false);
    handler({ payload: { status: "daemon_config_changed" } });
    handler({ payload: { status: "daemon_config_changed" } });
    await tick();
    await tick();
    // A burst shares one in-flight read plus one trailing read; the route is not rebuilt.
    expect(s.target.remoteModels.getSelections.mock.calls.length).toBeLessThanOrEqual(3);
    expect(s.target.remoteModels.getSelections.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(previousSignal?.aborted).toBe(false);
    expect(s.target.remoteModels.register).toHaveBeenCalledOnce();
    s.dispose();
  });
  test("a failed reload after a config change is retried instead of leaving selections stale", async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      await vi.advanceTimersByTimeAsync(10);
      const handler = s.target.on.mock.calls[0][1] as unknown as (message: {
        payload: { status: string };
      }) => void;
      s.target.remoteModels.getSelections.mockRejectedValueOnce(new Error("relay"));
      const before = s.target.remoteModels.getSelections.mock.calls.length;
      handler({ payload: { status: "daemon_config_changed" } });
      await vi.advanceTimersByTimeAsync(5_000);
      expect(s.target.remoteModels.getSelections.mock.calls.length).toBeGreaterThanOrEqual(
        before + 2,
      );
      s.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
  test("old hosts receive no new protocol calls", async () => {
    const s = setup(false);
    await tick();
    expect(s.target.remoteModels.getSelections).not.toHaveBeenCalled();
    s.dispose();
  });
  test("a host without route authority never loads or registers execution routes", async () => {
    const s = setup(true, false);
    await tick();
    expect(s.target.remoteModels.getSelections).not.toHaveBeenCalled();
    expect(s.target.remoteModels.register).not.toHaveBeenCalled();
    s.dispose();
  });
  test("losing route authority tears down active routes and reloads when restored", async () => {
    const s = setup();
    await tick();
    expect(s.target.remoteModels.register).toHaveBeenCalledTimes(1);
    const previousSignal = s.routeSignal();
    s.setCanHostRoutes(false);
    expect(previousSignal?.aborted).toBe(true);
    s.setCanHostRoutes(true);
    await tick();
    expect(s.target.remoteModels.getSelections).toHaveBeenCalledTimes(2);
    expect(s.target.remoteModels.register).toHaveBeenCalledTimes(2);
    s.dispose();
  });
  test("forwards only selected model and returns a bounded protocol result", async () => {
    const s = setup();
    await tick();
    s.execute();
    expect(s.source.remoteModels.complete).toHaveBeenCalledWith(
      {
        provider: "opencode",
        model: "deepseek",
        input: { messages: [{ role: "user", content: "change code" }] },
      },
      expect.anything(),
    );
    s.job.update({
      type: "remote.models.completed",
      payload: { subscriptionId: "sub", result: { value: { text: "done" } } },
    });
    expect(s.target.remoteModels.reply).toHaveBeenCalledWith({
      subscriptionId: "sub",
      requestId: "work",
      result: { value: { text: "done" } },
    });
    expect(s.failures).toHaveBeenCalledWith("source", null);
    expect(s.sourceSignal()?.aborted).toBe(true);
    s.dispose();
  });
  test("forwards the provider message and request diagnostic to the execution host and card", async () => {
    const s = setup();
    await tick();
    s.execute();
    const failure = {
      message: "You've hit your limit · resets 4am",
      diagnostic: "HTTP 429\nrate_limit",
    };
    s.job.update({
      type: "remote.models.completed",
      payload: { subscriptionId: "sub", result: { error: "REMOTE_MODEL_FAILED" }, failure },
    });
    expect(s.target.remoteModels.reply).toHaveBeenCalledWith({
      subscriptionId: "sub",
      requestId: "work",
      result: { error: "REMOTE_MODEL_FAILED" },
      failure,
    });
    expect(s.failures).toHaveBeenCalledWith("source", "REMOTE_MODEL_FAILED", failure);
    s.dispose();
  });

  test("reports a lender's daily limit code for the borrower card", async () => {
    const s = setup();
    await tick();
    s.execute();
    s.job.update({
      type: "remote.models.completed",
      payload: { subscriptionId: "sub", result: { error: "REMOTE_MODEL_LIMIT_REACHED" } },
    });
    expect(s.failures).toHaveBeenCalledWith("source", "REMOTE_MODEL_LIMIT_REACHED");
    expect(s.target.remoteModels.reply).toHaveBeenCalledWith(
      expect.objectContaining({ result: { error: "REMOTE_MODEL_LIMIT_REACHED" } }),
    );
    s.dispose();
  });
  test("rejects unselected provider before dispatch", async () => {
    const s = setup();
    await tick();
    s.execute("other");
    expect(s.source.remoteModels.complete).not.toHaveBeenCalled();
    expect(s.target.remoteModels.reply).toHaveBeenCalledWith(
      expect.objectContaining({ result: { error: "REMOTE_MODEL_DENIED" } }),
    );
    s.dispose();
  });
  test("source disconnect cancels route and job; late results are dropped", async () => {
    const s = setup();
    await tick();
    s.execute();
    s.disconnect();
    expect(s.sourceSignal()?.aborted).toBe(true);
    expect(s.routeSignal()?.aborted).toBe(true);
    s.job.update({
      type: "remote.models.completed",
      payload: { subscriptionId: "sub", result: { value: { text: "late" } } },
    });
    expect(s.target.remoteModels.reply).not.toHaveBeenCalled();
    s.dispose();
  });
  test("execution-host cancellation stops only the matching source job", async () => {
    const s = setup();
    await tick();
    s.execute();
    s.route.update({
      type: "remote.models.cancel",
      payload: { subscriptionId: "sub", completionId: "work" },
    });
    expect(s.sourceSignal()?.aborted).toBe(true);
    expect(s.routeSignal()?.aborted).toBe(false);
    s.dispose();
  });
  test("unmount cancels both subscriptions without forwarding late output", async () => {
    const s = setup();
    await tick();
    s.execute();
    s.dispose();
    expect(s.sourceSignal()?.aborted).toBe(true);
    expect(s.routeSignal()?.aborted).toBe(true);
    s.job.update({
      type: "remote.models.completed",
      payload: { subscriptionId: "sub", result: { value: { text: "late" } } },
    });
    expect(s.target.remoteModels.reply).not.toHaveBeenCalled();
  });
});

describe("retry pressure from host-store churn", () => {
  const storeChanges = (s: ReturnType<typeof setup>, count: number) => {
    for (let index = 0; index < count; index += 1) s.setCanHostRoutes(true);
  };

  test("a rejected selections load is retried on a backoff, not on every store change", async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      await vi.advanceTimersByTimeAsync(0);
      s.target.remoteModels.getSelections.mockRejectedValue(new Error("denied"));
      // Lose and regain route authority to force a reload that now fails.
      s.setCanHostRoutes(false);
      s.setCanHostRoutes(true);
      await vi.advanceTimersByTimeAsync(0);
      const calls = () => s.target.remoteModels.getSelections.mock.calls.length;
      const baseline = calls();
      storeChanges(s, 200);
      await vi.advanceTimersByTimeAsync(999);
      expect(calls()).toBe(baseline);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls()).toBe(baseline + 1);
      storeChanges(s, 200);
      await vi.advanceTimersByTimeAsync(1_999);
      expect(calls()).toBe(baseline + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls()).toBe(baseline + 2);
      s.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a source whose admission check keeps failing is not reconnected on every store change", async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      s.source.remoteModels.getSelections.mockRejectedValue(new Error("denied"));
      await vi.advanceTimersByTimeAsync(0);
      const initial = s.source.remoteModels.getSelections.mock.calls.length;
      expect(initial).toBe(1);
      storeChanges(s, 200);
      await vi.advanceTimersByTimeAsync(999);
      expect(s.source.remoteModels.getSelections).toHaveBeenCalledTimes(initial);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.source.remoteModels.getSelections).toHaveBeenCalledTimes(initial + 1);
      s.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a recovered load clears its backoff", async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      await vi.advanceTimersByTimeAsync(0);
      expect(s.target.remoteModels.register).toHaveBeenCalledTimes(1);
      s.target.remoteModels.getSelections.mockRejectedValueOnce(new Error("denied"));
      s.setCanHostRoutes(false);
      s.setCanHostRoutes(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(s.target.remoteModels.register).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(s.target.remoteModels.register).toHaveBeenCalledTimes(2);
      // The success cleared the backoff: the next reload is immediate.
      s.setCanHostRoutes(false);
      s.setCanHostRoutes(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(s.target.remoteModels.register).toHaveBeenCalledTimes(3);
      s.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
