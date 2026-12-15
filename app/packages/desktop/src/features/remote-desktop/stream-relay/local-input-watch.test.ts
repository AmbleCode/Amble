import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { createLocalInputWatch } from "./local-input-watch.js";

vi.mock("electron", () => ({ app: { isPackaged: false, getAppPath: () => "" } }));

function fakeHelper() {
  const stdout = new EventEmitter();
  const child = Object.assign(new EventEmitter(), {
    stdout,
    stdin: { end: vi.fn() },
    kill: vi.fn(),
  });
  return { child, say: (line: string) => stdout.emit("data", `${line}\n`) };
}

function setup() {
  const helper = fakeHelper();
  const listener = { input: vi.fn(), lost: vi.fn() };
  const watch = createLocalInputWatch({
    platform: "win32",
    spawnHelper: () => helper.child as never,
  });
  return { helper, listener, watch, started: watch.start(listener) };
}

describe("local input watch", () => {
  it("is ready only once the helper says so, then reports input", async () => {
    const t = setup();
    t.helper.say("ready");
    expect(await t.started).toBe(true);
    t.helper.say("input");
    expect(t.listener.input).toHaveBeenCalledTimes(1);
  });

  it("fails when the helper is denied", async () => {
    const t = setup();
    t.helper.say("denied");
    expect(await t.started).toBe(false);
    expect(t.listener.lost).not.toHaveBeenCalled();
  });

  it("can be started again after a helper that could not start", async () => {
    const helper = fakeHelper();
    const spawnHelper = vi.fn().mockReturnValueOnce(null).mockReturnValue(helper.child);
    const watch = createLocalInputWatch({ platform: "win32", spawnHelper });
    const listener = { input: vi.fn(), lost: vi.fn() };
    expect(await watch.start(listener)).toBe(false);
    const second = watch.start(listener);
    helper.say("ready");
    expect(await second).toBe(true);
  });

  it("settles a start that was stopped before the helper answered", async () => {
    const t = setup();
    t.watch.stop();
    t.helper.child.emit("exit");
    expect(await t.started).toBe(false);
    expect(t.listener.lost).not.toHaveBeenCalled();
  });

  it.each(["lost", "exit"])("reports the watcher %s", async (how) => {
    const t = setup();
    t.helper.say("ready");
    await t.started;
    if (how === "exit") t.helper.child.emit("exit");
    else t.helper.say(how);
    expect(t.listener.lost).toHaveBeenCalledTimes(1);
  });
});
