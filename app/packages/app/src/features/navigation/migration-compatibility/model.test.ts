import { describe, expect, it, vi } from "vitest";
import { openMigrationCompatibility, type CompatibilityInputs } from "./model";
import type { MigrationCompatibilityClient } from "./discovery";

type Directory = Awaited<ReturnType<MigrationCompatibilityClient["listDirectory"]>>;
const root: Directory = {
  path: ".",
  entries: [
    {
      name: "AGENTS.md",
      path: "/project/AGENTS.md",
      kind: "file",
      size: 100,
      modifiedAt: "2026-10-01",
    },
  ],
};
function fixture() {
  const listDirectory = vi.fn(async () => root);
  const inputs: CompatibilityInputs = {
    active: true,
    client: { listDirectory },
    cwd: "/project",
    scopeKey: "host:project",
  };
  return { listDirectory, inputs, model: openMigrationCompatibility(inputs) };
}

describe("compatibility scan lifecycle", () => {
  it("requires an explicit scan and an active connected workspace", async () => {
    const { model, inputs, listDirectory } = fixture();
    expect(listDirectory).not.toHaveBeenCalled();
    model.applyInputs({ ...inputs, active: false });
    await model.scan();
    model.applyInputs({ ...inputs, client: null });
    await model.scan();
    model.applyInputs({ ...inputs, cwd: " " });
    await model.scan();
    expect(listDirectory).not.toHaveBeenCalled();
    model.applyInputs(inputs);
    await model.scan();
    expect(model.getState().report?.files[0]?.path).toBe("AGENTS.md");
    expect(listDirectory).toHaveBeenCalledOnce();
  });

  it.each(["scope", "cwd", "client", "inactive", "close"] as const)(
    "discards late results after %s changes",
    async (change) => {
      const { model, inputs, listDirectory } = fixture();
      let finish!: (value: Directory) => void;
      listDirectory.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const pending = model.scan();
      expect(model.getState().pending).toBe(true);
      if (change === "scope") model.applyInputs({ ...inputs, scopeKey: "other-host:project" });
      if (change === "cwd") model.applyInputs({ ...inputs, cwd: "/other-project" });
      if (change === "client")
        model.applyInputs({ ...inputs, client: { listDirectory: vi.fn(async () => root) } });
      if (change === "inactive") model.applyInputs({ ...inputs, active: false });
      if (change === "close") model.close();
      finish(root);
      await pending;
      expect(model.getState().pending).toBe(false);
      expect(model.getState().report).toBeNull();
    },
  );

  it("deduplicates pending scans and allows a deliberate retry after failure", async () => {
    const { model, listDirectory } = fixture();
    let finish!: (value: Directory) => void;
    listDirectory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = model.scan();
    await model.scan();
    expect(listDirectory).toHaveBeenCalledOnce();
    finish(root);
    await pending;
    listDirectory.mockRejectedValueOnce(new Error("private detail"));
    await model.scan();
    expect(model.getState().report?.issues[0]?.code).toBe("COMPATIBILITY_DIRECTORY_UNAVAILABLE");
    await model.scan();
    expect(model.getState().report?.issues).toEqual([]);
    expect(listDirectory).toHaveBeenCalledTimes(3);
  });

  it("retains a marked previous result while offline and resets another workspace", async () => {
    const { model, inputs, listDirectory } = fixture();
    await model.scan();
    const report = model.getState().report;
    model.applyInputs({ ...inputs, client: null });
    expect(model.getState()).toMatchObject({ report, stale: true });
    expect(model.canScan()).toBe(false);
    model.applyInputs(inputs);
    expect(model.getState().stale).toBe(true);
    expect(listDirectory).toHaveBeenCalledOnce();
    model.applyInputs({ ...inputs, scopeKey: "host:other-project" });
    expect(model.getState().report).toBeNull();
  });

  it("reattaches after React effect replay and suppresses disposed publication", async () => {
    const { model } = fixture();
    const listener = vi.fn();
    const unsubscribe = model.subscribe(listener);
    model.close();
    expect(model.canScan()).toBe(false);
    model.activate();
    await model.scan();
    expect(model.getState().report?.files).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    model.close();
    await model.scan();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
