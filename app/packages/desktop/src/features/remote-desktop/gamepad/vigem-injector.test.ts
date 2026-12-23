import { describe, expect, test, vi } from "vitest";
import { NEUTRAL_GAMEPAD_STATE } from "@getpaseo/protocol/desktop-gamepad-channel";
import { createViGEmBackend, type ViGEmHelperProcess } from "./vigem-injector.js";
import { vigemHelperPowerShell, VIGEM_HELPER_CSHARP } from "./vigem-helper-script.js";

function fakeHelper() {
  const written: string[] = [];
  let onData: ((chunk: unknown) => void) | undefined;
  const handlers = new Map<string, () => void>();
  const child: ViGEmHelperProcess = {
    stdin: { write: (chunk) => written.push(chunk), end: () => written.push("<end>") },
    stdout: { on: (_event, listener) => void (onData = listener) },
    on: (event, listener) => void handlers.set(event, listener),
    kill: vi.fn(),
  };
  return { child, written, say: (line: string) => onData?.(`${line}\n`), handlers };
}

const base = {
  platform: "win32" as const,
  dllPath: "C:/x/ViGEmClient.dll",
  fileExists: () => true,
};

describe("ViGEm backend", () => {
  test("is unavailable off Windows, without a DLL path, or with a missing file, and never spawns", async () => {
    const spawnHelper = vi.fn();
    for (const options of [
      { ...base, platform: "linux" as const },
      { ...base, platform: "darwin" as const },
      { ...base, dllPath: undefined },
      { ...base, fileExists: () => false },
    ]) {
      const backend = createViGEmBackend({ ...options, spawnHelper });
      await expect(backend.available()).resolves.toBe(false);
      expect(backend.createInjector()).toBeNull();
    }
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("available only when the helper reports the driver ready, and caches the answer", async () => {
    const helper = fakeHelper();
    const spawnHelper = vi.fn(() => helper.child);
    const backend = createViGEmBackend({ ...base, spawnHelper });
    const first = backend.available();
    helper.say("ready");
    await expect(first).resolves.toBe(true);
    await expect(backend.available()).resolves.toBe(true);
    expect(spawnHelper).toHaveBeenCalledTimes(1);
    expect(spawnHelper).toHaveBeenCalledWith(base.dllPath, true);
  });

  test.each(["unavailable dll", "unavailable bus", "unavailable api"])(
    "%s from the helper means no feature",
    async (line) => {
      const helper = fakeHelper();
      const backend = createViGEmBackend({ ...base, spawnHelper: () => helper.child });
      const answer = backend.available();
      helper.say(line);
      await expect(answer).resolves.toBe(false);
    },
  );

  test("a helper that dies, throws or stays silent means no feature", async () => {
    const dying = fakeHelper();
    const a = createViGEmBackend({ ...base, spawnHelper: () => dying.child });
    const pending = a.available();
    dying.handlers.get("exit")!();
    await expect(pending).resolves.toBe(false);
    const thrower = createViGEmBackend({
      ...base,
      spawnHelper: () => {
        throw new Error("no powershell");
      },
    });
    await expect(thrower.available()).resolves.toBe(false);
    vi.useFakeTimers();
    try {
      const silent = fakeHelper();
      const s = createViGEmBackend({
        ...base,
        probeTimeoutMs: 50,
        spawnHelper: () => silent.child,
      });
      const waiting = s.available();
      await vi.advanceTimersByTimeAsync(60);
      await expect(waiting).resolves.toBe(false);
      expect(silent.child.kill).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  test("the injector speaks the helper's line protocol and reports rumble", () => {
    const helper = fakeHelper();
    const injector = createViGEmBackend({
      ...base,
      spawnHelper: () => helper.child,
    }).createInjector()!;
    const rumble = vi.fn();
    injector.onRumble!(rumble);
    expect(injector.plug(1)).toBe(true);
    expect(injector.plug(4)).toBe(false);
    injector.update(1, { buttons: 4096, lt: 1, rt: 2, lx: -3, ly: 4, rx: 5, ry: -6 });
    injector.update(1, NEUTRAL_GAMEPAD_STATE);
    injector.unplug(1);
    helper.say("r 1 200 30");
    helper.say("r 9 1 1");
    helper.say("r 1 999 1");
    helper.say("garbage");
    expect(rumble.mock.calls).toEqual([[1, 200, 30]]);
    injector.close();
    expect(helper.written).toEqual([
      "p 1\n",
      "u 1 4096 1 2 -3 4 5 -6\n",
      "u 1 0 0 0 0 0 0 0\n",
      "x 1\n",
      "q\n",
      "<end>",
    ]);
  });

  test("after the helper exits, nothing more is written and plug is refused", () => {
    const helper = fakeHelper();
    const injector = createViGEmBackend({
      ...base,
      spawnHelper: () => helper.child,
    }).createInjector()!;
    helper.handlers.get("exit")!();
    expect(injector.plug(0)).toBe(false);
    injector.update(0, NEUTRAL_GAMEPAD_STATE);
    expect(helper.written).toEqual([]);
  });
});

describe("ViGEm helper script", () => {
  test("quotes the DLL path and picks probe or run mode", () => {
    expect(vigemHelperPowerShell("C:\\it's\\ViGEmClient.dll", true)).toContain(
      "Run('C:\\it''s\\ViGEmClient.dll', $true)",
    );
    expect(vigemHelperPowerShell("x", false)).toContain("$false)");
  });

  test("declares only the documented client API and nothing that reads or writes files", () => {
    for (const name of [
      "vigem_alloc",
      "vigem_connect",
      "vigem_target_x360_alloc",
      "vigem_target_add",
      "vigem_target_x360_update",
      "vigem_target_x360_register_notification",
    ])
      expect(VIGEM_HELPER_CSHARP).toContain(name);
    expect(VIGEM_HELPER_CSHARP).not.toMatch(/System\.IO|Process|WebClient|Registry/);
    expect(VIGEM_HELPER_CSHARP).not.toContain("`");
  });
});
