import { resolve, join } from "node:path";
import { expect, test, vi } from "vitest";
import { createTerminalManager } from "../../../terminal/terminal-manager.js";
import { WorkspaceSetupRuntime } from "../../../server/workspace-setup-runtime.js";

const exited = vi.hoisted(() => new Set<string>());
vi.mock("../../../terminal/terminal.js", () => ({
  createTerminal: vi.fn(async (input) => ({
    ...input,
    onExit: () => () => undefined,
    onTitleChange: () => () => undefined,
    onActivityChange: () => () => undefined,
    getActivity: () => null,
    getTitle: () => undefined,
    getExitInfo: () => (exited.has(input.id) ? { exitCode: 0 } : null),
    kill: () => exited.add(input.id),
  })),
}));

test("cleanup admission sees newly opened idle terminals synchronously and retains workspace ownership", async () => {
  const manager = createTerminalManager();
  const cwd = resolve("terminal-guard-fixture");
  expect(manager.hasLiveTerminalsForWorkspace!("one", cwd)).toBe(false);
  const terminal = await manager.createTerminal({
    id: "first",
    cwd: join(cwd, "nested"),
    workspaceId: "one",
  });
  expect(terminal.getActivity()).toBeNull();
  expect(manager.hasLiveTerminalsForWorkspace!("one", cwd)).toBe(true);
  expect(manager.hasLiveTerminalsForWorkspace!("two", cwd)).toBe(false);
  exited.add(terminal.id);
  expect(manager.hasLiveTerminalsForWorkspace!("one", cwd)).toBe(false);
  await manager.createTerminal({ id: "legacy", cwd: join(cwd, "nested"), workspaceId: "" });
  expect(manager.hasLiveTerminalsForWorkspace!("two", cwd)).toBe(true);
  expect(manager.hasLiveTerminalsForWorkspace!("two", resolve("elsewhere"))).toBe(false);
  manager.killAll();
});

test("cleanup sees a setup reservation before its asynchronous operation begins", async () => {
  const runtime = new WorkspaceSetupRuntime();
  let finish!: () => void;
  runtime.start(
    "one",
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  expect(runtime.isRunning("one")).toBe(true);
  expect(runtime.isRunning("two")).toBe(false);
  await Promise.resolve();
  finish();
  await runtime.stop("one");
  expect(runtime.isRunning("one")).toBe(false);
});
