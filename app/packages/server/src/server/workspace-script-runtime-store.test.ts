// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  WorkspaceScriptRuntimeStore,
  type ScriptRuntimeEntry,
} from "./workspace-script-runtime-store.js";

function createEntry(overrides: Partial<ScriptRuntimeEntry> = {}): ScriptRuntimeEntry {
  return {
    workspaceId: "workspace-101",
    scriptName: "web",
    type: "service",
    lifecycle: "running",
    terminalId: "terminal-1",
    exitCode: null,
    ...overrides,
  };
}

describe("WorkspaceScriptRuntimeStore", () => {
  it("stores and returns entries by workspace and script name", () => {
    const store = new WorkspaceScriptRuntimeStore();
    const entry = createEntry();

    store.set(entry);

    expect(store.get({ workspaceId: "workspace-101", scriptName: "web" })).toEqual(
      expect.objectContaining(entry),
    );
    expect(store.listForWorkspace("workspace-101")).toEqual([expect.objectContaining(entry)]);
  });

  it("preserves whether the runtime entry is a plain script or service", () => {
    const store = new WorkspaceScriptRuntimeStore();
    const entry = createEntry({
      scriptName: "typecheck",
      type: "script",
    });

    store.set(entry);

    expect(store.get({ workspaceId: "workspace-101", scriptName: "typecheck" })).toEqual(
      expect.objectContaining(entry),
    );
  });

  it("reports whether a script is currently running", () => {
    const store = new WorkspaceScriptRuntimeStore();
    store.set(createEntry());
    store.set(
      createEntry({
        workspaceId: "workspace-101",
        scriptName: "typecheck",
        lifecycle: "stopped",
        terminalId: "terminal-2",
        exitCode: 0,
      }),
    );

    expect(store.isRunning({ workspaceId: "workspace-101", scriptName: "web" })).toBe(true);
    expect(store.isRunning({ workspaceId: "workspace-101", scriptName: "typecheck" })).toBe(false);
    expect(store.isRunning({ workspaceId: "workspace-101", scriptName: "missing" })).toBe(false);
  });

  it.each([1, 143, -1073741510])(
    "keeps requested shutdown %s neutral while retaining its raw diagnostics",
    (exitCode) => {
      const store = new WorkspaceScriptRuntimeStore();
      const running = createEntry();
      store.set(running);
      const executionId = store.get(running)!.executionId!;
      store.set({
        ...running,
        lifecycle: "stopped",
        exitCode,
        terminationRequested: true,
        outputTail: "closed",
      });
      expect(store.get(running)).toMatchObject({
        lifecycle: "stopped",
        exitCode: null,
        outputTail: "closed",
      });
      expect(store.getExecution(running.workspaceId, executionId)).toMatchObject({
        exitCode,
        transcript: "closed",
      });
      store.set(running);
      store.set({ ...running, lifecycle: "stopped", exitCode: 1 });
      expect(store.get(running)?.exitCode).toBe(1);
      expect(store.getExecution(running.workspaceId, executionId)?.exitCode).toBe(exitCode);
      store.dispose();
    },
  );

  it("removes individual entries", () => {
    const store = new WorkspaceScriptRuntimeStore();
    store.set(createEntry());

    store.remove({ workspaceId: "workspace-101", scriptName: "web" });

    expect(store.get({ workspaceId: "workspace-101", scriptName: "web" })).toBeNull();
    expect(store.listForWorkspace("workspace-101")).toEqual([]);
  });

  it("removes all entries for a workspace without touching others", () => {
    const store = new WorkspaceScriptRuntimeStore();
    store.set(createEntry());
    store.set(
      createEntry({
        workspaceId: "workspace-101",
        scriptName: "api",
        terminalId: "terminal-2",
      }),
    );
    store.set(
      createEntry({
        workspaceId: "workspace-202",
        scriptName: "docs",
        terminalId: "terminal-3",
      }),
    );

    store.removeForWorkspace("workspace-101");

    expect(store.listForWorkspace("workspace-101")).toEqual([]);
    expect(store.listForWorkspace("workspace-202")).toEqual([
      expect.objectContaining(
        createEntry({
          workspaceId: "workspace-202",
          scriptName: "docs",
          terminalId: "terminal-3",
        }),
      ),
    ]);
  });

  it("assigns an immutable execution ID per run and retains a failure after retry", () => {
    const store = new WorkspaceScriptRuntimeStore();
    const key = { workspaceId: "workspace-101", scriptName: "check" };
    const running = createEntry({ ...key, type: "script", terminalId: "reused-terminal" });
    store.set(running);
    const failedId = store.get(key)?.executionId;
    expect(failedId).toMatch(/^[0-9a-f-]{36}$/);
    store.set({ ...running, lifecycle: "stopped", exitCode: 8, outputTail: "failed" });
    expect(store.getExecution(key.workspaceId, failedId!)).toMatchObject({
      exitCode: 8,
      transcript: "failed",
    });

    store.set(running);
    const retryId = store.get(key)?.executionId;
    expect(retryId).not.toBe(failedId);
    store.set({
      ...running,
      lifecycle: "stopped",
      terminalId: "old-terminal",
      exitCode: 99,
    });
    expect(store.get(key)).toMatchObject({ lifecycle: "running", executionId: retryId });
    expect(store.getExecution(key.workspaceId, failedId!)?.transcript).toBe("failed");
    expect(store.getExecution("another-workspace", failedId!)).toBeNull();
    store.removeForWorkspace(key.workspaceId);
    expect(store.getExecution(key.workspaceId, failedId!)).toBeNull();
  });
});

it("notifies terminal metadata consumers when script ownership changes", () => {
  const store = new WorkspaceScriptRuntimeStore();
  const observed: string[][] = [];
  const release = store.subscribe(() =>
    observed.push(store.listForWorkspace("workspace-101").map((entry) => entry.terminalId)),
  );
  store.set(createEntry());
  store.remove({ workspaceId: "workspace-101", scriptName: "web" });
  release();
  store.set(createEntry());
  expect(observed).toEqual([["terminal-1"], []]);
});
