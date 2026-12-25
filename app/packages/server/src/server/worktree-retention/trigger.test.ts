import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createWorktreeRetentionTrigger,
  notifyWorktreeChanged,
  setWorktreeRetentionTrigger,
} from "./trigger.js";

afterEach(() => setWorktreeRetentionTrigger(null));

describe("notifyWorktreeChanged", () => {
  it("does nothing until a trigger is installed", () => {
    expect(() => notifyWorktreeChanged("created")).not.toThrow();
  });

  it("never throws, even when the trigger does", () => {
    setWorktreeRetentionTrigger(() => {
      throw new Error("boom");
    });
    expect(() => notifyWorktreeChanged("archived")).not.toThrow();
  });
});

describe("createWorktreeRetentionTrigger", () => {
  it("logs a failed run and keeps accepting triggers", async () => {
    const warn = vi.fn();
    const run = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(undefined);
    const trigger = createWorktreeRetentionTrigger({ run, logger: { warn } });
    trigger("created");
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    trigger("archived");
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  });

  it("folds triggers that arrive mid-run into one follow-up run", async () => {
    let release: () => void = () => {};
    const run = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
      .mockResolvedValue(undefined);
    const trigger = createWorktreeRetentionTrigger({ run });
    trigger("created");
    trigger("archived");
    trigger("archived");
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  });
});
