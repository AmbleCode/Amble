import { describe, expect, it } from "vitest";
import { openWarningForm, reportedAmount, warningAmount, type WarningRecord } from "./model";

describe("reported amounts", () => {
  it("retains real zero and never converts missing or invalid metrics to zero", () => {
    expect(reportedAmount(0)).toBe("0");
    for (const value of [undefined, NaN, Infinity, -1])
      expect(reportedAmount(value)).toBe("Unknown");
  });
  it("rejects partial, nonfinite, negative and ambiguous amounts", () => {
    for (const draft of ["1.", "-1", "0", "1e3", "Infinity", "1.23456", "1,5"])
      expect(warningAmount(draft)).toBeNull();
    expect(warningAmount("1.2345")).toBe(1.2345);
  });
});

describe("scoped warning drafts", () => {
  it("waits for durable save, guards duplicate save and retains newer draft through completion", async () => {
    let stored: WarningRecord = { draft: "3", threshold: 2 };
    let release!: () => void;
    let calls = 0;
    const storage = {
      read: async () => stored,
      write: async (record: WarningRecord) => {
        calls++;
        if (calls === 1)
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        stored = record;
      },
    };
    const form = openWarningForm(storage);
    await form.loaded;
    form.save();
    form.save();
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(form.getState()).toMatchObject({ threshold: 2, saveStatus: "pending" });
    form.edit("4.");
    form.save();
    release();
    await form.settled();
    expect(form.getState()).toMatchObject({ draft: "4.", threshold: 3, saveStatus: "saved" });
    expect(calls).toBe(2);
    const reopened = openWarningForm(storage);
    await reopened.loaded;
    expect(reopened.getState()).toMatchObject({ draft: "4.", threshold: 3 });
  });
  it("failed save keeps the previously saved threshold and current draft", async () => {
    let reject!: (error: Error) => void;
    const form = openWarningForm({
      read: async () => ({ draft: "5", threshold: 2 }),
      write: () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    });
    await form.loaded;
    form.save();
    await Promise.resolve();
    expect(form.getState()).toMatchObject({ threshold: 2, saveStatus: "pending" });
    reject(new Error("disk"));
    await form.settled();
    expect(form.getState()).toMatchObject({ threshold: 2, draft: "5", saveStatus: "failed" });
    expect(form.getState().error).toContain("Could not save");
  });
  it("persists partial drafts without submitting an older amount, and disables explicitly", async () => {
    const writes: WarningRecord[] = [];
    const form = openWarningForm({
      read: async () => ({ draft: "2", threshold: 2 }),
      write: async (record) => {
        writes.push(record);
      },
    });
    await form.loaded;
    form.edit("3.");
    form.save();
    await form.settled();
    expect(form.getState()).toMatchObject({ draft: "3.", threshold: 2 });
    expect(form.getState().error).toContain("positive USD");
    expect(writes.at(-1)).toEqual({ draft: "3.", threshold: 2 });
    form.edit("");
    form.save();
    await form.settled();
    expect(writes.at(-1)).toEqual({ draft: "", threshold: null });
  });
  it("late storage does not replace edits and reports write failure", async () => {
    let resolve!: (record: WarningRecord) => void;
    const form = openWarningForm({
      read: () =>
        new Promise((done) => {
          resolve = done;
        }),
      write: async () => {
        throw new Error("disk");
      },
    });
    form.edit("4");
    resolve({ draft: "2", threshold: 2 });
    await form.loaded;
    expect(form.getState().draft).toBe("4");
    form.save();
    await form.settled();
    expect(form.getState().error).toContain("Could not save");
  });
});
