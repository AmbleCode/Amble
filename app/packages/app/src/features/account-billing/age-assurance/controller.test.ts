import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgeAssuranceController } from "./controller";
import { parseAgeAccessState, permitsAgeAccess, type AgeAssuranceBridge } from "./contracts";

function deferred() {
  let resolve!: (value: { status: string }) => void;
  const promise = new Promise<{ status: string }>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("regional age assurance authority", () => {
  it.each(["ready", "not-required", "unsupported-os"])(
    "allows only an explicit native %s result",
    (state) => {
      expect(permitsAgeAccess(parseAgeAccessState({ status: state }))).toBe(true);
    },
  );

  it.each([
    "checking",
    "pending",
    "denied",
    "verification-required",
    "parental-consent-required",
    "adult-acknowledgement-required",
    "unavailable",
    "approved",
    null,
    {},
  ])("refuses incomplete or untrusted access %j", (value) => {
    expect(
      permitsAgeAccess(parseAgeAccessState(typeof value === "string" ? { status: value } : value)),
    ).toBe(false);
  });

  it("deduplicates checks and blocks until native authority answers", async () => {
    const result = deferred();
    const checkAccess = vi.fn(() => result.promise);
    const owner = createAgeAssuranceController({ checkAccess, requestConsent: checkAccess });
    const first = owner.refresh();
    expect(owner.refresh()).toBe(first);
    expect(owner.getSnapshot()).toBe("checking");
    await Promise.resolve();
    expect(checkAccess).toHaveBeenCalledTimes(1);
    result.resolve({ status: "not-required" });
    await first;
    expect(owner.getSnapshot()).toBe("not-required");
    owner.dispose();
  });

  it("does not turn sending a parental request into approval", async () => {
    const owner = createAgeAssuranceController({
      checkAccess: async () => ({ status: "parental-consent-required" }),
      requestConsent: async () => ({ status: "pending" }),
    });
    await owner.refresh();
    await owner.requestConsent();
    expect(owner.getSnapshot()).toBe("pending");
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    owner.dispose();
  });

  it("requires a fresh authoritative check after response notifications", async () => {
    let notify!: () => void;
    const checkAccess = vi.fn().mockResolvedValue({ status: "denied" });
    const remove = vi.fn();
    const bridge: AgeAssuranceBridge = {
      checkAccess,
      requestConsent: checkAccess,
      subscribe: (callback) => {
        notify = callback;
        return remove;
      },
    };
    const owner = createAgeAssuranceController(bridge);
    expect(bridge.subscribe).toBeDefined();
    owner.start();
    await owner.refresh();
    notify();
    await owner.refresh();
    expect(owner.getSnapshot()).toBe("denied");
    expect(checkAccess).toHaveBeenCalledTimes(2);
    owner.dispose();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("retires pre-background success without clearing the fresh check", async () => {
    const old = deferred();
    const current = deferred();
    const checkAccess = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const owner = createAgeAssuranceController({ checkAccess, requestConsent: checkAccess });
    const first = owner.refresh();
    await Promise.resolve();
    owner.suspend();
    const second = owner.refresh();
    await Promise.resolve();
    old.resolve({ status: "ready" });
    await first;
    expect(owner.getSnapshot()).toBe("checking");
    expect(owner.refresh()).toBe(second);
    current.resolve({ status: "pending" });
    await second;
    expect(owner.getSnapshot()).toBe("pending");
    owner.dispose();
  });

  it("fails closed without publishing provider errors", async () => {
    const owner = createAgeAssuranceController({
      checkAccess: async () => {
        throw new Error("private Apple account detail");
      },
      requestConsent: async () => ({ status: "ready" }),
    });
    await owner.refresh();
    expect(owner.getSnapshot()).toBe("unavailable");
    owner.dispose();
  });

  it("supports React strict-mode cleanup/restart and drops disposed responses", async () => {
    const response = deferred();
    const owner = createAgeAssuranceController({
      checkAccess: async () => ({ status: "not-required" }),
      requestConsent: () => response.promise,
    });
    owner.start();
    owner.dispose();
    owner.start();
    await owner.refresh();
    expect(owner.getSnapshot()).toBe("not-required");
    const request = owner.requestConsent();
    owner.dispose();
    response.resolve({ status: "ready" });
    await request;
    expect(owner.getSnapshot()).toBe("checking");
  });
});

describe("bounded passive checks", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fails closed as unavailable after the default ten-second wait", async () => {
    const response = deferred();
    const checkAccess = vi.fn(() => response.promise);
    const owner = createAgeAssuranceController({ checkAccess, requestConsent: checkAccess });
    const check = owner.refresh();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(owner.getSnapshot()).toBe("checking");
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(owner.getSnapshot()).toBe("unavailable");
    await check;
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    owner.dispose();
  });

  it.each(["ready", "not-required", "unsupported-os"])(
    "ignores late native %s after timeout without granting access",
    async (status) => {
      const response = deferred();
      const checkAccess = vi.fn(() => response.promise);
      const owner = createAgeAssuranceController(
        { checkAccess, requestConsent: checkAccess },
        { checkTimeoutMs: 100 },
      );
      const check = owner.refresh();
      await vi.advanceTimersByTimeAsync(100);
      expect(owner.getSnapshot()).toBe("unavailable");
      response.resolve({ status });
      await check;
      await vi.advanceTimersByTimeAsync(0);
      expect(owner.getSnapshot()).toBe("unavailable");
      expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
      owner.dispose();
    },
  );

  it("retries with a fresh timer and only accepts the new check's result", async () => {
    const old = deferred();
    const fresh = deferred();
    const checkAccess = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const owner = createAgeAssuranceController(
      { checkAccess, requestConsent: checkAccess },
      { checkTimeoutMs: 100 },
    );
    const first = owner.refresh();
    await vi.advanceTimersByTimeAsync(100);
    await first;
    const retry = owner.refresh();
    expect(owner.getSnapshot()).toBe("checking");
    expect(owner.refresh()).toBe(retry);
    old.resolve({ status: "ready" });
    await vi.advanceTimersByTimeAsync(99);
    expect(checkAccess).toHaveBeenCalledTimes(2);
    expect(owner.getSnapshot()).toBe("checking");
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    fresh.resolve({ status: "ready" });
    await retry;
    expect(owner.getSnapshot()).toBe("ready");
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(owner.getSnapshot()).toBe("ready");
    owner.dispose();
  });

  it("gives each unsuccessful retry its own complete timeout window", async () => {
    const checkAccess = vi.fn(() => deferred().promise);
    const owner = createAgeAssuranceController(
      { checkAccess, requestConsent: checkAccess },
      { checkTimeoutMs: 100 },
    );
    const first = owner.refresh();
    await vi.advanceTimersByTimeAsync(100);
    await first;
    const retry = owner.refresh();
    await vi.advanceTimersByTimeAsync(99);
    expect(owner.getSnapshot()).toBe("checking");
    await vi.advanceTimersByTimeAsync(1);
    await retry;
    expect(owner.getSnapshot()).toBe("unavailable");
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    expect(checkAccess).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    owner.dispose();
  });

  it("clears a pending timer on dispose and permits a strict-mode restart", async () => {
    const old = deferred();
    const checkAccess = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue({ status: "denied" });
    const owner = createAgeAssuranceController(
      { checkAccess, requestConsent: checkAccess },
      { checkTimeoutMs: 100 },
    );
    owner.start();
    const check = owner.refresh();
    const listener = vi.fn();
    owner.subscribe(listener);
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);
    owner.dispose();
    expect(vi.getTimerCount()).toBe(0);
    await check;
    await vi.advanceTimersByTimeAsync(100);
    expect(listener).not.toHaveBeenCalled();
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    owner.start();
    await owner.refresh();
    old.resolve({ status: "ready" });
    await vi.advanceTimersByTimeAsync(0);
    expect(owner.getSnapshot()).toBe("denied");
    expect(vi.getTimerCount()).toBe(0);
    owner.dispose();
  });

  it("clears suspended timers without starting a queued notification recheck", async () => {
    let notify!: () => void;
    const old = deferred();
    const checkAccess = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue({ status: "pending" });
    const owner = createAgeAssuranceController(
      {
        checkAccess,
        requestConsent: checkAccess,
        subscribe: (listener) => {
          notify = listener;
          return vi.fn();
        },
      },
      { checkTimeoutMs: 100 },
    );
    owner.start();
    const check = owner.refresh();
    await vi.advanceTimersByTimeAsync(0);
    notify();
    owner.suspend();
    await check;
    await vi.advanceTimersByTimeAsync(100);
    expect(vi.getTimerCount()).toBe(0);
    expect(checkAccess).toHaveBeenCalledTimes(1);
    old.resolve({ status: "ready" });
    await vi.advanceTimersByTimeAsync(0);
    expect(owner.getSnapshot()).toBe("checking");
    await owner.refresh();
    expect(owner.getSnapshot()).toBe("pending");
    owner.dispose();
  });

  it("does not time out explicit Apple consent interactions", async () => {
    const consent = deferred();
    const owner = createAgeAssuranceController({
      checkAccess: async () => ({ status: "parental-consent-required" }),
      requestConsent: () => consent.promise,
    });
    await owner.refresh();
    expect(vi.getTimerCount()).toBe(0);
    const request = owner.requestConsent();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(owner.getSnapshot()).toBe("checking");
    expect(permitsAgeAccess(owner.getSnapshot())).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    consent.resolve({ status: "pending" });
    await request;
    expect(owner.getSnapshot()).toBe("pending");
    owner.dispose();
  });
});
