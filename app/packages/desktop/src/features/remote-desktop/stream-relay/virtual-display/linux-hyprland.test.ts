import { EventEmitter } from "node:events";
import { describe, expect, test, vi } from "vitest";
import { createLinuxHyprlandVirtualDisplay } from "./linux-hyprland.js";

vi.mock("electron", () => ({ app: { isPackaged: false, getAppPath: () => "/fixture" } }));

const mode = { width: 1920, height: 1080, refreshHz: 60 } as const;

function helper() {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stdin: { end(): void };
    exitCode: number | null;
    signalCode: string | null;
    kill: ReturnType<typeof vi.fn>;
    reply(): void;
  };
  child.stdout = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.stdin = {
    end: () => {
      child.exitCode = 0;
      child.emit("exit", 0);
    },
  };
  child.kill = vi.fn(() => {
    child.signalCode = "SIGTERM";
    child.emit("exit", null, "SIGTERM");
    return true;
  });
  child.reply = () => queueMicrotask(() => child.stdout.emit("data", Buffer.from("created\n")));
  return child;
}

function fixture(
  overrides: Record<string, unknown> = {},
  behavior: { stuckHelper?: boolean; removeFails?: boolean } = {},
) {
  let outputName: string | null = null;
  let visible = false;
  const child = helper();
  if (behavior.stuckHelper) {
    child.stdin.end = () => {};
    child.kill = vi.fn(() => true);
  }
  const runHyprctl = vi.fn(async (args: readonly string[]) => {
    if (args[0] === "output" && args[1] === "remove" && args[2] === outputName) {
      if (behavior.removeFails) throw new Error("compositor unavailable");
      visible = false;
      return "ok";
    }
    if (args.join(" ") !== "-j monitors all") throw new Error("unexpected command");
    return JSON.stringify(
      visible && outputName
        ? [{ name: outputName, width: 1920, height: 1080, refreshRate: 60 }]
        : [{ name: "DP-1", width: 2560, height: 1440, refreshRate: 60 }],
    );
  });
  const spawnHelper = vi.fn((_path: string, args: readonly string[]) => {
    outputName = args[0] ?? null;
    visible = true;
    child.reply();
    return child as never;
  });
  const native = createLinuxHyprlandVirtualDisplay({
    platform: "linux",
    currentDesktop: "Hyprland",
    hyprlandSignature: "instance",
    helperPath: "/fixture/amble-helper",
    isHelperExecutable: async () => true,
    capturePathReady: async () => true,
    resolveExactCaptureScreen: async (name) => (name === outputName ? "desktop-screen-99" : null),
    listScreens: async () =>
      visible
        ? [{ id: "desktop-screen-1" }, { id: "desktop-screen-99" }]
        : [{ id: "desktop-screen-1" }],
    runHyprctl,
    spawnHelper,
    wait: async () => {},
    ...overrides,
  });
  return {
    native,
    child,
    spawnHelper,
    runHyprctl,
    getOutputName: () => outputName,
    hide: () => {
      visible = false;
    },
  };
}

