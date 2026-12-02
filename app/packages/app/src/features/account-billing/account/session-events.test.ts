import { expect, test, vi } from "vitest";
import { notifyAccountSession, subscribeAccountSession } from "./session-events";

test("the initial-discovery fact carries no identity and retains default retirement compatibility", () => {
  const reason = vi.fn();
  const noArgumentSubscriber = vi.fn(() => {});
  const stopReason = subscribeAccountSession(reason);
  const stopCompatible = subscribeAccountSession(noArgumentSubscriber);
  try {
    notifyAccountSession("initial-discovery");
    notifyAccountSession();
    expect(reason.mock.calls).toEqual([["initial-discovery"], ["retirement"]]);
    expect(noArgumentSubscriber).toHaveBeenCalledTimes(2);
  } finally {
    stopReason();
    stopCompatible();
  }
});

test("a failed subscriber cannot interrupt account cleanup or skip another owner", () => {
  const stopFailure = subscribeAccountSession(() => {
    throw new Error("retired view");
  });
  const listener = vi.fn();
  const stop = subscribeAccountSession(listener);
  try {
    expect(() => notifyAccountSession()).not.toThrow();
    expect(listener).toHaveBeenCalledExactlyOnceWith("retirement");
    stop();
    notifyAccountSession();
    expect(listener).toHaveBeenCalledOnce();
  } finally {
    stopFailure();
    stop();
  }
});

test("retirement delivers synchronously in starting-listener order despite subscription changes", () => {
  const delivered: string[] = [];
  const late = () => delivered.push("late");
  let stopLate = () => {};
  const stopFirst = subscribeAccountSession(() => {
    delivered.push("first");
    stopSecond();
    stopLate = subscribeAccountSession(late);
  });
  const stopSecond = subscribeAccountSession(() => delivered.push("second"));
  try {
    notifyAccountSession();
    expect(delivered).toEqual(["first", "second"]);
    delivered.length = 0;
    notifyAccountSession();
    expect(delivered).toEqual(["first", "late"]);
  } finally {
    stopFirst();
    stopSecond();
    stopLate();
  }
});
