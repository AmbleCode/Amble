import { describe, expect, it, vi } from "vitest";
import { startPostWindowServices } from "./post-window-services";

describe("post-window services", () => {
  it("starts each service in order, one deferred task per service", () => {
    const calls: string[] = [];
    const tasks: Array<() => void> = [];
    startPostWindowServices(
      [
        { name: "nearby", start: () => calls.push("nearby") },
        { name: "lock", start: () => calls.push("lock") },
        { name: "peers", start: () => calls.push("peers") },
      ],
      { defer: (task) => tasks.push(task), report: vi.fn() },
    );

    expect(calls).toEqual([]);
    expect(tasks).toHaveLength(3);
    for (const task of tasks) task();
    expect(calls).toEqual(["nearby", "lock", "peers"]);
  });

  it("reports a failing service and still starts the rest", () => {
    const calls: string[] = [];
    const report = vi.fn();
    const failure = new Error("boom");
    startPostWindowServices(
      [
        {
          name: "nearby",
          start: () => {
            throw failure;
          },
        },
        { name: "peers", start: () => calls.push("peers") },
      ],
      { defer: (task) => task(), report },
    );

    expect(report).toHaveBeenCalledExactlyOnceWith("nearby", failure);
    expect(calls).toEqual(["peers"]);
  });

  it("defaults to a macrotask so the caller returns before anything starts", async () => {
    const start = vi.fn();
    startPostWindowServices([{ name: "x", start }], { report: vi.fn() });
    expect(start).not.toHaveBeenCalled();
    await new Promise((resolve) => setImmediate(resolve));
    expect(start).toHaveBeenCalledOnce();
  });
});