describe("Hyprland virtual display adapter", () => {
  test("other compositors and missing capture proof stay unavailable", async () => {
    const sway = fixture({ currentDesktop: "sway" });
    expect(await sway.native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
    const noCapture = fixture({ capturePathReady: async () => false });
    expect(await noCapture.native.probe()).toEqual({
      supported: false,
      reason: "capture-unavailable",
    });
    await expect(noCapture.native.create(mode)).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
    expect(noCapture.spawnHelper).not.toHaveBeenCalled();
    const failedProbe = fixture({
      capturePathReady: async () => {
        throw new Error("portal unavailable");
      },
    });
    expect(await failedProbe.native.probe()).toEqual({
      supported: false,
      reason: "capture-unavailable",
    });
  });

  test("creates a generated named output only after exact capture proof", async () => {
    const item = fixture();
    expect(await item.native.probe()).toMatchObject({ supported: true });
    const result = await item.native.create(mode);
    expect(item.getOutputName()).toMatch(/^AMBLE-[a-f0-9]{32}$/);
    expect(item.spawnHelper).toHaveBeenCalledWith("/fixture/amble-helper", [
      item.getOutputName(),
      "1920",
      "1080",
      "60",
    ]);
    expect(result.osScreenId).toBe("desktop-screen-99");
    expect(result.screenId).toMatch(/^virtual-screen-[0-9a-f-]{36}$/);
    expect(result.screenId).not.toBe(result.osScreenId);
    expect(item.native.excludedOsScreenIds()).toEqual(["desktop-screen-99"]);
    expect(await item.native.destroy("desktop-screen-1")).toBe(false);
    item.hide();
    expect(await item.native.destroy(result.ownedId)).toBe(true);
    expect(item.native.current()).toBeNull();
    expect(item.native.excludedOsScreenIds()).toEqual([]);
  });

  test("rejects a capture id that existed before create and closes only the helper", async () => {
    const item = fixture({
      listScreens: async () => [{ id: "desktop-screen-1" }],
      resolveExactCaptureScreen: async () => "desktop-screen-1",
    });
    await expect(item.native.create(mode)).rejects.toThrow("VIRTUAL_DISPLAY_CAPTURE_NOT_MAPPED");
    expect(item.child.exitCode).toBe(0);
    expect(item.native.current()).toBeNull();
    expect(item.runHyprctl).toHaveBeenCalledWith(["output", "remove", item.getOutputName()]);
  });

  test("a helper stop timeout and failed exact-name cleanup blocks another create", async () => {
    vi.useFakeTimers();
    try {
      const item = fixture(
        { resolveExactCaptureScreen: async () => null },
        {
          stuckHelper: true,
          removeFails: true,
        },
      );
      const outcome = expect(item.native.create(mode)).rejects.toThrow(
        "VIRTUAL_DISPLAY_CAPTURE_NOT_MAPPED",
      );
      await vi.advanceTimersByTimeAsync(2_100);
      await outcome;
      expect(item.runHyprctl).toHaveBeenCalledWith(["output", "remove", item.getOutputName()]);
      item.native.observeOsScreens(["desktop-screen-1", "desktop-screen-99"]);
      expect(item.native.excludedOsScreenIds()).toEqual(["desktop-screen-99"]);
      expect(await item.native.probe()).toEqual({
        supported: false,
        reason: "capture-unavailable",
      });
      await expect(item.native.create(mode)).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
    } finally {
      vi.useRealTimers();
    }
  });

  test("a pre-existing generated-name collision is never removed or reconfigured", async () => {
    const name = `AMBLE-${"a".repeat(32)}`;
    const runHyprctl = vi.fn(async (args: readonly string[]) => {
      if (args.join(" ") !== "-j monitors all") throw new Error("unexpected command");
      return JSON.stringify([{ name, width: 1920, height: 1080, refreshRate: 60 }]);
    });
    const item = fixture({ newOutputName: () => name, runHyprctl });
    await expect(item.native.create(mode)).rejects.toThrow("VIRTUAL_DISPLAY_NAME_COLLISION");
    expect(item.spawnHelper).not.toHaveBeenCalled();
    expect(runHyprctl).not.toHaveBeenCalledWith(["output", "remove", name]);
  });

  test("an invalid generated name does not wedge the next valid create", async () => {
    let calls = 0;
    const item = fixture({
      newOutputName: () => (calls++ === 0 ? "unsafe" : `AMBLE-${"b".repeat(32)}`),
    });
    await expect(item.native.create(mode)).rejects.toThrow("VIRTUAL_DISPLAY_NAME_INVALID");
    expect(item.spawnHelper).not.toHaveBeenCalled();
    const result = await item.native.create(mode);
    expect(result.screenId).toMatch(/^virtual-screen-/);
    item.hide();
    expect(await item.native.destroy(result.ownedId)).toBe(true);
  });

  test("unexpected helper exit immediately retires its viewer and removes only its named output", async () => {
    const onUnavailable = vi.fn();
    const item = fixture({ onUnavailable });
    const result = await item.native.create(mode);
    item.child.exitCode = 1;
    item.child.emit("exit", 1);
    expect(onUnavailable).toHaveBeenCalledWith(result.ownedId);
    expect(item.native.current()).toBeNull();
    await vi.waitFor(() => {
      expect(item.runHyprctl).toHaveBeenCalledWith(["output", "remove", item.getOutputName()]);
      expect(item.native.excludedOsScreenIds()).toEqual([]);
    });
  });

  test("invalid mode cannot launch or change a display", async () => {
    const item = fixture();
    await expect(
      item.native.create({ width: 3840, height: 2160, refreshHz: 120 } as never),
    ).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
    expect(item.spawnHelper).not.toHaveBeenCalled();
  });
});
