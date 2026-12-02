import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  stop: vi.fn(),
  spawn: vi.fn(),
  windows: [] as { destroy(): void; isDestroyed(): boolean }[],
}));
vi.mock("../../agent-tools/tool-runtime/index.js", () => ({
  spawnProjectProcess: fixture.spawn,
  stopProjectProcess: fixture.stop,
}));
vi.mock("electron", async () => {
  const { EventEmitter: WindowEvents } = await import("node:events");
  class Window extends WindowEvents {
    dead = false;
    webContents = Object.assign(new WindowEvents(), { setWindowOpenHandler: vi.fn() });
    constructor() {
      super();
      fixture.windows.push(this);
    }
    isDestroyed() {
      return this.dead;
    }
    destroy() {
      this.dead = true;
      this.emit("closed");
    }
    async loadURL() {}
    show() {}
  }
  return {
    BrowserWindow: Window,
    dialog: { showMessageBoxSync: vi.fn().mockReturnValue(0) },
    session: {
      fromPartition: () => ({
        setPermissionRequestHandler: vi.fn(),
        setPermissionCheckHandler: vi.fn(),
        cookies: { set: vi.fn().mockResolvedValue(undefined) },
      }),
    },
  };
});
import { createIdeRuntime } from "./runtime.js";
const folders: string[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  fixture.windows.length = 0;
  fixture.stop.mockReset();
  fixture.spawn.mockReset();
  for (const folder of folders.splice(0)) {
    if (!path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep))
      throw new Error("Invalid fixture root");
    await rm(folder, { recursive: true, force: true });
  }
});
async function launch() {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-ide-lifetime-"));
  folders.push(root);
  const child = Object.assign(new EventEmitter(), {
    pid: 123,
    exitCode: null as number | null,
    signalCode: null,
    stdout: null,
    stderr: null,
  });
  fixture.spawn.mockReturnValue(child);
  fixture.stop.mockResolvedValue(undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("ready")),
  );
  const runtime = createIdeRuntime(root);
  const exit = vi.fn();
  await runtime.open(path.join(root, "node.exe"), root, exit);
  return { runtime, child, exit, view: fixture.windows[0] };
}

test("engine exit retains the owned process and waits for whole-tree cleanup before reporting stopped", async () => {
  const f = await launch();
  let finish!: () => void;
  fixture.stop.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  f.child.exitCode = 1;
  f.child.emit("exit", 1);
  expect(fixture.stop).toHaveBeenCalledWith(f.child);
  expect(f.exit).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(() => expect(f.exit).toHaveBeenCalledWith(undefined));
  expect(f.view.isDestroyed()).toBe(true);
});

test("natural window close reports cleanup failure and retains the process owner for retry", async () => {
  const f = await launch();
  fixture.stop.mockRejectedValueOnce(new Error("unconfirmed cleanup"));
  f.view.destroy();
  await vi.waitFor(() =>
    expect(f.exit).toHaveBeenCalledWith(expect.objectContaining({ message: "TOOL_RUNTIME_SETUP" })),
  );
  fixture.stop.mockResolvedValue(undefined);
  await f.runtime.stop();
  expect(fixture.stop).toHaveBeenCalledTimes(2);
  expect(fixture.stop).toHaveBeenLastCalledWith(f.child);
});
