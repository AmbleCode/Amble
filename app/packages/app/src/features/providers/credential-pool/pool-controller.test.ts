import { describe, expect, it, vi } from "vitest";
import { createPoolController, type PoolPayload } from "./pool-controller";

function payload(overrides: Partial<PoolPayload> = {}): PoolPayload {
  return {
    requestId: "r",
    entries: [],
    strategies: {},
    adoptExternalLogins: false,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("createPoolController", () => {
  it("loads the snapshot", async () => {
    const providerPool = vi.fn().mockResolvedValue(payload({ adoptExternalLogins: true }));
    const controller = createPoolController({ client: { providerPool } });
    await controller.load();
    expect(providerPool).toHaveBeenCalledWith({ operation: "list" });
    expect(controller.getState().load).toBe("ready");
    expect(controller.getState().snapshot?.adoptExternalLogins).toBe(true);
  });

  it("reports a load error and can retry", async () => {
    const providerPool = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(payload());
    const controller = createPoolController({ client: { providerPool } });
    await controller.load();
    expect(controller.getState()).toMatchObject({ load: "error", loadError: "boom" });
    await controller.load();
    expect(controller.getState().load).toBe("ready");
  });

  it("adopts the response snapshot without a second list", async () => {
    const providerPool = vi
      .fn()
      .mockResolvedValue(payload({ strategies: { anthropic: "round_robin" } }));
    const controller = createPoolController({ client: { providerPool } });
    const result = await controller.run({
      operation: "set-strategy",
      provider: "anthropic",
      strategy: "round_robin",
    });
    expect(result.ok).toBe(true);
    expect(providerPool).toHaveBeenCalledTimes(1);
    expect(controller.getState().snapshot?.strategies).toEqual({ anthropic: "round_robin" });
    expect(controller.getState().pending).toBe(false);
  });

  it("refuses a second tracked request while one is pending", async () => {
    const gate = deferred<PoolPayload>();
    const providerPool = vi.fn().mockReturnValue(gate.promise);
    const controller = createPoolController({ client: { providerPool } });
    const first = controller.run({ operation: "set-adopt", enabled: true });
    const second = await controller.run({ operation: "set-adopt", enabled: false });
    expect(second).toMatchObject({ ok: false, busy: true });
    expect(providerPool).toHaveBeenCalledTimes(1);
    gate.resolve(payload());
    await first;
    expect(controller.getState().pending).toBe(false);
  });

  it("returns an error and clears pending when the request throws", async () => {
    const providerPool = vi.fn().mockRejectedValue(new Error("offline"));
    const controller = createPoolController({ client: { providerPool } });
    expect(await controller.run({ operation: "list" })).toEqual({ ok: false, error: "offline" });
    expect(controller.getState().pending).toBe(false);
  });

  it("ignores a late response after close", async () => {
    const gate = deferred<PoolPayload>();
    const controller = createPoolController({
      client: { providerPool: vi.fn().mockReturnValue(gate.promise) },
    });
    const listener = vi.fn();
    controller.subscribe(listener);
    const loading = controller.load();
    controller.close();
    gate.resolve(payload({ adoptExternalLogins: true }));
    await loading;
    expect(controller.getState().snapshot).toBeNull();
  });

  it("reads again when a reload is asked for during a load", async () => {
    const gate = deferred<PoolPayload>();
    const providerPool = vi
      .fn()
      .mockReturnValueOnce(gate.promise)
      .mockResolvedValueOnce(payload({ adoptExternalLogins: true }));
    const controller = createPoolController({ client: { providerPool } });
    const first = controller.load();
    await controller.load();
    expect(providerPool).toHaveBeenCalledTimes(1);
    gate.resolve(payload());
    await first;
    expect(providerPool).toHaveBeenCalledTimes(2);
    expect(controller.getState().snapshot?.adoptExternalLogins).toBe(true);
  });

  it("untracked requests skip the single-flight guard", async () => {
    const gate = deferred<PoolPayload>();
    const providerPool = vi
      .fn()
      .mockReturnValueOnce(gate.promise)
      .mockResolvedValueOnce(payload({ loginStatus: "pending" }));
    const controller = createPoolController({ client: { providerPool } });
    const tracked = controller.run({ operation: "list" });
    const poll = await controller.run({ operation: "login-finish", flowId: "f" }, { track: false });
    expect(poll.ok).toBe(true);
    gate.resolve(payload());
    await tracked;
  });
});
